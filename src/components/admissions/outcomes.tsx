import { useState } from "react";
import { Source, useRpc } from "./shared";
const labels: Record<string, string> = {
  converted_score_cut_70: "환산점수 70% 컷",
  csat_percentile_cut_50: "수능 백분위 50% 컷",
  csat_standard_score_minimum: "수능 표준점수 최저",
  conversion_maximum: "환산 만점",
  csat_standard_score_cut_50: "수능 표준점수 50% 컷",
  applicant_count: "지원인원",
  recruitment_places: "모집인원",
  competition_ratio: "경쟁률",
  school_grade_cut_70: "내신 70% 컷",
  supplementary_last_rank: "충원 마지막 순위",
  csat_percentile_minimum: "수능 백분위 최저",
  converted_score_cut_50: "환산점수 50% 컷",
  school_grade_cut_90: "내신 90% 컷",
  school_grade_cut_50: "내신 50% 컷",
};
type DTO = {
  schema_version: number;
  routes: {
    admission_year: number;
    track: string;
    phase: string;
    selection_type: string;
    applicant_scope: string;
    unit: string;
    campus: string;
  }[];
  sources: { url: string; institution?: string; collected_on?: string }[];
  metric_units: Record<string, string>;
  metric_rows: [
    number,
    string,
    string | null,
    string,
    number,
    string,
    number,
    number,
    number,
    number,
    number | null,
  ][];
  comparison_contracts?: {
    comparison_allowed: boolean;
    grade_regime: string;
    rule_revision_id?: string;
    population?: { kind: string };
    denominator?: string;
  }[];
};
export function Outcomes({ id }: { id: string }) {
  const { data, status } = useRpc<DTO>("public_outcomes", { p_unit_id: id });
  const [year, set] = useState("");
  if (!data) return status;
  if (![2, 3].includes(data.schema_version) || !data.metric_rows?.length)
    return (
      <section>
        이 모집단위와 정확히 연결되는 공개 입결이 없습니다. 대학 상세에서 과거
        학년도를 확인해 주세요.
      </section>
    );
  const years = [...new Set(data.routes.map((x) => x.admission_year))].sort(
    (a, b) => b - a,
  );
  const rows = data.metric_rows
    .map(
      ([
        route,
        key,
        value,
        status,
        source,
        ,
        table,
        row,
        column,
        contract,
        page,
      ]) => ({
        route: data.routes[route],
        key,
        value,
        status,
        source: data.sources[source],
        contract: data.comparison_contracts?.[contract],
        page,
        table,
        row,
        column,
      }),
    )
    .filter((x) => x.route && x.source);
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    if (
      !r.contract?.comparison_allowed ||
      !r.contract.rule_revision_id ||
      !r.contract.population?.kind ||
      !r.contract.denominator ||
      !r.contract.grade_regime ||
      r.status !== "reported" ||
      r.value == null ||
      !Number.isFinite(Number(r.value))
    )
      continue;
    const { track, campus, unit, phase, selection_type, applicant_scope } =
      r.route;
    const identity = JSON.stringify([
      track,
      campus,
      unit,
      phase,
      selection_type,
      applicant_scope,
      r.key,
      r.contract,
    ]);
    groups.set(identity, [...(groups.get(identity) || []), r]);
  }
  const graphs = [...groups.values()].filter(
    (g) =>
      g.length > 1 &&
      new Set(g.map((x) => x.route.admission_year)).size === g.length,
  );
  return (
    <section>
      <h2>공개 입결</h2>
      <label>
        입결 학년도
        <select value={year} onChange={(e) => set(e.target.value)}>
          <option value="">전체</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </label>
      <p>
        5등급과 9등급, 산출 기준 또는 대상이 다른 지표는 직접 비교하지 않습니다.
      </p>
      {!graphs.length && (
        <p>
          동일한 기준이 확인된 연도별 자료가 없어 비교 그래프를 제공하지
          않습니다.
        </p>
      )}
      {graphs.map((g, i) => (
        <figure key={i}>
          <figcaption>
            {g[0].route.track} · {labels[g[0].key]}
          </figcaption>
          {g.map((x) => (
            <div key={x.route.admission_year}>
              {x.route.admission_year}{" "}
              <meter
                min={0}
                max={Math.max(1, ...g.map((z) => Number(z.value)))}
                value={Number(x.value)}
              />{" "}
              {x.value} {data.metric_units[x.key]}
            </div>
          ))}
        </figure>
      ))}
      <table>
        <caption>전형별 공식 지표</caption>
        <thead>
          <tr>
            <th>학년도 · 전형</th>
            <th>지표</th>
            <th>결과</th>
          </tr>
        </thead>
        <tbody>
          {rows
            .filter((x) => !year || x.route.admission_year === Number(year))
            .map((x, i) => (
              <tr key={i}>
                <th scope="row">
                  {x.route.admission_year} ·{" "}
                  {["수시", "정시"].includes(x.route.phase)
                    ? x.route.phase
                    : "시기 미확인"}{" "}
                  · {x.route.track}
                  <br />
                  <Source
                    url={x.source.url}
                    title={x.page ? x.page + "쪽" : "출처"}
                  />
                </th>
                <td>
                  {labels[x.key] || x.key}
                  <p>
                    {x.contract?.grade_regime === "rank9"
                      ? "9등급제"
                      : x.contract?.grade_regime === "rank5"
                        ? "5등급제"
                        : ""}
                  </p>
                </td>
                <td>
                  {x.status === "reported" && x.value != null
                    ? x.value + " " + data.metric_units[x.key]
                    : x.status === "not_disclosed"
                      ? "미공개"
                      : "확인 중"}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  );
}
