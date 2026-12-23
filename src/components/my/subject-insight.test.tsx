// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { gradeChanges, subjectRows, SubjectView } from "./subject-insight";
import type { API, RecordRow } from "../labs/core";
const grade = {
  group: "subject:수학",
  scheme: "rank5",
  average: 1.5,
  eligible_count: 1,
  missing_count: 0,
};
const note = {
  key_id: "k",
  number: 1,
  subject: "수학",
  review_state: "reviewed",
  review_revision: 1,
  hidden: false,
  score_deleted: false,
};
const exam = {
  exam_id: "exam a",
  attempt_id: "a",
  exam_title: "합성",
  exam_date: "2026-12-02",
  subject_label: "수학",
  raw_score: 0,
  max_score: 100,
} as RecordRow & { exam_date: string };
const data = {
  grades: [
    grade,
    { ...grade, scheme: "rank9", average: 2 },
    { ...grade, missing_count: 1 },
    { ...grade, group: "subject:미분류" },
  ],
  notes: [
    note,
    { ...note, subject: "영어", hidden: true },
    { ...note, score_deleted: true },
  ],
  exams: [
    exam,
    { ...exam, subject_label: "영어", attempt_id: "b", exam_id: "exam b" },
  ],
  partial: false,
};
const time = { 수학: 1620000, 미분류: 600000, "과목 겹침": 180000 };
it("matches exact labels, preserves grade scales and excludes hidden or deleted records", () => {
  const rows = subjectRows(data, time);
  expect(rows.map((r) => r.name)).toEqual(["수학", "영어"]);
  expect(rows[0].grades.map((g) => g.scheme)).toEqual(["rank5", "rank9"]);
  expect(rows[0].notes).toEqual([note]);
  expect(rows[1].ms).toBeNull();
  expect(rows[1].notes).toEqual([]);
});
it("switching subjects changes score, activity, review state and exam link", () => {
  render(
    <SubjectView
      api={{} as API}
      data={data}
      time={time}
      dates="12/17 ~ 12/23"
      reload={() => {}}
    />,
  );
  expect(screen.getByText("12/17 ~ 12/23 · 27분")).toBeTruthy();
  expect(
    screen.getByText("오답 기록 1문항 · 아직 복습하지 않은 문제 0문항"),
  ).toBeTruthy();
  expect(screen.getByText(/0\/100점/).getAttribute("href")).toContain(
    "attempt=a",
  );
  expect(screen.getByText(/최근 시험 다시 풀기/).getAttribute("href")).toBe(
    "/exam-analysis/scoring/?exam=exam%20a",
  );
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "영어" } });
  expect(screen.getByText(/최근 시험 다시 풀기/).getAttribute("href")).toBe(
    "/exam-analysis/scoring/?exam=exam%20b",
  );
  expect(screen.getByText(/공부 기록 없음/)).toBeTruthy();
  expect(screen.queryByText(/누적 내신/)).toBeNull();
  expect(screen.getByText(/0\/100점/).getAttribute("href")).toContain(
    "attempt=b",
  );
});

it("compares only distinct official first grades with identical scope", () => {
  const row = {
    ...exam,
    exam_id: "a",
    attempt_id: "1",
    submitted_at: "2026-04-03",
    academic_year: 2026,
    subject_id: "math",
    grade_level: 3,
    attempt_number: 1,
    grade_kind: "confirmed",
    grade_best: 3,
    grade_worst: 3,
    grade_basis: { method: "official_raw" },
    exam_date: "2026-04-02",
  };
  const next = {
    ...row,
    exam_id: "b",
    attempt_id: "2",
    grade_best: 2,
    grade_worst: 2,
    exam_date: "2026-06-02",
    submitted_at: "2026-06-03",
  };
  const now = Date.parse("2026-06-10");
  expect(
    gradeChanges(
      [
        row,
        next,
        { ...next, attempt_number: 2, grade_best: 1, grade_worst: 1 },
      ],
      now,
    )[0].evidence.value,
  ).toBe(-1);
  expect(
    gradeChanges([row, { ...next, grade_kind: "estimated" }], now),
  ).toEqual([]);
  expect(
    gradeChanges([row, next, { ...next, grade_best: 1, grade_worst: 1 }], now),
  ).toEqual([]);
});
