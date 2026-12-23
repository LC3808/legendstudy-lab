// @vitest-environment jsdom
import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { reviewProgress, ReviewProgress } from "./review-progress";
const reviews = [
  "resolved",
  "improved",
  "unchanged",
  "recurred",
  "unknown",
  "other",
].map((outcome) => ({ outcome, reason: "" }));
it("counts only judged follow-ups, preserving the distinct outcomes", () => {
  expect(reviewProgress(reviews)).toEqual({
    resolved: 1,
    improved: 1,
    unchanged: 1,
    recurred: 1,
    unknown: 2,
    judged: 4,
  });
  render(<ReviewProgress reviews={reviews} />);
  expect(screen.getByText("해결 1/4개 · 25%")).toBeInTheDocument();
});
it("shows no invented zero when all outcomes are unknown", () => {
  render(<ReviewProgress reviews={reviews.slice(4)} />);
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.getByText(/판단 불가 2개/)).toBeVisible();
});
