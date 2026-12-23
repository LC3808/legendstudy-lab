// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  GradeExplorer,
  LossExplorer,
  scoreLoss,
  scoredCourses,
  weighted,
} from "./personal";
import type { Attempt } from "./play";
const courses = ["수학", "영어", "과학"].map((id, i) => ({
  id,
  revision: 1,
  context: {
    academic_year: 2026,
    semester: 1,
    grade: 1,
    curriculum: "2022",
    entry_year: 2026,
  },
  values: {
    scheme: "rank5",
    subject_name: id,
    subject_group: id,
    rank_grade: [3, 2, 4][i],
    credits: [4, 4, 2][i],
  },
}));
it("supports a reversible what-if without modifying the saved courses", () => {
  render(<GradeExplorer courses={courses} />);
  fireEvent.change(screen.getByLabelText("수학 가정"), {
    target: { value: "2" },
  });
  expect(screen.getByText("실제 2.80 → 가정 2.40등급")).toBeInTheDocument();
  fireEvent.click(screen.getByText("가정 초기화"));
  expect(screen.getByText("실제 2.80 → 가정 2.80등급")).toBeInTheDocument();
  expect(courses[0].values.rank_grade).toBe(3);
});
it("excludes replaced and not-completed courses", () => {
  const rows = scoredCourses([
    ...courses,
    {
      ...courses[0],
      id: "replacement",
      values: {
        ...courses[0].values,
        replaces_course_key: "수학",
        completion_status: "not_completed",
      },
    },
  ]);
  expect(weighted(rows)).toBe(2.67);
  expect(weighted([])).toBeNull();
});
const attempt: Attempt = {
  user_id: "test",
  id: "trial",
  max_score: 9,
  raw_score: 2,
  answers: [2, 3, 4].map((points_snapshot, i) => ({
    points_snapshot,
    question_number: i + 1,
    is_correct: i === 0,
    awarded_points: i === 0 ? 2 : 0,
    all_credit_snapshot: i === 0,
    submitted_answer: i === 1 ? 2 : null,
    correct_answer_snapshot: 3,
    accepted_answers_snapshot: [3],
  })),
};
it("reconciles awarded, incorrect and unanswered including all-credit", () => {
  expect(scoreLoss(attempt)).toEqual({ earned: 2, wrong: 3, blank: 4, max: 9 });
  expect(scoreLoss({ ...attempt, raw_score: 3 })).toBeNull();
  expect(scoreLoss({ ...attempt, max_score: 10 })).toBeNull();
});
it("selects the real unanswered loss only", () => {
  const select = vi.fn();
  render(<LossExplorer attempt={attempt} select={select} />);
  fireEvent.click(screen.getByText("미응답 손실 4점"));
  expect(select).toHaveBeenCalledWith([attempt.answers[2]], "미응답 손실");
  fireEvent.click(screen.getByText("구간별"));
  expect(screen.getByText(/1~3번/)).toBeInTheDocument();
});

it("uses the same KST day in the study chart and table", async () => {
  const { StudyBars } = await import("../my/study-summary");
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: "2026-12-" + (17 + i),
    milliseconds: i * 60000,
  }));
  render(<StudyBars days={days} interactive />);
  fireEvent.click(screen.getByLabelText("2026-12-18 학습시간"));
  expect(
    screen.getByText("2026-12-18 · 1분 · 최근 7일 중 6일 학습"),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByText("표 보기"));
  expect(screen.getByRole("table")).toBeVisible();
  expect(screen.getByRole("cell", { name: "1분" })).toBeVisible();
});

it("splits question six into a second five-question window", () => {
  const row = {
    ...attempt,
    raw_score: 0,
    max_score: 24,
    answers: Array.from({ length: 6 }, (_, i) => ({
      ...attempt.answers[2],
      question_number: i + 1,
    })),
  };
  const select = vi.fn();
  render(<LossExplorer attempt={row} select={select} />);
  fireEvent.click(screen.getByText("구간별"));
  expect(screen.getByText(/1~5번/)).toBeVisible();
  fireEvent.click(screen.getByText(/6~6번/));
  expect(select).toHaveBeenLastCalledWith([row.answers[5]], "6~6번");
});
