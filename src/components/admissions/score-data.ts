import type { Course } from "../labs/school";
import type { RecordRow } from "../labs/core";
import { logAnalytics } from "@/lib/analytics/client";

export const scoreEnabled =
  process.env.NEXT_PUBLIC_APP96_QA === "true" &&
  process.env.NEXT_PUBLIC_APP96_ADMISSIONS === "true";

export function admissionAction(action:
  | "search" | "goal_save" | "score" | "compare" | "minimum"
  | "simulate" | "effect" | "grade_lab" | "exam_lab" | "practice" | "refresh" | "home"
) {
  if (scoreEnabled) logAnalytics("admission_" + action);
}

export type Field = {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  options?: string[];
};
export type Rule = {
  has_benchmarks?:boolean;
  id: string;
  revision?: string;
  mode?: string;
  university_id: string;
  university: string;
  campus: string;
  year: number;
  phase: string;
  track: string;
  scope: string;
  all_subjects?:boolean; achievement_only?:boolean; formula?:string; scale?:number;
  basis_kind?: "manual" | "csat";
  stage: "draft" | "faq" | "statistics" | "guide" | "plan" | "portal";
  inactive?: boolean; minimum_source?:{url:string};
  note: string;
  source: { url: string; title: string; pages: number[]; section?: string };
  fields: Field[];
  school: boolean;
};
export type SchoolScore = {
  enrollment?:number; entry_year?:number; raw?:number; mean?:number;
  category?:string;
  band?:number;
  distribution?:Record<string,number>;
  subject: string;
  name: string;
  kind: "rank" | "career";
  scale: number;
  year: number;
  term: number;
  credits: number;
  grade?: number;
  achievement?: string;
};
export type Values = {
  [key: string]: number | string | SchoolScore[] | undefined;
  courses?: SchoolScore[];
  exam_kind?: "manual" | "mock" | "csat";
};
export type Request = {
  university_id: string;
  rule_id: string;
  values: Values;
  scenario?: Values;
  target?: Values;
};
type Status = "met" | "unmet" | "unknown" | "none";
export type Result = {
  state: "full" | "partial" | "missing";
  score: number | null;
  maximum: number | null;
  parts: Part[];
  missing: string[];
  minimum: { status: Status; message: string; combinations: string[] };
  eligibility: { status: Status | "university"; message: string };
  delta: number | null;
};
export type Sitting = {id:string;origin:string;token:string};
export type Reuse={sitting?:Sitting;marks?:Record<string,number>};
export type Response = {
  sitting?: Sitting;
  rule: Rule;
  actual: Result;
  scenario?: Result | null;
  target?: Result | null;
  effects: { label: string; delta: number }[];
  benchmarks?:{maximum?:number|null;label:string;basis:string;page:string|null;source:string;mine:number;value:number;unit:string;delta:number;lower:boolean}[];
  comparison: { available: boolean; reason: string; value?: number; label?: string; delta?: number };
};
export type Draft = Record<string, string>;

export function numeric(field: Field, raw: string): number | null {
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < field.min || n > field.max) return null;
  if (field.options && field.options[n] === undefined) return null;
  const steps = (n - field.min) / (field.step || 1);
  return Math.abs(steps - Math.round(steps)) < 1e-7 ? n : null;
}

// Include only explicit fields the server requests. Reject invalid drafts
// rather than showing a stale result or changing an empty field into zero.
export function valuesFor(fields: Field[], draft: Draft, courses?: SchoolScore[]): Values | null {
  const values: Values = {};
  for (const field of fields) {
    const raw = draft[field.key];
    if (!raw) continue;
    const n = numeric(field, raw);
    if (n === null) return null;
    values[field.key] = n;
  }
  if (courses?.length) values.courses = courses;
  return values;
}

export function schoolRows(rows: Course[], year: number, all=false, scaleForRule=year===2028?5:9,achievementOnly=false,distributionRule=false,historical=false,relative=false,enrollment=false,rankFirst=false,includeBand=false) {
  const courses: SchoolScore[] = [];
  const check: string[] = [];
  const outside: string[] = [];
  const replaced = new Set(rows.map(c=>c.values.replaces_course_key).filter(Boolean));
  for (const { id, context, values: v } of rows) {
    if (v.scheme==="pass" || replaced.has(id) || ["not_taken","not_completed"].includes(String(v.completion_status))) continue;
    const subject = v.subject_group.trim();
    const name = v.subject_name;
    const scale = v.scheme === "rank5" ? 5 : v.scheme === "rank9" ? 9 :
      context.curriculum === "2022" ? 5 : context.curriculum === "2015" ? 9 : 0;
    const useBand=distributionRule && scaleForRule===5;
    if ((scaleForRule===5 && !useBand && (v.category==="convergence" || /과학탐구실험|융합선택/.test(name.replaceAll(" ", "")))) ||
        !all && !["국어", "수학", "영어", "사회", "한국사", "과학", "도덕"].includes(subject)) {
      outside.push(name);
      continue;
    }
    const credits = v.credits ?? v.units;
    const base = {
      ...(enrollment && (!historical || v.category!=="career") && typeof v.enrollment_count==="number"?{enrollment:v.enrollment_count}:{}),
      ...(historical?{entry_year:context.entry_year}:{}),
      ...(includeBand && ["achievement_ac","achievement_ae","standard"].includes(String(v.course_profile)) ?
        {band:v.course_profile==="achievement_ac"?3:5}:{}),
      ...(relative && typeof v.raw_score==="number"?{raw:v.raw_score}:{}),
      ...(relative && typeof v.mean==="number"?{mean:v.mean}:{}),
      ...(v.achievement_distribution && typeof v.achievement_distribution==="object" ?
        {distribution:v.achievement_distribution as Record<string,number>} : {}),
      category:typeof v.category==="string"?v.category:undefined, subject: subject === "도덕" ? "사회" : subject, name,
      scale, year: context.grade, term: context.semester,
    };
    if (["retaken","substituted"].includes(String(v.completion_status)) || !credits || credits < 0 || scale !== scaleForRule || !context.grade || !context.semester) {
      check.push(name);
    } else if (rankFirst) {
      if (v.rank_grade != null) {
        if (Number.isInteger(v.rank_grade) && v.rank_grade >= 1 && v.rank_grade <= scale) {
          courses.push({ ...base, credits, kind:"rank", grade:v.rank_grade });
        } else {
          check.push(name);
        }
      } else if (/^[A-E]$/.test(v.achievement ?? "")) {
        courses.push({ ...base, credits, kind:"career", achievement:v.achievement });
      } else {
        check.push(name);
      }
    } else if (scaleForRule===5 && (v.scheme === "rank5" || v.scheme === "achievement")) {
      courses.push({ ...base, credits, kind: !achievementOnly && !(useBand && v.rank_grade==null) && v.scheme === "rank5" && String(v.category)!=="career" ? "rank" : "career",
        grade:v.rank_grade, achievement:v.achievement });
    } else if (distributionRule && v.rank_grade && (v.category==="career" || v.scheme==="achievement")) {
      courses.push({ ...base, credits, kind:"career", grade:v.rank_grade, achievement:v.achievement });
    } else if (historical && v.category==="career") {
      if (/^[ABC]$/.test(v.achievement??"")) {
        courses.push({ ...base, credits, kind:"career", achievement:v.achievement });
      } else {
        check.push(name);
      }
    } else if (achievementOnly) {
      if (/^[ABC]$/.test(v.achievement??"")) {
        courses.push({ ...base, credits, kind: "career", achievement: v.achievement });
      } else {
        check.push(name);
      }
    } else if (v.scheme === "rank9" && v.rank_grade) {
      courses.push({ ...base, credits, kind: "rank", grade: v.rank_grade });
    } else if (v.scheme === "achievement" && ["A", "B", "C"].includes(v.achievement ?? "")) {
      courses.push({ ...base, credits, kind: "career", achievement: v.achievement });
    } else {
      check.push(name);
    }
  }
  return { courses, check, outside };
}

const gradeKeys: Record<string, string[]> = {
  국어: ["g_ko"], 수학: ["g_math"], 영어: ["english", "g_en"], 한국사: ["history"],
};
const examVariants = new Set(["국어 · 화법과 작문", "국어 · 언어와 매체", "수학 · 미적분", "수학 · 기하", "수학 · 확률과 통계"]);
function area(label: string) {
  return examVariants.has(label) ? label.split(" · ")[0] : label;
}
// A record may only supply an explicitly reported grade. No raw score,
// estimated rank, average across tests or guessed inquiry mapping.
export function examFields(rows: RecordRow[], examId: string, fields: Field[]) {
  const draft: Draft = {};
  const used: string[] = [];
  const same = rows.filter((row) => row.exam_id === examId);
  for (const row of same) {
    const subject = area(row.subject_label);
    if (same.filter((x) => area(x.subject_label) === subject).length !== 1) continue;
    const best = row.system_grade ?? row.grade_best;
    const worst = row.system_grade_worst ?? row.grade_worst;
    const grade = row.student_grade ?? row.actual_grade ??
      (row.grade_kind === "confirmed" &&
       (worst == null || worst === best) ? best : undefined);
    if (!grade || grade < 1 || grade > 9 || !Number.isInteger(grade)) continue;
    if (subject === "한국사" && fields.some((f) => f.key === "attended" && f.label === "한국사에 응시했나요?")) {
      draft.attended = "1";
      used.push("한국사 응시");
    }
    for (const key of gradeKeys[subject] ?? []) {
      if (fields.some((f) => f.key === key)) {
        draft[key] = String(grade);
        used.push(row.subject_label + " " + grade + "등급 · " +
          (row.student_grade != null || !row.attempt_id ? "직접 입력" : "자동채점"));
      }
    }
  }
  return { draft, used };
}

export function switchExam(draft: Draft, grades: Draft) {
  const nonExam = Object.entries(draft).filter(([key]) =>
    !/^(g_.*|ko|math|ko_pct|math_pct|inq[12]|type[12]|english|history|attended|kind[12]|sitting|max_ko|max_math|stream|required|science|calculus|converted[12]|table_ok|math_kind|inq[12]_kind|subjects_ok|sat|(?:ko|math|inq[12])_max|mean|same_basis)$/.test(key));
  return {...Object.fromEntries(nonExam), ...grades};
}


export type Part={label:string;value:number;unit?:string;direction?:string};
export const lowerGrade=(p:Part)=>p.unit==="등급" && p.direction==="lower";
export function partValue({value,unit}:Part){
  if(value==null)return "";
  return (unit==="등급" && Number.isInteger(value)?value.toFixed(1):String(value))+(unit??"");
}
export function withinMaximum(value?:number|null,maximum?:number|null) {
  return maximum!=null && maximum>0 && value!=null && value>=0 && value<=maximum;
}


export function admissionSearchKey(rule:Rule) {
  return [rule.year,rule.university,rule.scope,rule.track,rule.phase,rule.campus,
    ...(rule.fields?.find(f=>f.key==="department")?.options??[])].join(" ").toLowerCase();
}
