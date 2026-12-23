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
      onRendered,
    }: {
      load: () => Promise<Uint8Array>;
      jumpPage: number;
      onRendered: (page: number) => void;
    }) {
      const [label, set] = useState("");
      useEffect(() => {
        load().then(
          () => {
            onRendered(jumpPage);
            set("확인 " + jumpPage);
          },
          () => set("차단"),
        );
      }, [load, jumpPage, onRendered]);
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
        if (_name === "app96_m9_session") return {};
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
    expect(await screen.findByText("정답입니다.")).toBeVisible();
    const calls = rpc.mock.calls.filter((c) => c[0] === "app96_m9");
    expect(calls[1][1]).toEqual({
      p_owner: "student",
      p_attempt: "attempt",
      p_origin: first.question_id,
      p_question: next.question_id,
      p_revision: data.revision,
      p_answer: 2,
      p_request: expect.any(String),
    });
    expect(calls[2]).toEqual(calls[1]);
    expect(calls[3][1]).toEqual({
      p_attempt: "attempt",
      p_owner: "student",
    });
    fireEvent.click(screen.getByText("해설 보기"));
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

async function sample(
  duplicate = false,
  blocked = false,
  mixed = false,
  wrong = false,
) {
  const bytes = Buffer.from("%PDF-synthetic");
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(bytes)),
  );
  const sha = Buffer.from(
    await webcrypto.subtle.digest("SHA-256", bytes),
  ).toString("hex");
  const target = {
    verified: true,
    subject: "국어",
    curriculum: "2015",
    exam_id: "doc",
    exam_subject_id: "subject",
    unit: "문학",
    item_type: "외적 준거 적용",
    paper_id: "paper",
    paper_sha256: sha,
    paper_page: 3,
    solution_id: "solution",
    solution_sha256: sha,
    solution_page: 2,
    variant: "공통",
    answer_type: "multiple_choice",
    title: "학평 국어",
    reason: "같은 현대시 유형이에요.",
    fresh: true,
  };
  const questions = Array.from({ length: 5 }, (_, i) => ({
    ...target,
    question_id: String(i),
    number: i + 3,
    answer_key_version_id: "other",
    passage_group: "A",
    passage_page: 2,
    answer_type: i === 0 ? "numeric" : "multiple_choice",
  }));
  const pool = (tier: "B" | "C") =>
    questions.slice(0, tier === "B" ? 3 : 5).map((q) => ({
      ...q,
      tier,
      question_id: tier + q.question_id,
      exam_id: "other",
      item_type: "시어 이해",
      paper_subject_id: "bound-paper",
      solution_subject_id: "bound-solution",
      purpose:
        tier === "B"
          ? "같은 갈래의 다른 표현 연습"
          : "다른 갈래에서 공통 표현 연습",
      reason:
        tier === "B"
          ? "현대시에서 시어의 의미를 찾아요."
          : "고전시가에서도 화자의 태도를 찾아요.",
    }));
  const first = {
    ...target,
    question_id: "origin",
    answer_key_version_id: "key",
    number: 10,
    current: false,
    requires_audio: blocked,
    related: questions,
    alternatives: {
      B: [
        ...pool("B"),
        ...pool("B"),
        ...pool("C"),
        { ...pool("B")[0], question_id: "hidden", reason: "" },
        { ...pool("B")[0], question_id: "hidden2", variant: "짝수형" },
        { ...pool("B")[0], question_id: "hidden3", curriculum: "2022" },
      ],
      C: pool("C"),
    },
    practice: [],
  };
  const group = {
    axis: "교차",
    label: "현대시 × 보기 적용",
    accuracy: 50,
    n: 10,
    tests: 3,
    loss: 4,
    wrong_tests: 2,
    wrong_rate: 40,
    misses: 4,
    blanks: 1,
    trend: [{ at: "2025-01-01", ids: ["origin"], accuracy: 50, n: 1 }],
  };
  const data = {
    state: "ready",
    revision: "revision",
    subject: first.subject,
    curriculum: first.curriculum,
    items: [first],
    total: 40,
    covered: 20,
    tests: 3,
    groups: ["단원", "유형", "갈래", "교차"].map((axis) => ({
      ...group,
      axis,
    })),
    sets: [] as unknown[],
    growth: [
      {
        related: true,
        n: 2,
        hits: 1,
        loss: 2,
        accuracy: 50,
        recent: [false, true],
        repeated: ["현대시"],
        untried: ["운율"],
      },
    ],
  };
  const set = {
    id: "session",
    done: 0,
    hits: 0,
    loss: 0,
    origin: first.question_id,
    questions,
  };
  const rpc = vi.fn(async (name: string, p: Record<string, unknown>) => {
    if (name === "app96_m9_pdf_allowed") return true;
    if (name === "app96_m9") return { ...data };
    if (p.p_action === "start_b" || p.p_action === "start_c") {
      const tier = p.p_action === "start_b" ? "B" : "C";
      const questions = pool(tier);
      if (mixed) questions[0] = pool(tier === "B" ? "C" : "B")[0];
      const result = {
        ...set,
        tier,
        questions,
        purpose: pool(tier)[0].purpose,
      };
      data.sets = [result];
      return result;
    }
    if (p.p_action === "start") {
      const result = {
        ...set,
        questions: duplicate
          ? [questions[0], questions[1], questions[1]]
          : questions.slice(0, Number(p.p_size)),
      };
      data.sets = [result];
      return result;
    }
    if (p.p_action === "submit") {
      set.done++;
      const correct = !(wrong && set.done === 1);
      if (correct) set.hits++;
      const answer = p.p_answer;
      const accepted = correct ? [answer] : [13];
      Object.assign(set.questions[set.done - 1], { answer, correct, accepted });
      data.sets = [{ ...set }];
      return {
        state: "graded",
        answer,
        correct,
        accepted,
        related: true,
        set: { ...set },
      };
    }
    return true;
  });
  const query = {
    data: [
      { id: "paper", title: "시험지.pdf" },
      { id: "solution", title: "해설.pdf" },
    ],
    eq(key: string, value: string) {
      if (
        key === "exam_subject_id" &&
        data.sets.some((s) => (s as { tier?: string }).tier)
      ) {
        expect(value).toBe("bound-paper");
      }
      return this;
    },
  };
  const api = {
    rpc,
    owner: "student",
    check: async () => {},
    client: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: "qa" } } }),
      },
      from: () => ({ select: () => query }),
    },
  } as unknown as API;
  render(<TopicPractice api={api} attempt="test" />);
  await screen.findByText("문항별 학습 분석");
  return rpc;
}
it("keeps an incomplete task out of the exercise flow", async () => {
  await sample(false, true);
  expect(screen.getByText(/이 문제에 필요한 자료를 확인/)).toBeVisible();
  expect(screen.queryByText("틀린 문제 다시 풀기")).toBeNull();
  expect(screen.queryByText("연계 문제 더 풀기")).toBeNull();
  expect(screen.queryByText("5문항 맞춤 세트")).toBeNull();
});
it("blocks duplicate set entries", async () => {
  await sample(true);
  fireEvent.click(screen.getByText("3문항 맞춤 세트"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText("연습 채점하기")).toBeNull();
});
it("supports dynamic axes, growth, passage, numeric submissions and resuming a set", async () => {
  const rpc = await sample();
  fireEvent.change(screen.getByLabelText("세부 분석"), {
    target: { value: "교차" },
  });
  expect(screen.getByText("세부 분석 정답률")).toBeVisible();
  fireEvent.click(screen.getByText("전체 연습 결과"));
  expect(screen.getByText(/아직 연습하지 않은 유형/)).toBeVisible();
  fireEvent.click(screen.getByText("5문항 맞춤 세트"));
  await screen.findByText("확인 2");
  expect(screen.getByLabelText("단답형 답안")).toBeDisabled();
  expect(screen.queryByText("해설 보기")).toBeNull();
  fireEvent.click(screen.getByText("문항으로 · 3번"));
  await screen.findByText("확인 3");
  fireEvent.change(screen.getByLabelText("단답형 답안"), {
    target: { value: "0" },
  });
  fireEvent.click(screen.getByText("연습 채점하기"));
  await screen.findByText("정답입니다.");
  expect(rpc).toHaveBeenCalledWith(
    "app96_m9_session",
    expect.objectContaining({
      p_action: "submit",
      p_set: "session",
      p_origin: "origin",
      p_question: "0",
      p_answer: 0,
    }),
  );
  expect(screen.queryByText("해설 보기")).toBeNull();
  expect(screen.getByText(/같은 해설에/)).toBeVisible();
  fireEvent.click(screen.getByText("다음 문제"));
  await screen.findByText("확인 2");
  expect(screen.getByText("맞춤 세트 · 2 / 5문항")).toBeVisible();
  fireEvent.click(screen.getByText("문제 선택으로 돌아가기"));
  fireEvent.click(screen.getByText(/1\/5 이어 풀기/));
  await screen.findByText("확인 2");
  expect(screen.getByText("4번 내 답")).toBeVisible();
  expect(rpc).toHaveBeenCalledWith("app96_m9_pdf_allowed", {
    p_resource: "paper",
  });
  for (let n = 4; n <= 7; n++) {
    fireEvent.click(screen.getByText("문항으로 · " + n + "번"));
    await screen.findByText("확인 3");
    fireEvent.click(screen.getByText("1"));
    fireEvent.click(screen.getByText("연습 채점하기"));
    await screen.findByText("정답입니다.");
    if (n < 7) {
      expect(screen.queryByText("해설 보기")).toBeNull();
      fireEvent.click(screen.getByText("다음 문제"));
      await screen.findByText("확인 2");
    }
  }
  expect(screen.getByText(/세트 완료 · 연습 결과/)).toBeVisible();
  fireEvent.click(screen.getByText("해설 보기"));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith(
      "app96_m9_session",
      expect.objectContaining({ p_action: "solution", p_set: "session" }),
    ),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText(/세트 완료 · 연습 결과/));
  expect(screen.getByText("맞춤 세트 연습 결과")).toBeVisible();
  expect(screen.getByText("100%")).toBeVisible();
  fireEvent.click(screen.getByText("학습 분석으로 돌아가기"));
  expect(screen.getByText(/연계 5문항 완료/)).toBeVisible();
});

it.each([
  ["같은 갈래의 다른 표현 연습", 3, "start_b"],
  ["다른 갈래에서 공통 표현 연습", 5, "start_c"],
] as const)(
  "selects a separate, verified set for %s",
  async (label, size, action) => {
    const rpc = await sample();
    fireEvent.click(screen.getByText(label + " · " + size + "문항"));
    expect(screen.getAllByText("연계 문제 더 풀기")).toHaveLength(size);
    if (size === 3) expect(screen.queryByText("5문항 맞춤 세트")).toBeNull();
    fireEvent.click(screen.getByText(size + "문항 맞춤 세트"));
    await screen.findByText("확인 2");
    expect(screen.getByText(label)).toBeVisible();
    expect(rpc).toHaveBeenCalledWith(
      "app96_m9_session",
      expect.objectContaining({ p_action: action, p_size: size }),
    );
    fireEvent.click(screen.getByText("문제 선택으로 돌아가기"));
    fireEvent.click(screen.getByText(new RegExp("이어 풀기 · " + label)));
    await screen.findByText("확인 2");
    expect(screen.getByText(label)).toBeVisible();
  },
);
it("blocks cross-purpose responses", async () => {
  await sample(false, false, true);
  fireEvent.click(screen.getByText("같은 갈래의 다른 표현 연습 · 3문항"));
  fireEvent.click(screen.getByText("3문항 맞춤 세트"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText("연습 채점하기")).toBeNull();
});

it("keeps graded details through resume and opens a missed question for read-only review", async () => {
  const rpc = await sample(false, false, false, true);
  fireEvent.click(screen.getByText("5문항 맞춤 세트"));
  for (let i = 3; i < 8; i++) {
    await screen.findByText("확인 2");
    fireEvent.click(screen.getByText("문항으로 · " + i + "번"));
    await screen.findByText("확인 3");
    if (i === 3) {
      expect(screen.queryByText("정답 13")).toBeNull();
      fireEvent.change(screen.getByLabelText("단답형 답안"), {
        target: { value: "0" },
      });
    } else fireEvent.click(screen.getByText("1"));
    fireEvent.click(screen.getByText("연습 채점하기"));
    await screen.findByText(i === 3 ? "다시 확인해 보세요." : "정답입니다.");
    if (i === 3) {
      expect(screen.getByText("내 답 0")).toBeVisible();
      expect(screen.getByText("정답 13")).toBeVisible();
      expect(screen.getByText("1문항 완료 · 20%")).toBeVisible();
      fireEvent.click(screen.getByText("문제 선택으로 돌아가기"));
      fireEvent.click(await screen.findByText(/1\/5 이어 풀기/));
      expect(await screen.findByText("1 × 오답")).toBeVisible();
    } else if (i < 7) fireEvent.click(screen.getByText("다음 문제"));
  }
  fireEvent.click(screen.getByText(/세트 완료 · 연습 결과/));
  expect(screen.getByText("80%")).toBeVisible();
  fireEvent.click(screen.getByText("틀린 문제 다시 확인"));
  await screen.findByText("확인 2");
  expect(screen.queryByText("연습 채점하기")).toBeNull();
  expect(screen.getByText("내 답 0")).toBeVisible();
  fireEvent.click(screen.getByText("해설 보기"));
  fireEvent.click(screen.getByText("연습 결과로 돌아가기"));
  fireEvent.click(screen.getByText("같은 갈래의 다른 표현 연습"));
  expect(
    screen.getByText(/같은 갈래의 다른 표현 연습 · 3문항/),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    rpc.mock.calls.filter(([, p]) => p.p_action === "submit"),
  ).toHaveLength(5);
});

async function analysis(
  subject: string,
  accuracy: number,
  wrong_tests: number,
  n = 20,
  smallSample = false,
) {
  const info = {
    subject,
    curriculum: "2015",
    revision: "v4",
    state: "ready",
    tests: 3,
    covered: 40,
    total: 40,
    coverage: 100,
    overall: { n: 40, hits: 38, accuracy: 95 },
  };
  const origin = {
    question_id: "q",
    exam_id: "e",
    exam_subject_id: "s",
    number: 1,
    verified: true,
    subject,
    curriculum: info.curriculum,
    answer_type: "numeric",
    paper_id: "p",
    paper_sha256: "0".repeat(64),
    solution_id: "r",
    solution_sha256: "1".repeat(64),
    current: false,
    practice: [],
    related: [],
    requires_audio: subject === "영어",
    domain: subject === "영어" ? "듣기" : undefined,
  };
  const groups = [
    "교차",
    "갈래",
    "영역",
    "단원",
    "개념",
    "유형",
    "분야",
    "주제",
    "시대",
  ].flatMap((axis) =>
    ["교육", "사회"].map((label, i) => ({
      axis,
      label: label + (axis === "교차" ? " × 목적 파악" : ""),
      accuracy: i === 0 ? accuracy : 100,
      n: i === 0 ? n : 20,
      wrong_tests: i === 0 ? wrong_tests : 0,
      tests: 3,
      loss: 0,
      misses: 0,
      wrong_rate: 0,
      blanks: 0,
      trend: [{ at: "2025-01-01", ids: ["q"], accuracy: 95, n: 1 }],
    })),
  );
  if (smallSample) {
    groups.push({
      ...groups.find((g) => g.axis === "유형")!,
      label: "의견 파악",
      accuracy: 0,
      wrong_tests: 3,
      n: 4,
    });
  }
  const rpc = vi.fn().mockResolvedValue({ ...info, groups, items: [origin] });
  render(
    <TopicPractice
      api={{ rpc, owner: "test" } as unknown as API}
      attempt="a"
    />,
  );
  await screen.findByText("문항별 학습 분석");
}
it.each([
  ["영어", ["유형별", "영역별", "지문 분야별"]],
  ["국어", ["영역별", "분야별", "갈래별", "유형별"]],
  ["수학", ["단원별", "개념별", "유형별"]],
  ["한국사", ["시대별", "주제별", "유형별"]],
  ["통합과학", ["단원별", "개념별", "유형별"]],
] as const)(
  "shows %s menus, preserving a strong result",
  async (subject, expected) => {
    await analysis(subject, 95, 1);
    expect(
      screen
        .getAllByRole("button")
        .slice(0, expected.length)
        .map((b) => b.textContent),
    ).toEqual(expected);
    expect(screen.getByText(/40문항 중 38문항 정답/)).toBeVisible();
    expect(screen.getByText("안정적인 학습 상태예요.")).toBeVisible();
    expect(screen.queryByText("보완할 영역")).toBeNull();
    if (subject === "영어") {
      expect(screen.getByText(/듣기 문항은 분석에만/)).toBeVisible();
      expect(screen.queryByText("틀린 문제 다시 풀기")).toBeNull();
      fireEvent.change(screen.getByLabelText("세부 분석"), {
        target: { value: "교차" },
      });
      expect(screen.getByText(/교육 지문 · 목적 파악 · 정답률/)).toBeVisible();
    }
  },
);
it.each([
  [60, 2, 20, "보완할 영역"],
  [65, 1, 20, "현재 뚜렷한 취약점이 없어요."],
  [70, 2, 20, "현재 뚜렷한 취약점이 없어요."],
  [60, 2, 5, "기록이 더 쌓이면 강점과 보완할 영역을 알려 드려요."],
] as const)(
  "compares repeated errors with sample size %s/%s/%s",
  async (a, w, n, message) => {
    await analysis("영어", a, w, n);
    expect(screen.getByText(message)).toBeVisible();
  },
);

it("limits the strength claim when one type has a small sample", async () => {
  await analysis("영어", 95, 1, 20, true);
  expect(screen.getByText(/기록이 적은 항목은 판단을 보류/)).toBeVisible();
  expect(screen.queryByText("보완할 영역")).toBeNull();
});
