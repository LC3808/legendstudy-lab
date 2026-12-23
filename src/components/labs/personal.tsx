"use client";
import { observe } from "@/lib/my/analysis-evidence";
import { useState } from "react";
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
    items.map((r) => [r.id, String(r.revision)] as const);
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
  return (
    <>
      <p>
        산출 가능 {rows.length}과목 · 낮을수록 우수 · 이 학기의 실제 평균 기준
      </p>
      <details>
        <summary>분석 기준과 표본</summary>
        {evidence.map((e) => (
          <p key={e.metric}>
            {e.basis} · {e.period} · 표본 {e.samples}개 ·{" "}
            {e.value === null ? "기록 부족" : e.value.toFixed(2) + e.unit} ·{" "}
            {e.rule}
          </p>
        ))}
      </details>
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
      {means.length >= 2 && (
        <p>
          교과 간 최대 차이{" "}
          {(Math.max(...means) - Math.min(...means)).toFixed(2)}등급
        </p>
      )}
      {trend && (
        <details>
          <summary>
            {group || named[0]} · {trend.periods.length}학기
          </summary>
          {trend.periods.map((t, i) => (
            <p key={t}>
              {Math.floor((t - 1) / 2)}년 {((t - 1) % 2) + 1}학기 ·{" "}
              {trend.means[i].toFixed(2)}등급
            </p>
          ))}
          {trend.speed !== null ? (
            <p>
              첫 기록부터 {trend.span}학기 동안 학기당{" "}
              {Math.abs(trend.speed).toFixed(2)}등급{" "}
              {trend.speed > 0 ? "개선" : trend.speed < 0 ? "하락" : "변화"}
            </p>
          ) : (
            <p>두 학기부터 변화량을 확인할 수 있어요.</p>
          )}
          {trend.means.length >= 3 && (
            <p>
              성적 범위 {Math.min(...trend.means).toFixed(2)}~
              {Math.max(...trend.means).toFixed(2)}등급
            </p>
          )}
        </details>
      )}
      {api && personalQA && process.env.NEXT_PUBLIC_APP96_GOALS === "true" && (
        <GradeTarget
          key={scope}
          api={api}
          scope={{
            p_subject: scope,
            p_scale: max,
            p_year: rows[0].year,
            p_semester: rows[0].semester,
          }}
          actual={weighted(selected)!}
          forecast={weighted(selected, changes)!}
        />
      )}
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
            {impacts.has(r.id) && (
              <p>
                한 등급 개선 시 누적 평균 {impacts.get(r.id)!.value!.toFixed(2)}
                등급 개선
              </p>
            )}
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
      : Math.floor((a.question_number - 1) / 5) * 5 + 1;
  const keys = [...new Set(attempt.answers.map(key))].sort((a, b) => a - b);
  return (
    <article>
      <h2>점수 손실 · {total.wrong + total.blank}점</h2>
      <p>
        미응답{" "}
        {
          observe(
            "M4",
            attempt.answers.filter((a) => a.submitted_answer == null).length,
            "현재 응시",
            attempt.answers.map((a) => [
              attempt.id + "/" + a.question_number,
              null,
            ]),
          ).value
        }
        문항 · 전원 정답은 획득에 포함
      </p>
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
          const loss = observe(
            mode === "배점" ? "M3" : "M5",
            wrong + blank,
            label,
            rows.map((a) => [attempt.id + "/" + a.question_number, null]),
          );
          const rate = (loss.value! * 100) / max;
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
