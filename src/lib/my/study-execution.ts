import { observe } from "./analysis-evidence";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertOwner } from "./data";

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const midnight = (ms: number) => Math.floor((ms + KST) / DAY) * DAY - KST;
export const rule = "study_execution_v1";
export type Session = {
  id: string;
  user_id: string;
  mode: string;
  title: string | null;
  subject: string | null;
  started_at: string;
  ended_at: string;
  include_in_study_total: boolean;
  planned_duration_seconds: number | null;
  duration_seconds: number;
  active_segments: [number, number][];
};

function decode(r: Session) {
  const start = Date.parse(r.started_at),
    end = Date.parse(r.ended_at);
  const plan = r.planned_duration_seconds;
  if (
    !r.id ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end < start ||
    end - start > DAY ||
    r.active_segments.length > 256 ||
    typeof r.include_in_study_total !== "boolean" ||
    !["study", "mock_exam"].includes(r.mode) ||
    (r.mode === "study" && (plan !== null || !r.include_in_study_total)) ||
    (r.mode === "mock_exam" &&
      (!r.title ||
        !Number.isSafeInteger(plan) ||
        plan === null ||
        plan < 60 ||
        plan > 43200))
  )
    throw new Error("INVALID_SESSION");
  let previous = 0,
    active = 0;
  const intervals = r.active_segments.map(([a, b]) => {
    if (
      !Number.isSafeInteger(a) ||
      !Number.isSafeInteger(b) ||
      a < previous ||
      b <= a ||
      b > end - start
    )
      throw new Error("INVALID_SEGMENT");
    active += b - a;
    previous = b;
    return [start + a, start + b] as const;
  });
  if (
    active < 1000 ||
    Math.floor(active / 1000) !== r.duration_seconds ||
    (plan !== null && active > plan * 1000)
  )
    throw new Error("INVALID_DURATION");
  return {
    id: r.id,
    start,
    end,
    intervals,
    active,
    plan: plan === null ? null : plan * 1000,
    subject: r.subject ?? "미분류",
    title: r.title ?? r.subject ?? "공부 기록",
  };
}
type RecordView = ReturnType<typeof decode>;

// Sweep event times once. Concurrent subjects keep their own ambiguity bucket.
function allocate(records: RecordView[], start: number, end: number) {
  const events: { time: number; key: string; delta: number }[] = [];
  for (const r of records)
    for (const [a, b] of r.intervals) {
      if (a >= end || b <= start) continue;
      events.push(
        { time: Math.max(a, start), key: r.subject, delta: 1 },
        { time: Math.min(b, end), key: r.subject, delta: -1 },
      );
    }
  const subjects = new Map<string, number>(),
    active = new Map<string, number>();
  let prev = start,
    total = 0;
  for (const { time, key, delta } of events.sort((a, b) => a.time - b.time)) {
    if (time > prev && active.size > 0) {
      const label =
        active.size === 1 ? active.keys().next().value! : "과목 겹침";
      subjects.set(label, (subjects.get(label) ?? 0) + time - prev);
      total += time - prev;
    }
    const count = (active.get(key) ?? 0) + delta;
    if (count === 0) active.delete(key);
    else active.set(key, count);
    prev = time;
  }
  return { total, subjects: Object.fromEntries(subjects) };
}

export function studyExecution(input: Session[], asOf: number) {
  const today = midnight(asOf),
    start = today - 27 * DAY;
  const history = [...new Map(input.map((r) => [r.id, r])).values()]
    .filter((r) => r.include_in_study_total)
    .map(decode)
    .filter((r) => r.end <= asOf && r.end > today - 30 * DAY);
  const totals = Array.from(
    { length: 31 },
    (_, i) =>
      allocate(history, today + (i - 30) * DAY, today + (i - 29) * DAY).total,
  );
  let streak = 0;
  for (
    let i = totals[30] ? 30 : 29;
    i >= 0 && streak < 30 && totals[i] > 0;
    i--
  )
    streak++;
  const records = history.filter((r) => r.end > start);
  const planned = records.filter((r) => r.plan !== null);
  const planMs = planned.length
    ? planned.reduce((sum, r) => sum + r.plan!, 0)
    : null;
  const executedMs = planned.length
    ? allocate(planned, start - DAY, asOf).total
    : null;
  const days = totals.slice(3);
  const period = start + "~" + asOf + " KST";
  const ids = (rs: RecordView[]) => rs.map((r) => [r.id, null] as const);
  const subjects = allocate(records, start, asOf).subjects;
  const percent =
    planMs === null ? null : Math.round((executedMs! * 100) / planMs);
  const evidence = [
    observe(
      "S1",
      days.reduce((a, b) => a + b, 0),
      period,
      ids(records),
    ),
    observe("S2", days.filter((d) => d > 0).length, period, ids(records)),
    observe("S3", streak || null, asOf + " KST · 30일 상한", ids(history)),
    ...Object.entries(subjects).map(([k, v]) =>
      observe("S4", v, period + " · " + k, ids(records)),
    ),
    observe("S5", percent, period, ids(planned)),
  ];
  return {
    days,
    start,
    activeDays: days.filter((d) => d > 0).length,
    streak: streak || null,
    subjects,
    evidence,
    recentSubjects: allocate(records, today - 6 * DAY, asOf).subjects,
    records,
    planned,
    planMs,
    executedMs,
    percent,
  };
}
export function sessionsForDay(records: RecordView[], begin: number) {
  return records
    .map((r) => ({
      title: r.title,
      ms: allocate([r], begin, begin + DAY).total,
    }))
    .filter((r) => r.ms > 0);
}

export async function readExecution(
  client: SupabaseClient,
  owner: string,
  asOf: number,
) {
  const rows: Session[] = [];
  let total: number | null = null;
  do {
    await assertOwner(client, owner);
    const { data, count, error } = await client
      .from("study_sessions")
      .select(
        "id,user_id,mode,title,subject,started_at,ended_at,planned_duration_seconds,include_in_study_total,active_segments,duration_seconds",
        { count: "exact" },
      )
      .eq("user_id", owner)
      .eq("include_in_study_total", true)
      .gt("ended_at", new Date(midnight(asOf) - 30 * DAY).toISOString())
      .lte("ended_at", new Date(asOf).toISOString())
      .order("started_at", { ascending: false })
      .order("id", { ascending: false })
      .range(rows.length, rows.length + 99);
    await assertOwner(client, owner);
    if (
      error ||
      !data ||
      count === null ||
      count > 2000 ||
      (total !== null && count !== total) ||
      (data.length === 0 && count > rows.length) ||
      data.some((r) => r.user_id !== owner)
    )
      throw new Error("INCOMPLETE_STUDY");
    total = count;
    rows.push(...(data as Session[]));
  } while (rows.length < total);
  if (new Set(rows.map((r) => r.id)).size !== total || rows.length !== total)
    throw new Error("STUDY_CHANGED");
  return studyExecution(rows, asOf);
}
