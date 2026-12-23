// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import type { API } from "./core";
import { TopicPractice } from "./topic-practice";

vi.mock("../materials/pdf-viewer", async () => {
  const { useEffect, useState } = await import("react");
  return {
    MaterialPdfViewer: function Viewer({
      load,
      jumpPage,
    }: {
      load: () => Promise<Uint8Array>;
      jumpPage: number;
    }) {
      const [label, set] = useState("");
      useEffect(() => {
        load().then(
          () => set("확인 " + jumpPage),
          () => set("차단"),
        );
      }, [load, jumpPage]);
      return <span>{label}</span>;
    },
  };
});
afterEach(() => vi.unstubAllGlobals());
it("keeps unclassified questions out of personal analysis", async () => {
  const rpc = vi.fn().mockResolvedValue({ state: "unclassified" });
  const { container } = render(
    <TopicPractice
      api={{ rpc, owner: "test" } as unknown as API}
      attempt="a"
    />,
  );
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("app96_m9", {
      p_owner: "test",
      p_attempt: "a",
    }),
  );
  expect(container.textContent).toBe("");
});
const file = process.env.M9_PAYLOAD,
  paths = process.env.M9_PDF_PATHS;
if (file && paths) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  const pdf: Record<string, string> = JSON.parse(readFileSync(paths, "utf8"));
  const first = data.items[0],
    next = first.related[0];
  function mount(mismatch = false) {
    const eq = vi.fn();
    const query = {
      data: Object.keys(pdf).map((id) => ({ id, title: "학습.pdf" })),
      eq,
    };
    eq.mockReturnValue(query);
    const api = {
      owner: "student",
      check: async () => {},
      client: {
        from: () => ({ select: () => query }),
        auth: {
          getSession: async () => ({
            data: { session: { access_token: "test" } },
          }),
        },
      },
    };
    let retried = false;
    const rpc = vi.fn(
      async (_name: string, params: Record<string, unknown>) => {
        if (!params.p_request) return data;
        if (!retried) {
          retried = true;
          throw Error();
        }
        return {
          state: "graded",
          correct: true,
          accepted: [2],
          answer: 2,
          related: true,
        };
      },
    );
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (_url, init) =>
          new Response(
            mismatch
              ? "%PDF-altered"
              : readFileSync(pdf[JSON.parse(init.body).id]),
          ),
      ),
    );
    render(
      <TopicPractice
        api={{ ...api, rpc } as unknown as API}
        attempt="attempt"
      />,
    );
    return rpc;
  }
  it("shows the SQL series, compares first attempts and grades linked practice with a stable retry id", async () => {
    const rpc = mount();
    expect(await screen.findByText(/23\/60/)).toBeVisible();
    fireEvent.click(screen.getByText("유형별"));
    expect(screen.getByText("유형별 정답률")).toBeVisible();
    fireEvent.click(screen.getByText("단원별"));
    fireEvent.click(screen.getByText(new RegExp(first.unit + " ·")));
    fireEvent.click(screen.getByRole("button", { name: "연계 문제 더 풀기" }));
    expect(await screen.findByText("확인 " + next.paper_page)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByText("연습 채점하기"));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByText("연습 채점하기"));
    expect(await screen.findByText("정답이에요")).toBeVisible();
    expect(rpc.mock.calls[1][1]).toEqual({
      p_owner: "student",
      p_attempt: "attempt",
      p_origin: first.question_id,
      p_question: next.question_id,
      p_revision: data.revision,
      p_answer: 2,
      p_request: expect.any(String),
    });
    expect(rpc.mock.calls[2]).toEqual(rpc.mock.calls[1]);
    expect(rpc.mock.calls[3][1]).toEqual({
      p_attempt: "attempt",
      p_owner: "student",
    });
    fireEvent.click(screen.getByText("정답과 해설"));
    expect(await screen.findByText("확인 " + next.solution_page)).toBeVisible();
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/materials/exam-paper",
      expect.objectContaining({
        body: JSON.stringify({ id: next.solution_id }),
      }),
    );
  });
  it("prevents submitting from a changed paper", async () => {
    const rpc = mount(true);
    fireEvent.click(
      await screen.findByRole("button", { name: "틀린 문제 다시 풀기" }),
    );
    expect(await screen.findByText("차단")).toBeVisible();
    expect(screen.getByText("연습 채점하기")).toBeDisabled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
}
