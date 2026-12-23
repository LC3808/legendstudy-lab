"use client";
import { SubjectInsight } from "./subject-insight";
import { useCallback, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DataStatus, useOwnerData } from "./owner-data";
import { readExecution, rule, sessionsForDay } from "@/lib/my/study-execution";
function duration(ms: number) {
  const m = Math.floor(ms / 60000);
  return m === 0
    ? "1분 미만"
    : m < 60
      ? m + "분"
      : Math.floor(m / 60) + "시간 " + (m % 60) + "분";
}
export function StudyExecutionPanel({ asOf }: { asOf: string }) {
  const get = useCallback(
    (client: SupabaseClient, owner: string) =>
      readExecution(client, owner, Date.parse(asOf)),
    [asOf],
  );
  const { data: d, error, reload } = useOwnerData(get);
  const [index, select] = useState(27);
  if (!d) return <DataStatus error={error} reload={reload} />;
  const dates = d.days.map((_, i) => d.start + i * 86400000);
  const date = (ms: number) =>
    new Date(ms + 32400000).toISOString().slice(0, 10);
  const sessions = sessionsForDay(d.records, dates[index]);
  return (
    <section>
      <h3>최근 28일 · 공부 기록 {d.activeDays}일</h3>
      {d.streak !== null && (
        <p>
          연속 {d.streak}일{d.streak === 30 ? " 이상" : ""} ·{" "}
          {d.days[27] ? "오늘" : "어제"}까지
        </p>
      )}
      {d.percent !== null && (
        <p>
          계획 대비 실행 {d.percent}% · {d.planned.length}회
        </p>
      )}
      <details>
        <summary>공부시간과 계획 근거</summary>
        {Object.entries(d.subjects).map(([key, value]) => (
          <p key={key}>
            {key} · {duration(value)}
          </p>
        ))}
        {d.planMs === null ? (
          <p>계획 시간이 저장된 기록이 없어요.</p>
        ) : (
          <>
            <p>
              계획 {duration(d.planMs)} · 실행 {duration(d.executedMs!)}
            </p>
            <p>
              완료일 기준으로 계획이 있는 회차만 비교해요. 실행 시간은 회차
              전체에서 휴식과 겹침을 제외해요.
            </p>
            {d.planned.map((r) => (
              <p key={r.id}>
                {r.title} · 계획 {duration(r.plan!)} · 활동 {duration(r.active)}
              </p>
            ))}
          </>
        )}
        <p>
          최근 28일 · 한국 시간 · 합산 대상 완료 기록 {d.records.length}건 ·{" "}
          {rule}
        </p>
        <p>
          연속일은 최대 30일까지 확인해요. 기록 없는 날에는 학습 여부를 알 수
          없어요.
        </p>
      </details>
      <label>
        완료된 공부 기록 보기{" "}
        <select
          value={index}
          onChange={(e) => select(Number(e.target.value))}
          style={{ minHeight: 48 }}
        >
          {dates.map((day, i) => (
            <option key={day} value={i}>
              {date(day)} · {d.days[i] ? duration(d.days[i]) : "기록 없음"}
            </option>
          ))}
        </select>
      </label>
      <div aria-live="polite">
        {sessions.map((s, i) => (
          <p key={i}>
            {s.title} · {duration(s.ms)}
          </p>
        ))}
        {sessions.length > 1 && (
          <p>겹치는 시간은 하루 합계에 한 번만 포함해요.</p>
        )}
      </div>
      <SubjectInsight
        time={d.recentSubjects}
        dates={date(dates[21]) + " ~ " + date(dates[27])}
      />
    </section>
  );
}
