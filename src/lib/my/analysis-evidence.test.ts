import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { observe, type Metric } from "./analysis-evidence";
import { studyExecution, type Session } from "./study-execution";
import fixture from "./fixtures/study_execution_v1.json";

it("covers 32 contracts, preserves unknown revisions, excludes blocked values", () => {
  const inputs = [
    ["a", "1"],
    ["b", null],
  ] as const;
  const all = Object.entries({ G: 8, M: 9, E: 5, S: 6, X: 4 }).flatMap(
    ([prefix, count]) =>
      Array.from({ length: count }, (_, i) =>
        observe((prefix + (i + 1)) as Metric, 1, "sample", [...inputs]),
      ),
  );
  expect(all.filter((x) => x.value === null).map((x) => x.metric)).toEqual([
    "M9",
    "X4",
  ]);
  expect(
    observe("M9", 1, "sample", [...inputs], { verifiedClassification: true })
      .value,
  ).toBeNull();
  expect(
    observe("M9", 1, "sample", [inputs[0]], { verifiedClassification: true })
      .value,
  ).toBe(1);
  expect(observe("M6", 0, "sample", [...inputs]).value).toBe(0);
  expect(
    observe("G5", 1, "sample", [inputs[0]], { comparison: true }).value,
  ).toBeNull();
  expect(() => observe("G5", NaN, "sample", [...inputs])).toThrow();
  const study = studyExecution(
    fixture.rows as Session[],
    Date.parse(fixture.asOf),
  );
  expect(study.evidence.at(-1)?.value).toBe(48);
  if (process.env.APP96_EVIDENCE_INPUT)
    expect([...all, ...study.evidence]).toEqual(
      JSON.parse(readFileSync(process.env.APP96_EVIDENCE_INPUT, "utf8")),
    );
});
