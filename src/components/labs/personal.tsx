"use client";
import "./exam-analysis.css";
import { observe } from "@/lib/my/analysis-evidence";
import { useState } from "react";
import { GradeTrend } from "./grade-trend";
import { GradeTarget } from "./grade-target";
import type { API } from "./core";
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
        year: context.academic_year,
        semester: context.semester,
        max,
        weight,
        rank,
        name: v.subject_name,
        group: v.subject_group || "미분류",
        term:
          context.academic_year +
          "년 " +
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
export function subjectTrend(courses: Course[], rows: Ranked, group: string) {
  const t = trendWithSources(courses, rows, group);
  return (
    t && { periods: t.periods, means: t.means, span: t.span, speed: t.speed }
  );
}
function trendWithSources(courses: Course[], rows: Ranked, group: string) {
  const first = rows[0];
  if (!first || !group || group === "미분류") return null;
  const end = first.year * 2 + first.semester;
  const replaced = new Set(courses.map((c) => c.values.replaces_course_key));
  const raw = courses.filter(
    (c) =>
      !replaced.has(c.id) &&
      !["not_taken", "not_completed"].includes(
        String(c.values.completion_status),
      ) &&
      c.values.subject_group === group &&
      c.values.scheme === "rank" + first.max &&
      c.context.academic_year * 2 + c.context.semester <= end,
  );
  const ids = new Set(raw.map((c) => c.id));
  const history = scoredCourses(courses).filter((c) => ids.has(c.id));
  if (!history.length || history.length !== raw.length) return null;
  const periods = [
    ...new Set(history.map((c) => c.year * 2 + c.semester)),
  ].sort((a, b) => a - b);
  const means = periods.map((t) =>
    weighted(history.filter((r) => r.year * 2 + r.semester === t))!,
  );
  const span = end - periods[0];
  return {
    history,
    periods,
    means,
    span,
    speed: span > 0 ? (means[0] - means[means.length - 1]) / span : null,
  };
}
export function GradeExplorer({
  courses,
  api,
}: {
  courses: Course[];
  api?: API;
}) {
  const rows = scoredCourses(courses);
  const terms = [...new Set(rows.map((r) => r.term))].sort().reverse();
  const [chosen, choose] = useState("");
  const term = terms.includes(chosen) ? chosen : terms[0];
  const selection = rows.filter((r) => r.term === term);
  return (
    <article>
      <h2>교과 분석 · 시뮬레이터</h2>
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
          <Simulator
            key={JSON.stringify(selection)}
            rows={selection}
            courses={courses}
            api={api}
          />
        </>
      )}
    </article>
  );
}
function Simulator({
  rows,
  courses,
  api,
}: {
  rows: Ranked;
  courses: Course[];
  api?: API;
}) {
  const [changes, set] = useState<Record<string, number>>({});
  const [group, pick] = useState("");
  const average = weighted(rows)!;
  const max = rows[0].max;
  const groups = [...new Set(rows.map((r) => r.group))];
  const named = groups.filter((g) => g !== "미분류");
  const means = named.map((g) => weighted(rows.filter((r) => r.group === g))!);
  const trend = trendWithSources(courses, rows, group || named[0]);
  const scope = group === "미분류" ? "" : group;
  const source = (items: Ranked) =>
    items.map(
      (r) =>
        [
          r.id,
          Number.isSafeInteger(r.revision) && r.revision > 0
            ? String(r.revision)
            : null,
        ] as const,
    );
  const all = scoredCourses(courses).filter((r) => r.max === max);
  const label = rows[0].term;
  const name = group || named[0];
  const historyLabel = trend
    ? Math.floor((trend.periods[0] - 1) / 2) +
      "년 " +
      (((trend.periods[0] - 1) % 2) + 1) +
      "학기 ~ " +
      label +
      " · " +
      name
    : label;
  const evidence = [
    observe("G1", weighted(all), "누적 · " + max + "등급제", source(all)),
    ...(named.includes(name)
      ? [
          observe(
            "G3",
            means[named.indexOf(name)] - average,
            label + " · " + name,
            source(rows),
          ),
        ]
      : []),
    observe(
      "G4",
      means.length < 2 ? null : Math.max(...means) - Math.min(...means),
      label,
      source(rows),
      { samples: means.length },
    ),
    ...(trend
      ? [
          observe("G5", trend.speed, historyLabel, source(trend.history), {
            samples: trend.periods.length,
            comparison: true,
          }),
          observe(
            "G6",
            trend.means.length >= 3
              ? Math.max(...trend.means) - Math.min(...trend.means)
              : null,
            historyLabel,
            source(trend.history),
            { samples: trend.periods.length },
          ),
        ]
      : []),
  ];
  const totalWeight = all.reduce((n, r) => n + r.weight, 0);
  const impacts = new Map(
    all
      .filter((r) => r.rank > 1)
      .map((r) => [
        r.id,
        observe(
          "G7",
          r.weight / totalWeight,
          "누적 · " + max + "등급제 · " + r.name,
          source(all),
        ),
      ]),
  );
  const selected = rows.filter((r) => !scope || r.group === scope);
  const replaced = new Set(courses.map((c) => c.values.replaces_course_key));
  const excluded =
    courses.filter(
      (c) =>
        c.values.scheme === "rank" + max &&
        !replaced.has(c.id) &&
        !["not_taken", "not_completed"].includes(
          String(c.values.completion_status),
        ),
    ).length - all.length;
  const pct = (v: number) => ((max - v) / (max - 1)) * 100 + "%";
  const low = trend ? Math.min(...trend.means) : 0,
    high = trend ? Math.max(...trend.means) : 0;
  return (
    <>
      {excluded > 0 && (
        <p>등급 또는 학점·단위 누락 {excluded}과목 제외 · 입력분 기준</p>
      )}
      <p>
        산출 가능 {rows.length}과목 · 학기 평균 {average.toFixed(2)}등급
      </p>
      <details>
        <summary>분석 기준과 대상</summary>
        <p>
          교과별 성적 차이는 이번 학기 가장 높은 교과 평균과 가장 낮은 교과
          평균의 차이예요.
        </p>
        {evidence.map((e) => (
          <p key={e.metric}>
            {e.basis} · {e.period} · 분석 대상 {e.samples}개 ·{" "}
            {e.value === null ? "기록 부족" : e.value.toFixed(2) + e.unit}
          </p>
        ))}
      </details>
      <div className="grade-pair">
        <section>
          <h3>교과별 강점과 약점</h3>
          <p>
            세로선은 내 학기 평균이에요. 교과를 다시 누르면 전체 과목이 보여요.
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
                  {mean.toFixed(2) === average.toFixed(2)
                    ? "평균과 같음"
                    : Math.abs(mean - average).toFixed(2) +
                      (mean < average ? "등급 우수" : "등급 부족")}
                  <span className="grade-track" aria-hidden>
                    <i style={{ width: pct(mean) }} />
                    <b style={{ left: pct(average) }} />
                  </span>
                </button>
              );
            })}
          </div>
          {means.length >= 2 && (
            <p>
              교과별 성적 차이{" "}
              {(Math.max(...means) - Math.min(...means)).toFixed(2)}등급
            </p>
          )}
        </section>
        <section>
          <h3>{name} 성적 변화</h3>
          {trend ? (
            trend.speed === null ? (
              <p>두 학기부터 변화량을 확인할 수 있어요.</p>
            ) : (
              <>
                <GradeTrend
                  key={name}
                  periods={trend.periods}
                  means={trend.means}
                  max={max}
                />
                <p>
                  학기당 평균 변화 · {trend.span}학기 간격 ·{" "}
                  {Math.abs(trend.speed).toFixed(2)}등급{" "}
                  {trend.speed > 0 ? "개선" : trend.speed < 0 ? "악화" : "변화"}
                </p>
                {trend.means.length >= 3 ? (
                  <>
                    <p>
                      성적 범위 {low.toFixed(2)}~{high.toFixed(2)}등급
                    </p>
                    <span className="grade-track" aria-hidden>
                      <i
                        style={{
                          marginLeft: pct(high),
                          width: ((high - low) / (max - 1)) * 100 + "%",
                          minWidth: 3,
                        }}
                      />
                    </span>
                  </>
                ) : (
                  <p>세 학기부터 성적 범위를 확인할 수 있어요.</p>
                )}
              </>
            )
          ) : (
            <p>교과와 학점·단위 기록을 확인해 주세요.</p>
          )}
        </section>
      </div>
      <h3>성적 시뮬레이터</h3>
      <p>예상 등급은 저장되지 않아요. 대학별 환산점수와 달라요.</p>
      <div className="grade-pair grade-simulator">
        <div>
          <GradeTarget
            key={scope}
            api={
              personalQA && process.env.NEXT_PUBLIC_APP96_GOALS === "true"
                ? api
                : undefined
            }
            scope={{
              p_subject: scope,
              p_scale: max,
              p_year: rows[0].year,
              p_semester: rows[0].semester,
            }}
            actual={weighted(selected)!}
            forecast={weighted(selected, changes)!}
          />
          {(rows.length !== all.length || scope) && (
            <p>
              누적 평균 · 실제 {weighted(all)!.toFixed(2)} → 예상{" "}
              {weighted(all, changes)!.toFixed(2)}등급
            </p>
          )}
        </div>
        <section>
          <div className="bar">
            <strong>
              예상 등급 ·{" "}
              {rows.filter((r) => !group || r.group === group).length}과목
            </strong>
            <button
              type="button"
              onClick={() =>
                set({
                  ...changes,
                  ...Object.fromEntries(
                    rows
                      .filter((r) => !group || r.group === group)
                      .map((r) => [r.id, Math.max(1, r.rank - 1)]),
                  ),
                })
              }
            >
              선택 범위 모두 실제보다 한 등급 올리기
            </button>
            <button type="button" onClick={() => set({})}>
              시뮬레이션 초기화
            </button>
          </div>
          <div className="grade-courses">
            {rows
              .filter((r) => !group || r.group === group)
              .map((r) => (
                <div className="grade-course" key={r.id}>
                  <div>
                    <b>{r.name}</b>
                    <br />
                    {r.weight / 100}학점·단위 · 실제 {r.rank}등급
                  </div>
                  <select
                    aria-label={r.name + " 예상 등급"}
                    value={changes[r.id] ?? r.rank}
                    onChange={(e) =>
                      set({ ...changes, [r.id]: Number(e.target.value) })
                    }
                  >
                    {Array.from({ length: max }, (_, i) => (
                      <option key={i} value={i + 1}>
                        예상 {i + 1}등급
                      </option>
                    ))}
                  </select>
                </div>
              ))}
          </div>
        </section>
      </div>
      <details>
        <summary>과목별 내신 반영 효과</summary>
        <p>선택한 학기에서 한 과목만 한 등급 올렸을 때의 변화예요.</p>
        {rows
          .filter((r) => !group || r.group === group)
          .map((r) => (
            <div key={r.id}>
              <strong>{r.name}</strong>
              {r.rank === 1 ? (
                " · 최고 등급"
              ) : (
                <>
                  {" · 학기 평균 " +
                    weighted(rows, { [r.id]: r.rank - 1 })!.toFixed(2) +
                    "등급 · "}
                  <strong>
                    누적 평균 {impacts.get(r.id)!.value!.toFixed(2)}등급 개선
                  </strong>
                </>
              )}
            </div>
          ))}
      </details>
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
        a.points_snapshot > 1000 ||
        Math.round(a.points_snapshot * 1000) / 1000 !== a.points_snapshot ||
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
    const points = Math.round(a.points_snapshot * 1000);
    if (a.is_correct) earned += points;
    else if (a.submitted_answer === null) blank += points;
    else wrong += points;
  }
  return {
    earned: earned / 1000,
    wrong: wrong / 1000,
    blank: blank / 1000,
    max: (earned + wrong + blank) / 1000,
  };
}
function deduction(s: ReturnType<typeof summarize>) {
  const value = Math.round((s.wrong + s.blank) * 1000),
    max = Math.round(s.max * 1000);
  return {
    points: value / 1000,
    rate: (Math.round((value * 1000) / max) / 10).toFixed(1),
  };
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
  const [table, showTable] = useState(false);
  if (!total)
    return (
      <article>배점과 득점을 확인할 수 없어 오답 분석을 보류했어요.</article>
    );
  const key = (a: Answer) =>
    mode === "배점"
      ? a.points_snapshot
      : Math.floor((a.question_number - 1) / 5) * 5 + 1;
  const keys = [...new Set(attempt.answers.map(key))].sort((a, b) => a - b);
  const summary = deduction(total);
  const unanswered = observe(
    "M4",
    attempt.answers.filter((a) => a.submitted_answer == null).length,
    "현재 응시",
    attempt.answers.map((a) => [attempt.id + "/" + a.question_number, null]),
  ).value!;
  const blank = attempt.answers.filter(
    (a) => !a.is_correct && a.submitted_answer == null,
  ).length;
  const missed = attempt.answers.filter((a) => !a.is_correct);
  const combined = unanswered > blank ? "감점된 오답·미응답" : "오답·미응답";
  const outcome = (a: Answer) =>
    a.all_credit_snapshot
      ? "전원 정답"
      : a.is_correct
        ? "정답"
        : a.submitted_answer === null
          ? "미응답"
          : "오답";
  return (
    <article className="exam-review">
      <div className="bar">
        <h2>오답 분석</h2>
        <button onClick={() => showTable(!table)}>
          {table ? "그래프 보기" : "표 보기"}
        </button>
      </div>
      <div className="exam-total">
        <b>득점 {total.earned}점</b>
        <b>총 감점 {summary.points}점</b>
      </div>
      <p>
        {total.max}점 만점 · 감점률 {summary.rate}%
      </p>
      {!table && (
        <div className="analysis-meter" aria-hidden>
          {[total.earned, total.wrong, total.blank].map((v, i) => (
            <i key={i} style={{ width: (v / total.max) * 100 + "%" }} />
          ))}
        </div>
      )}
      <div className="bar">
        {(["득점", "오답 감점", "미응답 감점"] as const).map((label, i) => (
          <button
            key={label}
            data-result={["hit", "miss", "blank"][i]}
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
      <p>
        미응답 {unanswered}문항 중 {blank}문항 감점
        {unanswered > blank &&
          " · 전원 정답 " + (unanswered - blank) + "문항은 득점에 포함"}
      </p>
      <button
        disabled={!missed.length}
        onClick={() => select(missed, combined)}
      >
        {combined} {missed.length}문항 보기
      </button>
      <h3>{mode}별 오답 분석</h3>
      <p>감점률은 해당 문항의 총 배점 중 감점된 비율이에요.</p>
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
            {m === "구간" ? "5문항 구간별" : "배점별"}
          </button>
        ))}
      </div>
      <div className="analysis-grid">
        {keys.map((k) => {
          const rows = attempt.answers.filter((a) => key(a) === k);
          const group = summarize(rows),
            stats = deduction(group);
          const label =
            mode === "배점"
              ? k + "점 문항"
              : k +
                "~" +
                Math.max(...rows.map((a) => a.question_number)) +
                "번";
          const loss = observe(
            mode === "배점" ? "M3" : "M5",
            stats.points,
            label,
            rows.map((a) => [attempt.id + "/" + a.question_number, null]),
          );
          const target = rows.filter((a) => !a.is_correct);
          return (
            <button key={k} onClick={() => select(target, label)}>
              {label} · 감점 {loss.value}/{group.max}점 · 감점률 {stats.rate}%
              <br />
              {rows.length}문항 중 {target.length}문항 감점
              {!table && (
                <span className="analysis-meter" aria-hidden>
                  <i style={{ width: stats.rate + "%" }} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <h3>전체 · {attempt.answers.length}문항</h3>
      <p>번호를 선택해 내 답과 정답을 확인하세요.</p>
      {table ? (
        <table>
          <caption>문항별 결과</caption>
          <thead>
            <tr>
              <th>번호</th>
              <th>배점</th>
              <th>결과</th>
            </tr>
          </thead>
          <tbody>
            {attempt.answers.map((a) => (
              <tr key={a.question_number}>
                <td>
                  <button onClick={() => select([a], a.question_number + "번")}>
                    {a.question_number}번
                  </button>
                </td>
                <td>{a.points_snapshot}점</td>
                <td>{outcome(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="exam-map">
          {attempt.answers.map((a) => (
            <button
              key={a.question_number}
              aria-label={
                a.question_number +
                "번 " +
                a.points_snapshot +
                "점 " +
                outcome(a)
              }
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
              {a.is_correct ? "✓" : a.submitted_answer === null ? "–" : "×"}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
