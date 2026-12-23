import { expect, it } from "vitest";
import fixture from "./fixtures/study_execution_v1.json";
import {
  sessionsForDay,
  studyExecution,
  type Session,
} from "./study-execution";
const rows = fixture.rows as Session[];
const now = Date.parse(fixture.asOf);
it("S2-S5 shared fixture unions plans, excludes uncounted, splits midnight", () => {
  const result = studyExecution([...rows, rows[0]], now);
  expect(result).toMatchObject(fixture.expected);
  expect(sessionsForDay(result.records, result.start + 24 * 86400000)).toEqual([
    { ms: 600000, title: "수학" },
  ]);
});
it("missing plans and streaks stay null", () => {
  expect(studyExecution([rows[0]], now)).toMatchObject({
    planMs: null,
    executedMs: null,
    streak: null,
    percent: null,
  });
});
it("invalid stored duration cannot become execution", () => {
  expect(() =>
    studyExecution([{ ...rows[1], duration_seconds: 99 }], now),
  ).toThrow("INVALID_DURATION");
});
