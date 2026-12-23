// @vitest-environment jsdom
import { expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RoundEvidence } from "./round-evidence";
import type { GrowthPoint } from "@/lib/my/growth-history";
function point(
  id: string,
  priorId: string | null,
  stars: number,
  pin = "v1",
): GrowthPoint {
  return {
    runId: id,
    at: "2026-12-23",
    label: "첨삭",
    report: {
      id,
      priorId,
      pins: ["q", pin],
      summary: "",
      answer: "",
      question: "",
      rubric: [
        {
          id: "c",
          name: "논리",
          stars,
          value: "NEEDS_IMPROVEMENT",
          feedback: "",
        },
      ],
      strengths: [],
      weaknesses: [],
      actions: [],
      nextSteps: [],
    },
  };
}
it("uses explicit matched rubric judgments and preserves gaps", () => {
  const a = point("a", null, 1),
    b = point("b", "a", 2);
  const view = render(<RoundEvidence points={[a, b]} />);
  fireEvent.click(screen.getByText("평가 요소별 성취도와 단계 변화"));
  expect(screen.getByText(/직전 대비 \+1단계/)).toBeVisible();
  expect(screen.getByText(/반복되는 보완점 1개/)).toBeVisible();
  view.rerender(<RoundEvidence points={[a, point("b", "a", 2, "v2")]} />);
  expect(screen.queryByText(/반복되는 보완점/)).toBeNull();
  expect(screen.queryByText(/직전 대비/)).toBeNull();
});
