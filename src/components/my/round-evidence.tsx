import { compareReports } from "@/lib/my/evaluation-report";
import type { GrowthPoint } from "@/lib/my/growth-history";
import { observe } from "@/lib/my/analysis-evidence";
export function RoundEvidence({ points }: { points: GrowthPoint[] }) {
  const latest = points.at(-1)?.report,
    prior = points.at(-2)?.report;
  if (!latest || latest.math || !latest.id) return null;
  const refs = [...(prior ? [prior] : []), latest].map(
    (r) => [r.id, r.pins.join("/") || null] as const,
  );
  const changes = prior && !prior.math ? compareReports(prior, latest) : null;
  const compatible = changes?.every((c) => c.after.name === c.before.name)
    ? changes
    : [];
  const needs = (v: string) =>
    [
      "NEEDS_IMPROVEMENT",
      "INSUFFICIENT",
      "not_satisfied",
      "partially_satisfied",
    ].includes(v);
  const repeated = compatible.filter(
    (c) => needs(c.before.value) && needs(c.after.value),
  );
  const count = observe("E4", repeated.length, "최근 두 회차", refs, {
    samples: compatible.length,
  });
  const levels = latest.rubric.filter((c) => c.stars !== null);
  if (!levels.length && !repeated.length) return null;
  return (
    <details>
      <summary>평가 요소별 성취도와 단계 변화</summary>
      {levels.map((c) => {
        const level = observe(
          "E1",
          c.stars,
          "저장된 첨삭 · " + c.name,
          refs.slice(-1),
        );
        const before = compatible.find((v) => v.id === c.id)?.before.stars;
        const delta = observe(
          "E2",
          before == null ? null : c.stars! - before,
          "최근 두 회차 · " + c.name,
          refs,
          { comparison: true },
        );
        return (
          <p key={c.id}>
            {c.name} · {level.value}/5단계
            {delta.value != null &&
              " · 직전 대비 " +
                (delta.value > 0 ? "+" : "") +
                delta.value +
                "단계"}
          </p>
        );
      })}
      {repeated.length > 0 && (
        <p>
          최근 두 회차 · 평가 요소 {count.samples}개 중 반복되는 보완점{" "}
          {count.value}개 · {repeated.map((c) => c.name).join(", ")}
        </p>
      )}
    </details>
  );
}
