import { describe, expect, it } from "vitest";
import { goalError, schoolYear, type Goal } from "./model";
import { publicReleaseRoutes } from "@/lib/release-routes";

const goal = (i: number): Goal => ({
  id: String(i),
  name: "대학",
  university_id: String(i),
  year: 2028,
  track_ids: [],
  tracks: [],
  revision: 1,
});
describe("입시 LAB", () => {
  it("keeps interests separate and distinguishes manual units and unspecified scopes", () => {
    const g = { ...goal(1), manual_unit: "국어국문학과" };
    const check = goalError([g]);
    expect(check("1", 2028, "", "", " 국어국문학과 ", [])).toContain("이미");
    expect(check("1", 2028, "", "", "경영", [])).toBeUndefined();
    expect(check("1", 2028, "", "", "", [])).toBeUndefined();
    expect(check("1", 2029, "", "", "국어국문학과", [])).toBeUndefined();
    expect(
      goalError([g], g.id)("1", 2028, "", "", "국어국문학과", []),
    ).toBeUndefined();
  });
  it("checks 20/40/5 on the client", () => {
    const goals = Array.from({ length: 20 }, (_, i) => goal(i));
    expect(goalError(goals)("21", 2028, "", "", "", [])).toContain("20");
    expect(goalError(goals)("1", 2028, "", "other", "", [])).toBeUndefined();
    const full = [...goals, ...goals].map((g, i) => ({ ...g, unit_id: String(i) }));
    expect(goalError(full)("1", 2028, "", "", "", [])).toBeUndefined();
    expect(
      goalError(full)("1", 2028, "", "other", "", []),
    ).toContain("40");
    expect(
      goalError([])("1", 2028, "", "other", "", Array(6).fill("id")),
    ).toContain("5");
  });
  it("uses the Korean school year and exposes public entry", () => {
    expect(
      schoolYear(
        {
          academic_status: "student",
          grade_level: 2,
          neis_office_code: null,
          neis_school_code: null,
        },
        new Date("2027-02-28T14:59:59Z"),
      ),
    ).toBe(2028);
    expect(publicReleaseRoutes.some((x) => x.href === "/admissions/")).toBe(
      true,
    );
  });
});
