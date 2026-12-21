import { describe, it, expect, vi } from "vitest";
import { grade, service, shortTitle, type Paper, type RecordRow } from "./core";
import { subjectInput } from "./exam";
import { cohort } from "./school";
import { onRequestPost } from "../../../functions/api/materials/exam-paper";
import { legendStudySupabaseUrl } from "@/lib/auth-config";
describe("LAB contracts", () => {
  it.each([
    ["0", "", "짝수형", 0, null],
    ["", "3", "홀수형", null, 3],
    ["92.125", "1", "짝수형", 92.125, 1],
  ])("saves score %s grade %s", (score, g, form, raw, n) => {
    const data = new FormData();
    data.set("score0", String(score));
    data.set("grade0", String(g));
    data.set("variant0", String(form));
    expect(
      subjectInput(
        { paper_variant: "기하 · 홀수형", max_score: 100 } as Paper,
        data,
        0,
      ),
    ).toEqual([
      expect.objectContaining({
        raw_score: raw,
        student_grade: n,
        paper_variant: "기하 · " + form,
      }),
    ]);
  });
  it("rejects precision loss, over-max and blank records", () => {
    const data = new FormData(),
      p = { max_score: 50 } as Paper;
    expect(subjectInput(p, data, 0)).toEqual([]);
    for (const s of ["50.001", "1.0001", "-1", "3e1"]) {
      data.set("score0", s);
      expect(() => subjectInput(p, data, 0)).toThrow();
    }
  });
  it("keeps source precedence and uncertainty", () => {
    expect(grade({ student_grade: 4, system_grade: 3 } as RecordRow)).toContain(
      "4등급",
    );
    expect(
      grade({
        grade_best: 2,
        grade_worst: 3,
        grade_kind: "estimated",
      } as RecordRow),
    ).toBe("예상 2~3등급");
    expect(grade({} as RecordRow)).toBe("—");
    expect(
      shortTitle("[2023년 11월 시행] 2024학년도 수능 기출 - 문제, 답"),
    ).toBe("2024학년도 수능 기출");
  });
  it("uses entry year for grade scheme", () => {
    expect(cohort(2024).max).toBe(9);
    expect(cohort(2025).max).toBe(5);
  });
  it("does not dispatch a command to a changed account", async () => {
    const rpc = vi.fn(),
      api = service(
        {
          rpc,
          auth: {
            getSession: async () => ({
              data: { session: { user: { id: "b" } } },
            }),
          },
        } as never,
        "a",
      );
    await expect(api.rpc("internal_grade_list")).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
    expect(api.request(["one"])).toBe(api.request(["one"]));
    expect(api.request(["two"])).not.toBe(api.request(["one"]));
  });
  it("blocks PDF requests outside the official origin, unauthenticated, and arbitrary URLs", async () => {
    const env = {
      MATH_SUPABASE_URL: legendStudySupabaseUrl,
      MATH_SUPABASE_PUBLISHABLE_KEY: "test",
    };
    for (const [origin, token, code] of [
      ["https://other.invalid", "Bearer test", 403],
      ["https://lab.legendstudy.com", "", 401],
      ["https://lab.legendstudy.com", "Bearer test", 400],
    ] as const) {
      const request = new Request(
        "https://lab.legendstudy.com/api/materials/exam-paper",
        {
          method: "POST",
          headers: { origin, Authorization: token },
          body: JSON.stringify({ id: "https://invalid.example" }),
        },
      );
      expect((await onRequestPost({ request, env })).status).toBe(code);
    }
  });
  it.each([200, 302])("uses Workers-compatible PDF fetch and rejects redirects (%i)", async (status) => {
    const id = "01234567-89ab-cdef-0123-456789abcdef";
    const env = {
      MATH_SUPABASE_URL: legendStudySupabaseUrl,
      MATH_SUPABASE_PUBLISHABLE_KEY: "test",
    };
    const request = new Request("https://lab.legendstudy.com/api/materials/exam-paper", {
      method: "POST",
      headers: { origin: "https://lab.legendstudy.com", Authorization: "Bearer test" },
      body: JSON.stringify({ id }),
    });
    const mock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json([{ id }]))
      .mockResolvedValueOnce(Response.json({
        status: "resolved", resource_id: id, kind: "pdf",
        target: "https://blog.kakaocdn.net/dna/a/b/test.pdf",
      }))
      .mockResolvedValueOnce(new Response("%PDF-1.7", { status }));
    try {
      const response = await onRequestPost({ request, env });
      expect(response.status).toBe(status === 200 ? 200 : 502);
      expect(mock.mock.calls).toHaveLength(4);
      for (const [, init] of mock.mock.calls) expect(init?.redirect).toBe("manual");
      expect(mock.mock.calls[3][1]?.headers).toBeUndefined();
    } finally {
      mock.mockRestore();
    }
  });
});
