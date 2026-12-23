// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PublishedOutcomes, publicHistory, type DTO } from "./outcomes";
vi.mock("./shared", () => ({
  Source: ({ title }: { title: string }) => <span>{title}</span>,
}));
if (process.env.TRACK_C_LONG) {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(
        process.env.TRACK_C_LONG!.replace("long_history", name),
        "utf8",
      ),
    ) as DTO[];
  const dtos: DTO[] = process.env.TRACK_C_RPC
    ? JSON.parse(readFileSync(process.env.TRACK_C_RPC, "utf8"))
    : read("long_history");
  it("preserves 106 series and permits only verified new histories", () => {
    const series = dtos.flatMap(publicHistory);
    expect(series).toHaveLength(208);
    expect(series.filter((s) => s.length === 4)).toHaveLength(94);
    expect(series.filter((s) => s.length === 3)).toHaveLength(2);
  });
  it("opens the correct year and preserves its published population", () => {
    const view = render(
      <PublishedOutcomes data={dtos.find((d) => d.routes.length === 4)!} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "2023년 표 보기" }));
    expect(
      screen.getByRole("combobox", { name: "표에 표시할 학년도" }),
    ).toHaveProperty("value", "2023");
    expect(screen.getAllByText("지원인원 ÷ 모집인원").length).toBeGreaterThan(
      0,
    );
    view.unmount();
  });
  if (process.env.TRACK_C_REGULAR)
    it("adds single-year regular results without extending annual series", () => {
      const joined = JSON.parse(
        readFileSync(process.env.TRACK_C_REGULAR!, "utf8"),
      ) as DTO[];
      expect(joined).toHaveLength(53);
      expect(joined.flatMap(publicHistory)).toHaveLength(208);
      const data = joined[0];
      render(<PublishedOutcomes data={data} />);
      fireEvent.click(screen.getByText("공식 지표 그래프"));
      fireEvent.change(screen.getByLabelText("학년도 · 모집단위 · 전형"), {
        target: { value: String(data.routes.length - 1) },
      });
      expect(
        screen.getByText(/국어백분위평균 /, { selector: "summary" }),
      ).toBeTruthy();
    });
  it("opens selectable evidence for reported shares only", () => {
    const dto = read("pending_history").find(
      (x) =>
        x.routes[0].phase === "정시" &&
        x.metric_rows.every((m) => m[3] === "reported"),
    )!;
    render(<PublishedOutcomes data={dto} />);
    fireEvent.click(screen.getByText("공식 지표 그래프"));
    const item = screen.getByText(/미적분응시비율 /, { selector: "summary" });
    fireEvent.click(item);
    expect(item.parentElement?.textContent).toContain("최종등록자 전체");
    expect(item.parentElement?.textContent).toContain("PDF");
    expect(screen.queryByText("명목 경쟁률", { exact: true })).toBeNull();
  });
}
it("rejects extra trends with missing contracts", () => {
  const route = {
    university_id: "u",
    campus: "a",
    unit: "b",
    phase: "수시",
    track: "c",
    selection_type: "d",
    applicant_scope: "e",
  };
  const dto: DTO = {
    schema_version: 3,
    routes: [2025, 2026].map((admission_year) => ({
      ...route,
      admission_year,
    })),
    sources: [{ url: "https://example.org" }],
    metric_units: { minimum_met_rate: "%" },
    metric_rows: [0, 1].map((i) => [
      i,
      "minimum_met_rate",
      "80",
      "reported",
      0,
      "a",
      1,
      2,
      3,
      0,
      null,
    ]),
  };
  expect(publicHistory(dto)).toEqual([]);
});
