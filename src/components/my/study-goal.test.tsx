// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GoalEditor, goalRequest } from "./study-goal";
const session = () => ({ data: { session: { user: { id: "qa" } } } });
it("checks active owner and uses the exact revision write contract", async () => {
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: { revision: 0 } })
    .mockResolvedValueOnce({
      data: {
        revision: 1,
        daily_minutes: 15,
        weekly_minutes: 60,
        recorded_at: "2026-12-23T09:00:00Z",
      },
    })
    .mockResolvedValueOnce({ error: { code: "40001" } });
  const client = {
    auth: { getSession: session },
    rpc,
  } as unknown as SupabaseClient;
  await expect(goalRequest(client, "another")).rejects.toThrow();
  await expect(goalRequest(client, "qa")).resolves.toMatchObject({
    revision: 0,
  });
  expect(rpc).toHaveBeenCalledWith("app96_study_goal", {});
  const params = { p_expected: 0, p_daily: 15, p_weekly: 60 };
  await expect(goalRequest(client, "qa", params)).resolves.toMatchObject({
    revision: 1,
  });
  expect(rpc).toHaveBeenCalledWith("app96_study_goal", params);
  await expect(goalRequest(client, "qa", params)).rejects.toThrow("CONFLICT");
  await expect(
    goalRequest(client, "qa", { ...params, p_daily: 1441 }),
  ).rejects.toThrow("INVALID_INPUT");
  expect(rpc).toHaveBeenCalledTimes(3);
});
it("does not write on edit or auto-retry a conflict", async () => {
  const save = vi.fn().mockRejectedValue(new Error("CONFLICT")),
    reload = vi.fn();
  render(
    <GoalEditor
      goal={{ revision: 0, daily_minutes: 0, weekly_minutes: 0 }}
      summary={{ today_ms: 120000, week_ms: 500000 }}
      save={save}
      reload={reload}
    />,
  );
  expect(screen.queryByRole("progressbar")).toBeNull();
  fireEvent.change(screen.getByLabelText("하루 목표(분)"), {
    target: { value: "40" },
  });
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("내 계정에 목표 저장"));
  expect(await screen.findByRole("alert")).toHaveTextContent("다른 기기");
  expect(save).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledWith(40, 0);
  expect(reload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("최신 목표 불러오기"));
  expect(reload).toHaveBeenCalledOnce();
});
