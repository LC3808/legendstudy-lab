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
export type DTO = {
  schema_version: number;
  routes: {
    university_id: string;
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
    official_series_id?: string | null;
    series_note?: string;
    comparison_allowed: boolean;
    grade_regime: string;
    rule_revision_id?: string;
    population?: { kind: string };
    denominator?: string;
  }[];
};
function decodedRows(data: DTO) {
  return data.metric_rows.map(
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
  );
}
// Official time series are descriptive. Never use this to authorize comparison
// with personal grades, conversion or prediction. Keep invalid siblings until
// grouping so a duplicate or withheld year cannot disappear from the check.
export function publicHistory(data: DTO) {
  const groups = new Map<string, ReturnType<typeof decodedRows>>();
  for (const r of decodedRows(data)) {
    if (
      !r.route ||
      !["recruitment_places", "competition_ratio"].includes(r.key)
    )
      continue;
    const {
      university_id,
      track,
      campus,
      unit,
      phase,
      selection_type,
      applicant_scope,
    } = r.route;
    const dimensions = [
      university_id,
      track,
      campus,
      unit,
      phase,
      selection_type,
      applicant_scope,
      r.key,
      data.metric_units[r.key],
    ];
    if (!dimensions.every((v) => typeof v === "string" && v.trim())) continue;
    const identity = JSON.stringify(dimensions);
    const group = groups.get(identity) ?? [];
    group.push(r);
    groups.set(identity, group);
  }
  return [...groups.values()]
    .filter(
      (g) =>
        g.length > 1 &&
        (g.every((r) => !Object.hasOwn(r.contract ?? {}, "official_series_id")) ||
          g.every((r) => typeof r.contract?.official_series_id === "string" &&
            r.contract.official_series_id.trim() !== "" &&
            r.contract.official_series_id === g[0].contract?.official_series_id)) &&
        new Set(g.map((r) => r.route.admission_year)).size === g.length &&
        g.every(
          (r) =>
            !!r.source?.url &&
            Number.isInteger(r.route.admission_year) &&
            r.route.admission_year > 0 &&
            r.status === "reported" &&
            r.value != null &&
            /^\d+(?:\.\d+)?$/.test(String(r.value)) &&
            Number.isFinite(Number(r.value)) &&
            (r.key !== "recruitment_places" ||
              Number.isSafeInteger(Number(r.value))),
        ),
    )
    .map((g) =>
      g.sort((a, b) => a.route.admission_year - b.route.admission_year),
    );
}
export function Outcomes({ id }: { id: string }) {
  const { data, status } = useRpc<DTO>("public_outcomes", { p_unit_id: id });
  if (!data) return status;
  return <PublishedOutcomes key={id} data={data} />;
}
export function PublishedOutcomes({ data }: { data: DTO }) {
  const [year, set] = useState("");
  const [series, show] = useState(0);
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
  const rows = decodedRows(data).filter((r) => r.route && r.source);
  const graphs = publicHistory(data);
  const g = graphs[series] ?? graphs[0];
  return (
    <section>
      <h2>공개 입결</h2>
      <label>
        표에 표시할 학년도
        <select value={year} onChange={(e) => set(e.target.value)}>
          <option value="">전체</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </label>
      <p>
        모집인원과 경쟁률은 공식 발표 이력입니다. 개인 성적과 비교하지 않습니다.
      </p>
      {!graphs.length && (
        <p>
          동일한 기준이 확인된 연도별 자료가 없어 비교 그래프를 제공하지
          않습니다.
        </p>
      )}
      {g && (
        <figure className="ac-series">
          <label>
            발표 이력 선택
            <select
              value={series}
              onChange={(e) => show(Number(e.target.value))}
            >
              {graphs.map(([x], index) => (
                <option key={index} value={index}>
                  {x.route.track} · {labels[x.key]}
                </option>
              ))}
            </select>
          </label>
          <figcaption>
            {g[0].route.unit} · {g[0].route.track} · {labels[g[0].key]}
          </figcaption>
          {g[0].contract?.series_note && <p>{g[0].contract.series_note}</p>}
          {g.map((x) => (
            <div key={x.route.admission_year}>
              <button
                type="button"
                aria-pressed={year === String(x.route.admission_year)}
                onClick={() => set(String(x.route.admission_year))}
              >
                {x.route.admission_year}년 표 보기
              </button>{" "}
              <span className="ac-series-bar" aria-hidden>
                <i
                  style={{
                    width:
                      (100 * Number(x.value)) /
                        Math.max(1, ...g.map((z) => Number(z.value))) +
                      "%",
                  }}
                />
              </span>
              {x.value} {data.metric_units[x.key]}
            </div>
          ))}
        </figure>
      )}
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
