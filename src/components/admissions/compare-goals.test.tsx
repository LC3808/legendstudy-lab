// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GoalComparison } from "./compare-goals";
const { read } = vi.hoisted(() => ({
  read: vi.fn(() => ({
    data: {
      tracks: [
        {
          id: "track",
          kind: "시행계획",
          name: "교과전형",
          quota: "0",
          details: { 수능최저: "공식 조건" },
        },
      ],
    },
  })),
}));
vi.mock("./shared", () => ({
  useRpc: read,
  route: () => "/",
  Source: () => null,
}));
vi.mock("../my/learning-actions", () => ({ LearningActions: () => null }));
const goals = ["A", "B", "C"].map((id) => ({
  id,
  name: id,
  university_id: id,
  revision: 1,
  year: 2028,
  track_ids: ["track"],
  tracks: ["교과"],
  unit_id: id,
}));
it("fetches only chosen goals, preserves real zero and limits selection to two", () => {
  render(<GoalComparison goals={goals} />);
  expect(read).not.toHaveBeenCalled();
  const boxes = screen.getAllByRole("checkbox");
  fireEvent.click(boxes[0]);
  expect(read).toHaveBeenCalledWith("unit_detail", {
    p_unit_id: "A",
    p_year: 2028,
  });
  expect(screen.getByText("모집인원 0명")).toBeVisible();
  expect(screen.getByText(/공식 조건/)).toBeVisible();
  fireEvent.click(boxes[1]);
  expect(boxes[2]).toBeDisabled();
  fireEvent.click(boxes[0]);
  expect(boxes[2]).toBeEnabled();
});
