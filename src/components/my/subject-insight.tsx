"use client";
import { observe } from "@/lib/my/analysis-evidence";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { service, wrongEnabled, type RecordRow, type API } from "../labs/core";
import { ExamPatterns } from "../labs/repeated";
import { DataStatus, useOwnerData } from "./owner-data";
type Grade = {
  group: string;
  scheme: string;
  average: number | null;
  eligible_count: number;
  missing_count: number;
};
type Exam = RecordRow & {
  exam_date?: string;
  subject_id?: string;
  attempt_number?: number;
  academic_year?: number;
  grade_basis?: { method?: string; grade_count?: number };
  cutoff_revision?: number;
};
export function gradeChanges(rows: Exam[], now: number) {
  const groups = new Map<string, Exam[]>();
  for (const r of rows) {
    const method = r.grade_basis?.method;
    if (
      !r.attempt_id ||
      !(Date.parse(r.submitted_at) <= now) ||
      !r.exam_date ||
      !(Date.parse(r.exam_date) <= now) ||
      r.grade_kind !== "confirmed" ||
      !r.grade_best ||
      r.grade_best !== r.grade_worst ||
      r.attempt_number !== 1 ||
      !r.subject_id ||
      !r.grade_level ||
      !r.academic_year ||
      (r.grade_basis?.grade_count ?? 9) !== 9 ||
      !["official_absolute", "official_raw"].includes(method ?? "")
    )
      continue;
    const key = JSON.stringify([
      r.subject_id,
      r.academic_year,
      r.grade_level,
      method,
      r.paper_variant,
    ]);
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  return [...groups.values()].flatMap((list) => {
    const exams = new Map<string, Exam>(),
      conflicts = new Set<string>();
    for (const r of list.sort((a, b) =>
      b.exam_date!.localeCompare(a.exam_date!),
    )) {
      const old = exams.get(r.exam_id);
      if (old && old.grade_best !== r.grade_best) conflicts.add(r.exam_id);
      if (!old) exams.set(r.exam_id, r);
    }
    const [b, a] = [...exams.values()].filter((r) => !conflicts.has(r.exam_id));
    if (!a || !b || a.exam_date === b.exam_date) return [];
    return [
      {
        from: a.grade_best,
        to: b.grade_best,
        evidence: observe(
          "M1",
          b.grade_best! - a.grade_best!,
          a.exam_date + " → " + b.exam_date,
          [a, b].map((r) => [
            r.attempt_id!,
            r.cutoff_revision?.toString() ?? null,
          ]),
          { comparison: true },
        ),
      },
    ];
  });
}
type Note = {
  key_id: string;
  number: number;
  subject: string;
  hidden: boolean;
  score_deleted: boolean;
  review_state: string;
  review_revision: number;
};
type Personal = {
  grades: Grade[];
  exams: Exam[];
  notes: Note[] | null;
  partial: boolean;
};
async function page<T>(
  get: (last: T | undefined) => Promise<T[]>,
  size: number,
) {
  const rows: T[] = [];
  for (let i = 0; i < 5; i++) {
    const part = await get(rows.at(-1));
    rows.push(...part);
    if (part.length < size) return { rows, partial: false };
  }
  return { rows, partial: true };
}
async function load(client: SupabaseClient, owner: string): Promise<Personal> {
  const api = service(client, owner);
  const [grades, exams, notes] = await Promise.allSettled([
    api.rpc<Grade[]>("internal_grade_metrics"),
    page<Exam>(
      (last) =>
        api.rpc("list_own_mock_results", {
          p_limit: 21,
          p_before_at: last?.submitted_at ?? null,
          p_before_id: last?.attempt_id ?? null,
          p_year: null,
          p_grade_level: null,
          p_subject_id: null,
          p_attempt_id: null,
        }),
      21,
    ),
    wrongEnabled
      ? page<Note>(
          (last) =>
            api.rpc("list_own_wrong_notes", {
              p_kind: "all",
              p_after_key: last?.key_id ?? null,
              p_after_number: last?.number ?? 0,
              p_limit: 50,
              p_exam: null,
              p_subject: null,
              p_attempt: null,
              p_visibility: "active",
            }),
          50,
        )
      : null,
  ]);
  await api.check();
  return {
    grades: grades.status === "fulfilled" ? grades.value : [],
    exams: exams.status === "fulfilled" ? exams.value.rows : [],
    notes:
      notes.status === "fulfilled" && notes.value ? notes.value.rows : null,
    partial:
      grades.status === "rejected" ||
      exams.status === "rejected" ||
      exams.value.partial ||
      notes.status === "rejected" ||
      !!notes.value?.partial,
  };
}

export function subjectRows(d: Personal, time: Record<string, number>) {
  const grades = d.grades.filter(
    (r) =>
      r.group?.startsWith("subject:") &&
      ["rank5", "rank9"].includes(r.scheme) &&
      typeof r.average === "number" &&
      Number.isFinite(r.average) &&
      r.missing_count === 0 &&
      r.eligible_count > 0,
  );
  const notes = d.notes?.filter((r) => !r.hidden && !r.score_deleted);
  const names = [
    ...new Set([
      ...grades.map((g) => g.group.slice(8)),
      ...Object.keys(time),
      ...d.exams.map((e) => e.subject_label),
      ...(notes ?? []).map((n) => n.subject),
    ]),
  ].filter((name) => name && name !== "미분류" && name !== "과목 겹침");
  return names.map((name) => ({
    name,
    ms: Object.hasOwn(time, name) ? time[name] : null,
    grades: grades.filter((g) => g.group === "subject:" + name),
    exams: d.exams
      .filter((e) => e.subject_label === name && e.exam_date && e.attempt_id)
      .sort((a, b) => b.exam_date!.localeCompare(a.exam_date!)),
    notes: notes?.filter((n) => n.subject === name),
  }));
}
export function SubjectInsight({
  time,
  dates,
}: {
  time: Record<string, number>;
  dates: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>과목별로 살펴보기</summary>
      {open && <OwnedSubjects time={time} dates={dates} />}
    </details>
  );
}
function OwnedSubjects({
  time,
  dates,
}: {
  time: Record<string, number>;
  dates: string;
}) {
  const { client, owner, data, error, reload } = useOwnerData(load);
  if (!data || !owner || !client)
    return <DataStatus error={error} reload={reload} />;
  return (
    <SubjectView
      key={owner}
      api={service(client, owner)}
      data={data}
      time={time}
      dates={dates}
      reload={reload}
    />
  );
}

export function SubjectView({
  api,
  data,
  time,
  dates,
  reload,
}: {
  api: API;
  data: Personal;
  time: Record<string, number>;
  dates: string;
  reload: () => void;
}) {
  const [choice, pick] = useState("");
  const [now] = useState(() => Date.now());
  const rows = subjectRows(data, time);
  const entry = rows.find((x) => x.name === choice) ?? rows[0];
  const study = entry
    ? observe(
        "X1",
        entry.ms,
        dates,
        [["study_subject_totals/" + entry.name, null]],
        { partial: data.partial },
      )
    : null;
  const minutes = study?.value == null ? null : Math.floor(study.value / 60000);
  const reviewed =
    entry?.notes &&
    observe(
      "X2",
      entry.notes.filter((n) => n.review_state === "reviewed").length,
      "오답 기록",
      entry.notes.map((n) => [
        n.key_id + "/" + n.number,
        String(n.review_revision),
      ]),
      { partial: data.partial },
    );
  return (
    <>
      {data.partial && (
        <p role="status">
          일부 기록만 확인했어요.{" "}
          <button type="button" onClick={reload}>
            다시 확인
          </button>
        </p>
      )}
      {!entry ? (
        <p>과목명이 있는 기록을 등록해 주세요.</p>
      ) : (
        <>
          <h3>나의 학습 분석</h3>
          <label>
            과목{" "}
            <select
              style={{ minHeight: 48 }}
              value={entry.name}
              onChange={(e) => pick(e.target.value)}
            >
              {rows.map((x) => (
                <option key={x.name}>{x.name}</option>
              ))}
            </select>
          </label>
          <div aria-live="polite">
            <p>
              {dates} ·{" "}
              {minutes === null
                ? "공부 기록 없음"
                : minutes
                  ? minutes + "분"
                  : "1분 미만"}
            </p>
            {entry.grades.map((r) => (
              <p key={r.scheme}>
                누적 내신 · {r.scheme === "rank5" ? 5 : 9}등급제 ·{" "}
                {r.average!.toFixed(2)}등급
              </p>
            ))}
            {entry.exams.slice(0, 2).map((e) => (
              <p key={e.attempt_id}>
                <a
                  href={
                    "/exam-analysis/results/?attempt=" +
                    encodeURIComponent(e.attempt_id!)
                  }
                >
                  {e.exam_date} · {e.exam_title} ·{" "}
                  {e.raw_score == null
                    ? "원점수 미확인"
                    : e.raw_score + "/" + e.max_score + "점"}
                </a>
              </p>
            ))}
            {entry.exams[0]?.exam_id && (
              <a
                className="button button--outline"
                href={
                  "/exam-analysis/scoring/?exam=" +
                  encodeURIComponent(entry.exams[0].exam_id)
                }
              >
                최근 시험 다시 풀기 · 과목 선택
              </a>
            )}
            {gradeChanges(entry.exams, now)
              .slice(0, 2)
              .map((c) => (
                <p key={c.evidence.sources.join("/")}>
                  {c.evidence.period} · 공식 첫 채점 {c.from} → {c.to}등급
                </p>
              ))}
            {entry.notes && (
              <p>
                오답 기록 {entry.notes.length}문항 · 아직 복습하지 않은 문제{" "}
                {entry.notes.length - (reviewed?.value ?? 0)}문항
              </p>
            )}
          </div>
          {entry.notes && entry.notes.length > 0 && (
            <details>
              <summary>오답과 복습 기록</summary>
              {entry.notes.map((n) => (
                <p key={n.key_id + ":" + n.number}>
                  <a
                    href={
                      "/exam-analysis/wrong-notes/detail/?key=" +
                      encodeURIComponent(n.key_id) +
                      "&number=" +
                      n.number
                    }
                  >
                    {n.subject} {n.number}번 ·{" "}
                    {n.review_state === "reviewed" ? "복습 완료" : "복습 필요"}
                  </a>
                </p>
              ))}
            </details>
          )}
          <ExamPatterns key={entry.name} api={api} rows={entry.exams} />
          <p>
            같은 과목명의 기록만 모았어요. 공부시간은 최근 7일, 자동채점은
            확인한 기록 중 최근 두 건이에요. 복습 완료와 다시 풀어서 맞힌 문제는
            구분해요.
          </p>
        </>
      )}
      <details>
        <summary>관련 LAB과 오답노트</summary>
        <p>
          <a href="/score-analysis/metrics/">내신 분석</a> ·{" "}
          <a href="/exam-analysis/records/">수능 기록</a> ·{" "}
          <a href="/account/essay/">논술 성장과 보완 사항</a> ·{" "}
          <a href="/admissions/">목표 대학 준비와 일정</a>
          {wrongEnabled && (
            <>
              {" "}
              · <a href="/exam-analysis/wrong-notes/">오답노트</a>
            </>
          )}
        </p>
      </details>
    </>
  );
}
