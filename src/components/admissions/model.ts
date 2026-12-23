import type { SupabaseClient } from "@supabase/supabase-js";
import type { MyProfile } from "@/lib/my/data";
export type Page =
  "home" | "search" | "my" | "calendar" | "unit" | "university";
export type School = { university_id: string; name: string };
export type Row = School & {
  year: number;
  region?: string;
  campus_id?: string | null;
  campus?: string;
  campus_state?: string;
  unit_id?: string | null;
  unit?: string;
  manual_unit?: string | null;
};
export type Goal = Row & {
  id: string;
  revision: number;
  tracks: string[];
  track_phases?: string[];
  track_ids: string[];
  next_date?: string;
};
export type Uni = School & {
  website: string;
  admission_url: string;
  campuses: { campus_id: string; campus: string; region: string }[];
  sources: { url: string; title: string }[];
};
export type Track = {
  verification_status?: string;
  revision?: number;
  id: string;
  name: string;
  phase: string;
  category: string;
  quota: string | null;
  special: boolean;
  details: Record<string, string>;
  url: string;
  page: number;
  kind: string;
  published_on: string;
  checked_on: string;
};
export type Unit = Row & { tracks: Track[] };
export type Event = School & {
  id: string;
  title: string;
  campus: string;
  event_type: string;
  event_date: string;
  event_time: string;
  start_date: string;
  start_time: string;
  stage: number;
  source_url: string;
  admission_names: string[];
  division_names: string[];
};
export type Overview = {
  goals: Goal[];
  interests: (School & { id: string; intended_division: string })[];
  internal: (School & { id: string; catalog: { unit?: string } })[];
  applications: (School & { id: string; admission_year: number })[];
  changes: (School & { title: string; url: string; checked_on: string })[];
};
export async function rpc<T>(
  client: SupabaseClient,
  name: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc("admissions_" + name, args);
  if (error || data == null) throw new Error(error?.message || "NOT_FOUND");
  return data as T;
}
export function schoolYear(profile?: MyProfile, now = new Date()) {
  const kst = new Date(+now + 32400000);
  const school = kst.getUTCFullYear() - (kst.getUTCMonth() < 2 ? 1 : 0);
  return (
    school +
    (profile?.academic_status === "student" && profile.grade_level
      ? 4 - profile.grade_level
      : 1)
  );
}
export function goalError(goals: Goal[], current?: string) {
  const others = goals.filter((g) => g.id !== current);
  return (
    school: string,
    year: number,
    campus: string,
    unit: string,
    manual: string,
    tracks: string[],
  ) => {
    if (tracks.length > 5) return "관심 전형은 5개까지 선택할 수 있어요.";
    if (
      (unit || manual.trim()) &&
      others.filter((g) => g.unit_id || g.manual_unit).length >= 40
    ) return "모집단위는 40개까지 등록할 수 있어요.";
    if (new Set([...others.map((g) => g.university_id), school]).size > 20)
      return "목표 대학은 20개까지 등록할 수 있어요.";
    const clean = (s?: string | null) =>
      s?.trim().replace(/\s+/g, " ").toLowerCase() || "";
    if (
      others.some(
        (g) =>
          g.university_id === school &&
          g.year === year &&
          (g.campus_id || "") === campus &&
          (g.unit_id || "") === unit &&
          clean(g.manual_unit) === clean(manual),
      )
    )
      return "이미 등록한 목표입니다. 나의 입시에서 편집해 주세요.";
  };
}
