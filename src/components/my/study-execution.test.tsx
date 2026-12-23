// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StudyBars } from "./study-summary";
import { StudyExecutionPanel } from "./study-execution";
import fixture from "@/lib/my/fixtures/study_execution_v1.json";
import { studyExecution, type Session } from "@/lib/my/study-execution";

vi.mock("./owner-data", () => ({
  useOwnerData: () => ({
    data: studyExecution(fixture.rows as Session[], Date.parse(fixture.asOf)),
  }),
}));
it("shows the selected day's active time and the completed plan evidence", () => {
  render(<StudyExecutionPanel asOf={fixture.asOf} />);
  expect(screen.getByText("학습 계획 달성률 48% · 2회")).toBeTruthy();
  fireEvent.click(screen.getByText("과목별 공부시간과 계획"));
  expect(screen.getByText("계획 25분 · 실행 12분")).toBeTruthy();
  const day = screen.getByRole("button", { name: /2026-12-22/ });
  fireEvent.click(day);
  expect(day.getAttribute("aria-pressed")).toBe("true");
  const calendar = screen.getByRole("group", { name: "최근 28일 학습 달력" });
  expect(calendar.style.gridTemplateColumns).toContain("repeat(7");
  expect(calendar.querySelector("button")?.style.gridColumnStart).toBe("4");
  expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("26");
  expect(screen.getByText("테스트 2 · 10분")).toBeTruthy();
  expect(screen.getByText("테스트 3 · 5분")).toBeTruthy();
});

it("keeps missing dates distinct from observed activity in the weekly graph and table", () => {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: "2026-12-" + (17 + i),
    milliseconds: i * 60000,
  }));
  const { container } = render(<StudyBars days={days} interactive />);
  expect(container.querySelector(".my-study__avg")).toBeNull();
  expect(
    container.querySelector('[data-empty="true"]')?.getAttribute("height"),
  ).toBe("2");
  fireEvent.click(screen.getByRole("button", { name: "2026-12-17 학습시간" }));
  expect(
    screen.getByText("2026-12-17 · 기록 없음 · 최근 7일 중 공부한 날 6일"),
  ).toBeVisible();
  fireEvent.click(screen.getByText("표 보기"));
  expect(screen.getByRole("cell", { name: "기록 없음" })).toBeVisible();
});
