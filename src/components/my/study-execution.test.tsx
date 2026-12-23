// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
  expect(screen.getByText("계획 대비 실행 48% · 2회")).toBeTruthy();
  fireEvent.click(screen.getByText("공부시간과 계획 근거"));
  expect(screen.getByText("계획 25분 · 실행 12분")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "26" } });
  expect(screen.getByText("테스트 2 · 10분")).toBeTruthy();
  expect(screen.getByText("테스트 3 · 5분")).toBeTruthy();
});
