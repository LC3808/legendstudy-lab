// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { bands, ExamPatterns, recovery, afterReview } from "./repeated";
import fixture from "./repeated_loss_v1.json";
import type { API } from "./core";

const exams = fixture.exams as unknown as Parameters<typeof bands>[0];
it("M6 shared first attempts only, loss denominator includes blanks and accepted answers", () => {
  const result = bands(exams);
  expect(
    result.map((b) => [
      b.points,
      b.loss,
      b.total,
      b.percent,
      b.series.length,
      b.count,
      b.missedCount,
    ]),
  ).toEqual(fixture.expected);
  expect(result[0].series.map((s) => s.row.attempt_id)).toEqual([
    "id0",
    "id1",
    "id2",
  ]);
  expect(bands([exams[0], exams[0], exams[1]])).toEqual([]);
  expect(bands([exams[0], exams[3]])).toEqual([]);
  expect(
    bands([
      exams[0],
      { ...exams[1], detail: { ...exams[1].detail, scoring_version: "v4" } },
    ]),
  ).toEqual([]);
});
it("M7 M8 same answer key and final review event only", () => {
  const [first, , , last] = exams,
    missed = recovery(first, last)!;
  expect(
    missed.filter((q) => q.is_correct).map((q) => q.question_number),
  ).toEqual(fixture.recovered);
  expect(afterReview(first.row, last.row, missed, fixture.events)).toEqual([
    "3번 · 2026-04-01 11:00:00 복습 → 다시 틀린 문제",
  ]);
  expect(
    afterReview(first.row, last.row, missed, [
      ...fixture.events,
      { ...fixture.events[0], revision: 2, state: "to_review" },
    ]),
  ).toEqual([]);
  expect(recovery(exams[1], last)).toBeNull();
});
it("loads only first attempts on demand and links to the original result", async () => {
  const rpc = vi.fn(
    async (_: string, args: { p_attempt_id: string }) =>
      exams.find((e) => e.row.attempt_id === args.p_attempt_id)!.detail,
  );
  const api = { owner: "owner", rpc, check: async () => {} } as unknown as API;
  render(<ExamPatterns api={api} rows={exams.map((x) => x.row)} />);
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("원점수 범위와 배점별 취약점 분석"));
  fireEvent.click(screen.getByText(/3개 시험/));
  fireEvent.click(await screen.findByText(/2.5점 문항/));
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(screen.getByText(/3개 시험/, { selector: "button" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const formula = screen.getAllByText(
    "감점률 = 감점 ÷ 해당 배점의 총점 × 100",
  )[0];
  expect(formula).not.toBeVisible();
  fireEvent.click(screen.getAllByText("감점률 계산 기준")[0]);
  expect(formula).toBeVisible();
  expect(screen.getAllByText(/수치만 비교해요/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/시험 중 2개에서 감점/)).toHaveLength(1);
  expect(
    screen
      .getAllByText(/고2 모의고사 a/)
      .some(
        (e) => e.getAttribute("href") === "/exam-analysis/results/?attempt=id0",
      ),
  ).toBe(true);
});

it("shows regained points separately from wrong and unanswered retries", async () => {
  const rpc = vi.fn(
    async (_: string, args: { p_attempt_id: string }) =>
      exams.find((e) => e.row.attempt_id === args.p_attempt_id)!.detail,
  );
  const api = { owner: "owner", rpc, check: async () => {} } as unknown as API;
  render(<ExamPatterns api={api} rows={exams.map((x) => x.row)} />);
  fireEvent.click(screen.getByText("원점수 범위와 배점별 취약점 분석"));
  fireEvent.click(screen.getByText(/2회차 비교/));
  expect(await screen.findByText(/다시 맞힌 문항 · 1문항 · 2번/)).toBeVisible();
  expect(screen.getByText(/다시 틀린 문항 · 1문항 · 3번/)).toBeVisible();
  expect(screen.getByText(/2회차 비교/)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByText(/1문항에서 2.5점을 얻었어요/)).toBeVisible();
});
