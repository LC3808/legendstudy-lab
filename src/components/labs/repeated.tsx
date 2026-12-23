import { observe } from "@/lib/my/analysis-evidence";
import { useState } from "react";
import { type API, type RecordRow, wrongEnabled } from "./core";
import type { Attempt, Answer } from "./play";

type RecordInfo = RecordRow & {
  subject_id?: string;
  academic_year?: number;
  attempt_number?: number;
  answer_key_version_id?: string;
};
type Detail = Attempt & {
  answer_key_version_id: string;
  exam_subject_id: string;
  paper_variant: string;
  submitted_at: string;
  scoring_version: string;
};
type Exam = { row: RecordInfo; detail: Detail };
const group = <T,>(rows: T[], key: (r: T) => string) => {
  const result = new Map<string, T[]>();
  for (const r of rows) {
    const id = key(r);
    const entries = result.get(id) ?? [];
    entries.push(r);
    result.set(id, entries);
  }
  return [...result.values()];
};
function scope(r: RecordInfo) {
  return JSON.stringify([
    r.subject_id,
    r.subject_label ?? "",
    r.grade_level,
    r.academic_year,
    r.paper_variant,
    r.max_score,
  ]);
}
export function cohorts(rows: RecordInfo[]) {
  return group(
    rows.filter(
      (r) =>
        r.attempt_id &&
        r.attempt_number === 1 &&
        r.subject_id &&
        r.grade_level &&
        r.academic_year &&
        r.paper_variant &&
        r.answer_key_version_id,
    ),
    scope,
  )
    .map((list) =>
      group(list, (r) => r.exam_id)
        .filter((xs) => xs.length === 1)
        .flat()
        .sort(
          (a, b) => Date.parse(a.submitted_at) - Date.parse(b.submitted_at),
        ),
    )
    .filter((xs) => xs.length >= 2);
}
function units(n: number) {
  if (
    !Number.isFinite(n) ||
    n < 0 ||
    n > 1000 ||
    Math.round(n * 1000) / 1000 !== n
  )
    throw Error();
  return Math.round(n * 1000);
}
type Q = Answer & { question_id?: string; answer_type?: string };
function accepted(q: Q) {
  return q.accepted_answers_snapshot ?? [q.correct_answer_snapshot];
}
async function read(api: API, row: RecordInfo): Promise<Exam> {
  const detail = await api.rpc<Detail>("fetch_own_mock_attempt", {
    p_attempt_id: row.attempt_id,
  });
  if (
    detail.id !== row.attempt_id ||
    detail.user_id !== api.owner ||
    !detail.scoring_version ||
    !detail.answer_key_version_id ||
    detail.answer_key_version_id !== row.answer_key_version_id ||
    detail.exam_subject_id !== row.exam_subject_id ||
    detail.paper_variant !== row.paper_variant ||
    Date.parse(detail.submitted_at) !== Date.parse(row.submitted_at) ||
    detail.raw_score !== row.raw_score ||
    detail.max_score !== row.max_score ||
    !detail.answers.length ||
    detail.answers.length > 100
  )
    throw Error();
  let maximum = 0,
    earned = 0;
  detail.answers.forEach((q: Q, i) => {
    const points = units(q.points_snapshot);
    if (
      !points ||
      q.question_number !== i + 1 ||
      q.submitted_answer === undefined ||
      Boolean(
        q.all_credit_snapshot ||
        (q.submitted_answer != null &&
          accepted(q).includes(q.submitted_answer)),
      ) !== q.is_correct ||
      q.awarded_points !== (q.is_correct ? q.points_snapshot : 0)
    )
      throw Error();
    maximum += points;
    earned += units(q.awarded_points);
  });
  if (maximum !== units(detail.max_score) || earned !== units(detail.raw_score))
    throw Error();
  return { row, detail };
}

function rate(loss: number, total: number) {
  return Math.floor((1000 * loss + Math.floor(total / 2)) / total) / 10;
}
export function bands(exams: Exam[]) {
  return group(exams, (x) => x.detail.scoring_version).flatMap((entries) =>
    cohorts(entries.map((x) => x.row)).flatMap((rows) => {
      const checked = rows.map((row) => entries.find((e) => e.row === row)!);
      const levels = new Set(
        checked.flatMap(({ detail }) =>
          detail.answers.map((a) => a.points_snapshot),
        ),
      );
      return [...levels]
        .sort((a, b) => a - b)
        .flatMap((points) => {
          const series = checked.flatMap(({ row, detail }) => {
            const answers = detail.answers.filter(
              (a) => a.points_snapshot === points,
            );
            if (!answers.length) return [];
            const missed = answers
              .filter((a) => !a.is_correct)
              .map((a) => a.question_number);
            const total = units(points) * answers.length,
              loss = units(points) * missed.length;
            return [
              {
                row,
                missed,
                count: answers.length,
                total,
                loss,
                percent: rate(loss, total),
              },
            ];
          });
          if (series.length < 2 || points <= 0) return [];
          const total = series.reduce((s, x) => s + x.total, 0),
            loss = series.reduce((s, x) => s + x.loss, 0);
          return [
            {
              points,
              version: entries[0].detail.scoring_version,
              total,
              loss,
              evidence: observe(
                "M6",
                rate(loss, total),
                when(series[0].row) +
                  " ~ " +
                  when(series[series.length - 1].row),
                series.map((v) => [
                  v.row.attempt_id!,
                  String(v.row.revision ?? "") || null,
                ]),
                { partial: true },
              ),
              series,
              percent: rate(loss, total),
              count: series.reduce((s, x) => s + x.count, 0),
              missedCount: series.filter((e) => e.loss > 0).length,
            },
          ];
        });
    }),
  );
}
const kst = (date: string) =>
  new Date(Date.parse(date) + 32400000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
const when = (r: RecordInfo) => kst(r.submitted_at).slice(0, 10);
function byAttempt(r: RecordInfo, wrong = false) {
  return (
    "/exam-analysis/" +
    (wrong ? "wrong-notes" : "results") +
    "/?attempt=" +
    encodeURIComponent(r.attempt_id!)
  );
}
function BandList({ data }: { data: ReturnType<typeof bands> }) {
  return data.length ? (
    <>
      {data.map((x) => (
        <details key={x.version + ":" + x.points}>
          <summary>
            {x.points}점 문항 · 감점률 {x.evidence.value!.toFixed(1)}%
          </summary>
          <p>
            감점 {x.loss / 1000} / {x.total / 1000}점 · {x.count}문항 ·{" "}
            {x.series.length}개 시험 중 {x.missedCount}개에서 감점
          </p>
          <p>
            {when(x.series[0].row)} ~ {when(x.series[x.series.length - 1].row)}{" "}
            · 제출일순
          </p>
          {(x.series.length < 3 || x.count < 10) && (
            <p>시험 3회, 같은 배점 10문항이 모이기 전에는 수치만 비교해요.</p>
          )}
          <details>
            <summary>감점률 계산 기준</summary>
            <p>감점률 = 감점 ÷ 해당 배점의 총점 × 100</p>
          </details>
          {x.series.map((v) => (
            <div key={v.row.attempt_id}>
              <a href={byAttempt(v.row)}>
                {when(v.row)} · {v.row.exam_title}
              </a>
              <div>
                감점 {v.loss / 1000} / {v.total / 1000}점 ·{" "}
                {v.percent.toFixed(1)}%
              </div>
              <meter aria-label="감점률" min={0} max={100} value={v.percent} />
              {v.missed.length > 0 && (
                <p>
                  오답·미응답 {v.missed.join(", ")}번{" "}
                  {wrongEnabled && (
                    <a href={byAttempt(v.row, true)}>복습하기</a>
                  )}
                </p>
              )}
            </div>
          ))}
        </details>
      ))}
    </>
  ) : (
    <p>같은 기준의 배점이 두 시험 이상 필요해요.</p>
  );
}
export function prior(a: RecordInfo, b: RecordInfo) {
  return (
    a.attempt_id &&
    b.attempt_id &&
    a.attempt_id !== b.attempt_id &&
    Date.parse(a.submitted_at) < Date.parse(b.submitted_at) &&
    a.exam_id === b.exam_id &&
    a.exam_subject_id === b.exam_subject_id &&
    a.paper_variant === b.paper_variant &&
    a.answer_key_version_id &&
    a.answer_key_version_id === b.answer_key_version_id &&
    a.max_score === b.max_score
  );
}
export function recovery(a: Exam, b: Exam) {
  if (
    !prior(a.row, b.row) ||
    a.detail.scoring_version !== b.detail.scoring_version ||
    a.detail.answers.length !== b.detail.answers.length
  )
    return null;
  const missed: Q[] = [];
  for (const [i, q] of (a.detail.answers as Q[]).entries()) {
    const next: Q = b.detail.answers[i];
    if (
      q.question_number !== next.question_number ||
      q.question_id !== next.question_id ||
      q.answer_type !== next.answer_type ||
      q.points_snapshot !== next.points_snapshot ||
      q.all_credit_snapshot !== next.all_credit_snapshot ||
      accepted(q).length !== accepted(next).length ||
      !accepted(q).every((n) => accepted(next).includes(n))
    )
      return null;
    if (!q.is_correct) missed.push(next);
  }
  return missed;
}
type Event = {
  question_number: number;
  revision: number;
  state: string;
  recorded_at: string;
};
export function afterReview(
  a: RecordInfo,
  b: RecordInfo,
  missed: Answer[],
  events: Event[],
) {
  return missed.flatMap((q) => {
    const last = events
      .filter(
        (e) =>
          e.question_number === q.question_number &&
          Date.parse(e.recorded_at) > Date.parse(a.submitted_at) &&
          Date.parse(e.recorded_at) < Date.parse(b.submitted_at),
      )
      .sort((x, y) => y.revision - x.revision)[0];
    return last?.state === "reviewed"
      ? [
          q.question_number +
            "번 · " +
            kst(last.recorded_at) +
            " 복습 → " +
            (q.is_correct
              ? "다시 맞힌 문제"
              : q.submitted_answer == null
                ? "미응답"
                : "다시 틀린 문제"),
        ]
      : [];
  });
}
async function steps(api: API, a: Exam, b: Exam, missed: Answer[]) {
  if (!wrongEnabled || !missed.length) return [];
  type Note = {
    attempt_id: string;
    exam_id: string;
    key_id: string;
    exam_subject_id: string;
    variant: string;
    number: number;
    submitted: number | null;
    score_deleted: boolean;
    hidden: boolean;
  };
  const notes: Note[] = [];
  for (let i = 0; i < 2; i++) {
    const last = notes.at(-1);
    const part = await api.rpc<Note[]>("list_own_wrong_notes", {
      p_kind: "all",
      p_after_key: last?.key_id ?? null,
      p_after_number: last?.number ?? 0,
      p_limit: 50,
      p_exam: a.row.exam_id,
      p_subject: null,
      p_attempt: a.row.attempt_id,
      p_visibility: "active",
    });
    notes.push(...part);
    if (part.length < 50) break;
  }
  const relevant = missed.filter((q) =>
    notes.some(
      (n) =>
        !n.hidden &&
        !n.score_deleted &&
        n.number === q.question_number &&
        n.submitted ===
          a.detail.answers[q.question_number - 1].submitted_answer &&
        n.exam_subject_id === a.row.exam_subject_id &&
        n.variant === a.row.paper_variant &&
        n.key_id === a.row.answer_key_version_id &&
        n.attempt_id === a.row.attempt_id &&
        n.exam_id === a.row.exam_id,
    ),
  );
  if (!relevant.length) return [];
  await api.check();
  const { data, error } = await api.client
    .from("wrong_note_review_events")
    .select("question_number,revision,state,recorded_at")
    .eq("user_id", api.owner)
    .eq("answer_key_version_id", a.detail.answer_key_version_id)
    .in(
      "question_number",
      relevant.map((q) => q.question_number),
    )
    .gt("recorded_at", a.row.submitted_at)
    .lt("recorded_at", b.row.submitted_at)
    .limit(101);
  await api.check();
  if (error || !data || data.length > 100) throw Error();
  const lines = afterReview(a.row, b.row, relevant, data);
  if (!lines.length) return [];
  const reviewed = relevant.filter(
    (q) => afterReview(a.row, b.row, [q], data).length,
  );
  const missedAgain = observe(
    "M8",
    reviewed.filter((q) => !q.is_correct && q.submitted_answer != null).length,
    a.row.submitted_at + " ~ " + b.row.submitted_at,
    data.map((e) => [
      "review/" + e.question_number + "/" + e.recorded_at,
      String(e.revision),
    ]),
    { samples: reviewed.length },
  );
  return [
    ...lines,
    "복습 " +
      missedAgain.samples +
      "문항 중 다시 틀림 " +
      missedAgain.value +
      "문항 · 미응답 " +
      reviewed.filter((q) => q.submitted_answer == null && !q.is_correct)
        .length +
      "문항",
  ];
}

export function ExamPatterns({ rows, api }: { rows: RecordInfo[]; api: API }) {
  const [result, set] = useState<React.ReactNode>();
  const [selection, choose] = useState("");
  const [busy, pending] = useState(false);
  const ranges = group(
    rows.filter((r) => r.raw_score != null),
    (r) =>
      JSON.stringify([
        r.subject_id ?? r.exam_subject_id,
        r.subject_label,
        r.grade_level,
        r.max_score,
        !!r.attempt_id,
      ]),
  );
  const scopes = cohorts(rows);
  const pairs = rows.flatMap((b) =>
    rows.filter((a) => prior(a, b)).map((a) => ({ a, b })),
  );
  async function run(key: string, task: () => Promise<React.ReactNode>) {
    choose(key);
    pending(true);
    set(null);
    try {
      const value = await task();
      await api.check();
      set(value);
    } catch {
      set(<p>시험 상세를 불러오지 못했어요. 다시 선택해 주세요.</p>);
    } finally {
      pending(false);
    }
  }
  if (!ranges.length && !scopes.length && !pairs.length) return null;
  return (
    <details className="exam-patterns">
      <summary>원점수 범위와 배점별 취약점 분석</summary>
      <p>현재 목록의 최저점과 최고점이에요. 시험마다 난이도가 달라요.</p>
      {ranges.map((xs) => {
        const raw = xs.map((x) => x.raw_score!);
        const spread = observe(
          "M2",
          raw.length < 2 ? null : Math.max(...raw) - Math.min(...raw),
          "조회한 응시",
          xs.map((x) => [
            x.attempt_id ?? x.id,
            String(x.revision ?? "") || null,
          ]),
          { partial: true },
        );
        return (
          <p key={xs[0].attempt_id ?? xs[0].id}>
            {xs[0].subject_label} ·{" "}
            {xs[0].attempt_id ? "자동채점" : "직접 입력"} · 고
            {xs[0].grade_level} · 만점 {xs[0].max_score}점 · {xs.length}회 ·{" "}
            {spread.value == null ? (
              "변화 비교 대기"
            ) : (
              <>
                {Math.min(...raw)}~{Math.max(...raw)}점 · 최대 차이{" "}
                {Number(spread.value.toFixed(3))}점
              </>
            )}
          </p>
        );
      })}
      <p>
        현재 목록 · 시험별 첫 응시 기준. 같은 과목·학년도·학년·시험지
        유형·만점·채점 방식만 비교해요. 배점은 난이도를 뜻하지 않아요.
      </p>
      {scopes.map((xs) => (
        <button
          key={xs[0].attempt_id}
          aria-pressed={selection === xs[0].attempt_id}
          disabled={busy}
          onClick={() =>
            run(xs[0].attempt_id!, async () => {
              const data: Exam[] = [];
              for (const row of xs) data.push(await read(api, row));
              return <BandList data={bands(data)} />;
            })
          }
        >
          {xs[0].subject_label} · 고{xs[0].grade_level} · {xs[0].academic_year}
          학년도 ·{" "}
          {xs[0].paper_variant === "common"
            ? "공통"
            : xs[0].paper_variant} · {xs.length}개 시험
        </button>
      ))}
      {pairs.map(({ a, b }) => (
        <button
          key={a.attempt_id + ":" + b.attempt_id}
          aria-pressed={selection === a.attempt_id + ":" + b.attempt_id}
          disabled={busy}
          onClick={() =>
            run(a.attempt_id + ":" + b.attempt_id, async () => {
              const first = await read(api, a),
                next = await read(api, b);
              const missed = recovery(first, next);
              if (!missed) return <p>채점 기준이 달라 비교할 수 없어요.</p>;
              const gained = missed.filter((q) => q.is_correct);
              const repeated = missed.filter(
                (q) => !q.is_correct && q.submitted_answer != null,
              );
              const blank = missed.filter(
                (q) => !q.is_correct && q.submitted_answer == null,
              );
              const attempts = [a, b].map(
                (x) =>
                  [x.attempt_id!, String(x.revision ?? "") || null] as const,
              );
              const period = a.submitted_at + " ~ " + b.submitted_at;
              const recovered = observe("M7", gained.length, period, attempts, {
                comparison: true,
              });
              const timeline = await steps(api, first, next, missed).catch(
                () => ["복습 시각을 확인할 수 없어요."],
              );
              return (
                <section>
                  <h3>
                    다시 풀기 결과 · {first.detail.raw_score}점 →{" "}
                    {next.detail.raw_score}점
                  </h3>
                  <p>
                    이전 오답·미응답 {missed.length}문항 중 {recovered.value}
                    문항에서{" "}
                    {gained.reduce((s, q) => s + units(q.points_snapshot), 0) /
                      1000}
                    점을 얻었어요.
                  </p>
                  {(
                    [
                      ["다시 맞힌 문항", gained],
                      ["다시 틀린 문항", repeated],
                      ["미응답", blank],
                    ] as const
                  ).map(([label, group]) => (
                    <p key={label}>
                      {label} · {group.length}문항
                      {group.length > 0 &&
                        " · " +
                          group.map((q) => q.question_number).join(", ") +
                          "번"}
                    </p>
                  ))}
                  {wrongEnabled && (
                    <>
                      <h4>복습 후 다시 틀린 문제</h4>
                      <p>이전 응시 · {kst(a.submitted_at)} KST</p>
                      {timeline.length === 0 ? (
                        <p>
                          두 응시 사이 복습 완료가 확인된 활성 오답이 없어요.
                        </p>
                      ) : (
                        timeline.map((t) => <p key={t}>{t}</p>)
                      )}
                      <p>다시 풀기 · {kst(b.submitted_at)} KST</p>
                    </>
                  )}
                  <a href={byAttempt(b)}>다시 풀기 결과</a>
                </section>
              );
            })
          }
        >
          {b.exam_title} · {b.subject_label} · {a.attempt_number} →{" "}
          {b.attempt_number}회차 비교
        </button>
      ))}
      <div aria-live="polite">{busy ? "기록을 확인하고 있어요." : result}</div>
    </details>
  );
}
