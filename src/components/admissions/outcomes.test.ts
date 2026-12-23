import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { publicHistory, type DTO } from "./outcomes";
vi.mock("./shared", () => ({}));
const sample = (): DTO => ({
  schema_version: 3,
  routes: [2025, 2024].map((admission_year) => ({
    admission_year,
    university_id: "a",
    track: "지역",
    campus: "본교",
    unit: "공학",
    phase: "수시",
    selection_type: "교과",
    applicant_scope: "등록자",
  })),
  sources: [{ url: "https://example.org/" }],
  metric_units: {
    competition_ratio: "대1",
    recruitment_places: "명",
    school_grade_cut_70: "등급",
  },
  metric_rows: [
    [0, "competition_ratio", "0", "reported", 0, "a", 1, 2, 3, 0, null],
    [1, "competition_ratio", "4.5", "reported", 0, "a", 1, 2, 3, 0, null],
  ],
  comparison_contracts: [{ comparison_allowed: false, grade_regime: "rank9" }],
});
it("separates public history from individual comparison and retains real zero", () => {
  const dto = sample();
  expect(publicHistory(dto)[0].map((x) => x.value)).toEqual(["4.5", "0"]);
  dto.metric_rows.forEach((row) => {
    row[1] = "school_grade_cut_70";
  });
  expect(publicHistory(dto)).toEqual([]);
});
it.each([
  "university_id",
  "track",
  "campus",
  "unit",
  "phase",
  "selection_type",
  "applicant_scope",
] as const)("requires exact %s", (key) => {
  const dto = sample();
  dto.routes[0][key] = "different";
  expect(publicHistory(dto)).toEqual([]);
});
it.each(["", null, "-1", "NaN", "Infinity", " ", "0x1"])(
  "blocks invalid sibling %s",
  (v) => {
    const dto = sample();
    dto.metric_rows[0][2] = v;
    expect(publicHistory(dto)).toEqual([]);
  },
);
it("rejects duplicate or withheld years", () => {
  const dto = sample();
  dto.metric_rows.push([...dto.metric_rows[0]]);
  expect(publicHistory(dto)).toEqual([]);
  dto.metric_rows[2][3] = "not_disclosed";
  expect(publicHistory(dto)).toEqual([]);
});

it("rejects missing or conflicting explicit series identifiers", () => {
  const dto = sample();
  dto.comparison_contracts![0].official_series_id = null;
  expect(publicHistory(dto)).toEqual([]);
  dto.comparison_contracts![0].official_series_id = "a";
  dto.metric_rows[1][9] = 1;
  expect(publicHistory(dto)).toEqual([]);
  dto.comparison_contracts!.push({...dto.comparison_contracts![0],official_series_id:"b"});
  expect(publicHistory(dto)).toEqual([]);
});
if (process.env.TRACK_C_HISTORY) {
  it("reads every private official history DTO", () => {
    const data: DTO[] = JSON.parse(readFileSync(process.env.TRACK_C_HISTORY!, "utf8"));
    expect(data).toHaveLength(53);
    for (const dto of data) {
      const graphs = publicHistory(dto);
      expect(graphs).toHaveLength(2);
      for (const series of graphs) {
        expect(series.map((r) => r.route.admission_year)).toEqual([2025, 2026]);
        expect(series.every((r) => r.contract?.comparison_allowed === false)).toBe(true);
      }
    }
  });
}
