import mobile from "./grade_mobile_v1.json";
import fixture from "./grade_trend_v1.json";
import { GradeExplorer } from "./personal";
// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { API } from "./core";
import { GradeTarget, exchange } from "./grade-target";
import { scoredCourses, subjectTrend } from "./personal";
const scope = { p_year: 2025, p_scale: 5, p_semester: 1, p_subject: "수학" };
it("saves, updates and deletes only the scoped target", async () => {
  let rev = 0;
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    expect(name).toBe("app96_grade_goal");
    expect(args.p_owner).toBe("owner");
    expect(args.p_subject).toBe("수학");
    expect(args).not.toHaveProperty("actual");
    if (args.p_expected === undefined) return { revision: 0 };
    expect(args.p_expected).toBe(rev);
    return {
      revision: ++rev,
      academic_year: 2025,
      semester: 1,
      scale: 5,
      subject_group: "수학",
      deleted: args.p_delete,
      target_hundredths: args.p_target,
      recorded_at: "2026-12-23T12:00:00Z",
    };
  });
  const api = { owner: "owner", rpc } as unknown as API;
  render(<GradeTarget api={api} scope={scope} actual={2.8} forecast={2.4} />);
  await screen.findByText("저장된 목표 없음");
  const input = screen.getByLabelText("목표 평균등급");
  fireEvent.change(input, { target: { value: "5.01" } });
  expect(screen.getByText("목표 저장")).toBeDisabled();
  fireEvent.change(input, { target: { value: "2.4" } });
  expect(
    screen.getByText("실제 2.80 · 0.40등급 개선 필요"),
  ).toBeInTheDocument();
  expect(screen.getByText("예상 2.40 · 목표와 같아요")).toBeInTheDocument();
  fireEvent.click(screen.getByText("목표 저장"));
  await screen.findByText("저장된 목표 2.40등급");
  fireEvent.change(input, { target: { value: "2.30" } });
  fireEvent.click(screen.getByText("목표 수정"));
  await screen.findByText("저장된 목표 2.30등급");
  fireEvent.click(screen.getByText("목표 삭제"));
  await screen.findByText("저장된 목표 없음");
  expect(rev).toBe(3);
});
it("does not accept an unrelated semester or stale revision", async () => {
  const api = {
    owner: "owner",
    rpc: async () => ({
      revision: 1,
      academic_year: 2025,
      semester: 2,
      scale: 5,
      subject_group: "수학",
      target_hundredths: 240,
      deleted: false,
      recorded_at: "2026-12-23T12:00:00Z",
    }),
  } as unknown as API;
  await expect(exchange(api, scope)).rejects.toThrow();
  await expect(
    exchange(api, { ...scope, p_semester: 2 }, { target: 240, expected: 1 }),
  ).rejects.toThrow();
});
it("retains elapsed semesters and suppresses incomplete subject histories", () => {
  const courses = [4, 3, 2].map((rank_grade, i) => ({
    id: String(i),
    revision: 1,
    values: {
      subject_group: "수학",
      subject_name: "수학",
      rank_grade,
      credits: 4,
      scheme: "rank5",
    },
    context: {
      grade: 1,
      semester: 1,
      academic_year: 2024 + i,
      curriculum: "2022",
      entry_year: 2024,
    },
  }));
  const selection = scoredCourses(courses.slice(-1));
  expect(subjectTrend(courses, selection, "수학")).toEqual({
    means: [4, 3, 2],
    periods: [4049, 4051, 4053],
    speed: 0.5,
    span: 4,
  });
  courses[1].values.credits = 0;
  expect(subjectTrend(courses, selection, "수학")).toBeNull();
});

it("matches the shared G4 G5 G6 skipped-semester fixture", () => {
  const { container } = render(<GradeExplorer courses={fixture.courses} />);
  expect(container.querySelectorAll("line[stroke-width]")).toHaveLength(1);
  expect(container.querySelectorAll(".grade-plot button")).toHaveLength(4);
  expect(screen.getByText("기록 없음")).toBeInTheDocument();
  expect(screen.queryByText("다시 불러오기")).not.toBeInTheDocument();
  for (const expected of [fixture.g4, fixture.g5, fixture.g6])
    expect(screen.getByText(expected)).toBeInTheDocument();
});

it("compares 12 subjects without saving drafts or changing earlier semesters", () => {
  render(<GradeExplorer courses={mobile.courses} />);
  expect(screen.getAllByRole("combobox", { name: /예상 등급/ })).toHaveLength(
    12,
  );
  expect(screen.getByText("예상 평균 2.58등급")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("목표 평균등급"), {
    target: { value: "2,25" },
  });
  fireEvent.blur(screen.getByLabelText("목표 평균등급"));
  expect(screen.getByLabelText("목표 평균등급")).toHaveValue("2.25");
  expect(screen.getByText("목표 평균 2.25등급")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("수학 예상 등급"), {
    target: { value: "1" },
  });
  expect(screen.getByText("예상 평균 2.45등급")).toBeInTheDocument();
  expect(screen.getByText("실제 평균 2.58등급")).toBeInTheDocument();
  fireEvent.click(screen.getByText("선택 범위 모두 실제보다 한 등급 올리기"));
  expect(screen.getByLabelText("과학 예상 등급")).toHaveValue("3");
  expect(screen.getByLabelText("수학 예상 등급")).toHaveValue("1");
  fireEvent.click(screen.getByText("시뮬레이션 초기화"));
  expect(screen.getByText("예상 평균 2.58등급")).toBeInTheDocument();
  expect(screen.queryByText("목표 저장")).not.toBeInTheDocument();
});
it("offers recovery only after a failed write and never sends a forecast", async () => {
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ revision: 0 })
    .mockRejectedValueOnce(new Error("conflict"))
    .mockResolvedValueOnce({ revision: 0 });
  const api = { owner: "owner", rpc } as unknown as API;
  render(<GradeTarget api={api} scope={scope} actual={2.8} forecast={2.4} />);
  await screen.findByText("저장된 목표 없음");
  expect(screen.queryByText("다시 불러오기")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("목표 평균등급"), {
    target: { value: "2,25" },
  });
  fireEvent.click(screen.getByText("목표 저장"));
  const retry = await screen.findByText("다시 불러오기");
  expect(screen.getByText("목표 저장")).toBeDisabled();
  expect(rpc.mock.calls[1][1]).not.toHaveProperty("forecast");
  fireEvent.click(retry);
  await screen.findByText("저장된 목표 없음");
  expect(screen.queryByText("다시 불러오기")).not.toBeInTheDocument();
});
