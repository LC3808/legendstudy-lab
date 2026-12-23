"use client";
import { useState } from "react";
import type { Course } from "./school";
import type { Answer, Attempt } from "./play";

// Isolated QA build only. Access to records stays with the existing owner RPCs.
export const personalQA = process.env.NEXT_PUBLIC_APP96_QA === "true";

export function scoredCourses(courses: Course[]) {
  const replaced = new Set(courses.map((c) => c.values.replaces_course_key));
  return courses.flatMap(({ id, revision, context, values: v }) => {
    const rank = v.rank_grade,
      weight = Math.round((v.credits ?? v.units ?? 0) * 100);
    const max = v.scheme === "rank5" ? 5 : v.scheme === "rank9" ? 9 : 0;
    if (
      replaced.has(id) ||
      ["not_taken", "not_completed"].includes(String(v.completion_status)) ||
      !rank ||
      !Number.isInteger(rank) ||
      rank < 1 ||
      rank > max ||
      !(weight > 0)
    )
      return [];
    return [
      {
        id,
        revision,
        max,
        weight,
        rank,
        name: v.subject_name,
        group: v.subject_group || "미분류",
        term:
          context.academic_year +
          "년 " +
          context.grade +
          "학년 " +
          context.semester +
          "학기 · " +
          max +
          "등급제",
      },
    ];
  });
}
type Ranked = ReturnType<typeof scoredCourses>;
export function weighted(rows: Ranked, changes: Record<string, number> = {}) {
  const weight = rows.reduce((n, r) => n + r.weight, 0);
  const value = rows.reduce(
    (n, r) => n + r.weight * (changes[r.id] ?? r.rank),
    0,
  );
  return weight
    ? Math.floor((value * 200 + weight) / (weight * 2)) / 100
    : null;
}
export function GradeExplorer({ courses }: { courses: Course[] }) {
  const rows = scoredCourses(courses);
  const terms = [...new Set(rows.map((r) => r.term))].sort().reverse();
  const [chosen, choose] = useState("");
  const term = terms.includes(chosen) ? chosen : terms[0];
  const selection = rows.filter((r) => r.term === term);
  return (
    <article>
      <h2>학기별 강약점과 가정 평균</h2>
      {!term ? (
        <p>석차등급과 학점 또는 단위가 있는 과목이 필요해요.</p>
      ) : (
        <>
          <label>
            분석 학기{" "}
            <select value={term} onChange={(e) => choose(e.target.value)}>
              {terms.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <Simulator key={JSON.stringify(selection)} rows={selection} />
        </>
      )}
    </article>
  );
}
function Simulator({ rows }: { rows: Ranked }) {
  const [changes, set] = useState<Record<string, number>>({});
  const [group, pick] = useState("");
  const average = weighted(rows)!;
  const max = rows[0].max;
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <>
      <p>
        산출 가능 {rows.length}과목 · 낮을수록 우수 · 이 학기의 실제 평균 기준
      </p>
      <div className="analysis-grid">
        {groups.map((g) => {
          const mean = weighted(rows.filter((r) => r.group === g))!;
          return (
            <button
              key={g}
              aria-pressed={group === g}
              onClick={() => pick(group === g ? "" : g)}
            >
              {g} {mean.toFixed(2)}등급 ·{" "}
              {mean === average
                ? "평균과 같음"
                : Math.abs(mean - average).toFixed(2) +
                  (mean < average ? " 우수" : " 낮음")}
              <span className="analysis-meter" aria-hidden>
                <i style={{ width: ((max - mean + 1) / max) * 100 + "%" }} />
              </span>
            </button>
          );
        })}
      </div>
      <h3 aria-live="polite">
        실제 {average.toFixed(2)} → 가정 {weighted(rows, changes)!.toFixed(2)}
        등급
      </h3>
      <p>
        가정값은 저장되지 않아요. 대학별 환산점수와 달라요. 교과 선택 시 과목만
        필터링하고 평균에는 학기 전체를 반영해요.
      </p>
      {rows
        .filter((r) => !group || r.group === group)
        .map((r) => (
          <div className="row" key={r.id}>
            <b className="grow">
              {r.name} · {r.weight / 100}학점·단위 · 실제 {r.rank}등급
            </b>
            {r.rank === 1
              ? "최고 등급"
              : "한 등급 개선 시 평균 " +
                weighted(rows, { [r.id]: r.rank - 1 })!.toFixed(2)}
            <label>
              {r.name} 가정{" "}
              <select
                value={changes[r.id] ?? r.rank}
                onChange={(e) =>
                  set({ ...changes, [r.id]: Number(e.target.value) })
                }
              >
                {Array.from({ length: max }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}등급
                  </option>
                ))}
              </select>
            </label>
          </div>
        ))}
      <button
        onClick={() => {
          set({});
          pick("");
        }}
      >
        가정 초기화
      </button>
    </>
  );
}

export function scoreLoss(attempt: Attempt) {
  const answers = attempt.answers;
  if (
    !answers.length ||
    new Set(answers.map((a) => a.question_number)).size !== answers.length ||
    answers.some(
      (a) =>
        !Number.isInteger(a.question_number) ||
        a.question_number < 1 ||
        !(a.points_snapshot > 0) ||
        !Number.isFinite(a.points_snapshot) ||
        a.awarded_points !== (a.is_correct ? a.points_snapshot : 0) ||
        (a.all_credit_snapshot && !a.is_correct) ||
        a.submitted_answer === undefined,
    )
  )
    return null;
  const totals = summarize(answers);
  return totals.max === attempt.max_score && totals.earned === attempt.raw_score
    ? totals
    : null;
}
function summarize(rows: Answer[]) {
  let earned = 0,
    wrong = 0,
    blank = 0;
  for (const a of rows) {
    earned += a.awarded_points;
    if (a.submitted_answer === null)
      blank += a.points_snapshot - a.awarded_points;
    else wrong += a.points_snapshot - a.awarded_points;
  }
  return { earned, wrong, blank, max: earned + wrong + blank };
}
export function LossExplorer({
  attempt,
  select,
}: {
  attempt: Attempt;
  select: (rows: Answer[], label: string) => void;
}) {
  const total = scoreLoss(attempt);
  const [mode, modeSet] = useState<"배점" | "구간">("배점");
  if (!total)
    return (
      <article>
        배점과 획득 점수를 확인할 수 없어 손실 분석을 보류했어요.
      </article>
    );
  const key = (a: Answer) =>
    mode === "배점"
      ? a.points_snapshot
      : Math.floor((a.question_number - 1) / 10) * 10 + 1;
  const keys = [...new Set(attempt.answers.map(key))].sort((a, b) => a - b);
  return (
    <article>
      <h2>점수 손실 · {total.wrong + total.blank}점</h2>
      <div className="analysis-meter" aria-hidden>
        {[total.earned, total.wrong, total.blank].map((v, i) => (
          <i key={i} style={{ width: (v / total.max) * 100 + "%" }} />
        ))}
      </div>
      <div className="bar">
        {(["획득", "제출 오답", "미응답 손실"] as const).map((label, i) => (
          <button
            key={label}
            onClick={() =>
              select(
                attempt.answers.filter((a) =>
                  i === 0
                    ? a.awarded_points > 0
                    : !a.is_correct &&
                      (a.submitted_answer === null) === (i === 2),
                ),
                label,
              )
            }
          >
            {label} {[total.earned, total.wrong, total.blank][i]}점
          </button>
        ))}
      </div>
      <h3>손실률 · 구분별 만점 기준</h3>
      <div className="bar">
        {(["배점", "구간"] as const).map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              modeSet(m);
              select(attempt.answers, "전체");
            }}
          >
            {m}별
          </button>
        ))}
      </div>
      <div className="analysis-grid">
        {keys.map((k) => {
          const rows = attempt.answers.filter((a) => key(a) === k);
          const { wrong, blank, max } = summarize(rows);
          const label =
            mode === "배점"
              ? k + "점 문항"
              : k +
                "~" +
                Math.max(...rows.map((a) => a.question_number)) +
                "번";
          const rate = ((wrong + blank) * 100) / max;
          return (
            <button key={k} onClick={() => select(rows, label)}>
              {label} · {wrong + blank}/{max}점 손실 ({rate.toFixed(1)}%)
              <span className="analysis-meter" aria-hidden>
                <i style={{ width: rate + "%" }} />
              </span>
            </button>
          );
        })}
      </div>
      <p>문항을 선택하면 내 답과 인정 답안을 확인할 수 있어요.</p>
      <div className="bar">
        {attempt.answers.map((a) => (
          <button
            key={a.question_number}
            data-result={
              a.is_correct
                ? "hit"
                : a.submitted_answer === null
                  ? "blank"
                  : "miss"
            }
            onClick={() => select([a], a.question_number + "번")}
          >
            {a.question_number}{" "}
            {a.is_correct
              ? "정답"
              : a.submitted_answer === null
                ? "미응답"
                : "오답"}
          </button>
        ))}
      </div>
    </article>
  );
}
