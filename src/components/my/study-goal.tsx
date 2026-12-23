"use client";
import { observe } from "@/lib/my/analysis-evidence";
import { useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertOwner } from "@/lib/my/data";
import { type StudySummary, studyDuration } from "@/lib/my/foundation";
import { DataStatus, useOwnerData } from "./owner-data";

type Goal = {
  revision: number;
  daily_minutes: number;
  weekly_minutes: number;
  recorded_at?: string;
};
function valid(n: number, max: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= max;
}
export async function goalRequest(
  client: SupabaseClient,
  owner: string,
  write?: { p_expected: number; p_daily: number; p_weekly: number },
): Promise<Goal> {
  if (
    write &&
    (!valid(write.p_expected, Number.MAX_SAFE_INTEGER) ||
      !valid(write.p_daily, 1440) ||
      !valid(write.p_weekly, 10080))
  )
    throw Error("INVALID_INPUT");
  await assertOwner(client, owner);
  const { data, error } = await client.rpc("app96_study_goal", write ?? {});
  await assertOwner(client, owner);
  if (error)
    throw Error(error.code === "40001" ? "CONFLICT" : "REQUEST_FAILED");
  if (data?.revision === 0 && !write)
    return { revision: 0, daily_minutes: 0, weekly_minutes: 0 };
  if (
    !data?.revision ||
    !valid(data.revision, Number.MAX_SAFE_INTEGER) ||
    !valid(data.daily_minutes, 1440) ||
    !valid(data.weekly_minutes, 10080) ||
    typeof data.recorded_at !== "string" ||
    !Number.isFinite(Date.parse(data.recorded_at)) ||
    (write &&
      (data.revision !== write.p_expected + 1 ||
        data.daily_minutes !== write.p_daily ||
        data.weekly_minutes !== write.p_weekly))
  )
    throw Error("INVALID_RESPONSE");
  return data;
}
export function StudyGoal({ summary }: { summary: StudySummary }) {
  const { client, owner, data, reload, error } = useOwnerData(goalRequest);
  if (!owner || !client) return null;
  if (!data) return <DataStatus error={error} reload={reload} />;
  return (
    <GoalEditor
      key={owner + ":" + data.revision}
      goal={data}
      summary={summary}
      reload={reload}
      save={(p_daily, p_weekly) =>
        goalRequest(client, owner, {
          p_daily,
          p_weekly,
          p_expected: data.revision,
        })
      }
    />
  );
}
export function GoalEditor({
  goal,
  summary,
  save,
  reload,
}: {
  goal: Goal;
  summary: Pick<StudySummary, "today_ms" | "week_ms">;
  save: (d: number, w: number) => Promise<Goal>;
  reload: () => void;
}) {
  const [status, set] = useState<"ready" | "saving" | "conflict" | "unknown">(
    "ready",
  );
  const locked = useRef(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked.current) return;
    const values = new FormData(e.currentTarget);
    const daily = Number(values.get("daily")),
      weekly = Number(values.get("weekly"));
    if (!valid(daily, 1440) || !valid(weekly, 10080)) return;
    if (daily === goal.daily_minutes && weekly === goal.weekly_minutes) return;
    locked.current = true;
    set("saving");
    try {
      await save(daily, weekly);
      reload();
    } catch (e) {
      set(
        e instanceof Error && e.message === "CONFLICT" ? "conflict" : "unknown",
      );
    }
  }
  return (
    <section>
      <h3>내 계정 공부시간 목표</h3>
      {(
        [
          ["오늘", summary.today_ms, goal.daily_minutes],
          ["이번 주", summary.week_ms, goal.weekly_minutes],
        ] as const
      ).map(([label, actual, goalMinutes]) => (
        <div key={label}>
          <b>
            {label} ·{" "}
            {goalMinutes
              ? studyDuration(actual) +
                " / " +
                studyDuration(goalMinutes * 60000) +
                " · 목표 " +
                observe(
                  "S6",
                  Math.floor((actual * 100) / (goalMinutes * 60000)),
                  label,
                  [
                    ["study_summary", null],
                    [
                      label === "오늘" ? "daily_minutes" : "weekly_minutes",
                      String(goal.revision),
                    ],
                  ],
                ).value +
                "%"
              : "목표 미설정"}
          </b>
          {goalMinutes > 0 && (
            <progress
              aria-label={label + " 공부시간 목표 달성"}
              style={{
                display: "block",
                width: "100%",
                accentColor: "#2563eb",
              }}
              max={goalMinutes * 60000}
              value={Math.min(actual, goalMinutes * 60000)}
            />
          )}
        </div>
      ))}
      <form onSubmit={submit}>
        <fieldset disabled={status !== "ready"}>
          <legend>계정 목표 변경 · 0분은 미설정</legend>
          <label>
            하루 목표(분){" "}
            <input
              type="number"
              name="daily"
              min="0"
              max="1440"
              step="1"
              required
              defaultValue={goal.daily_minutes}
            />
          </label>
          <label>
            주간 목표(분){" "}
            <input
              type="number"
              name="weekly"
              min="0"
              max="10080"
              step="1"
              required
              defaultValue={goal.weekly_minutes}
            />
          </label>
          <button type="submit" className="button button--outline">
            {status === "saving" ? "저장 중" : "내 계정에 목표 저장"}
          </button>
        </fieldset>
      </form>
      {status === "conflict" && (
        <p role="alert">
          다른 기기에서 목표를 변경했어요. 최신 목표를 불러온 뒤 다시
          입력하세요.
        </p>
      )}
      {status === "unknown" && (
        <p role="alert">
          저장 결과를 확인할 수 없어요. 최신 목표를 다시 불러오세요.
        </p>
      )}
      <button
        type="button"
        disabled={status === "saving"}
        className="text-link"
        onClick={reload}
      >
        최신 목표 불러오기
      </button>
    </section>
  );
}
