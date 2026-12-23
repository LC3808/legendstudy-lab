"use client";
import { useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { grade, service, type RecordRow } from "../labs/core";
import { DataStatus, useOwnerData } from "./owner-data";

type GradeMetric = {
  scheme: string;
  group: string;
  average: number | null;
  eligible_count: number;
};
async function loadGrades(client: SupabaseClient, owner: string) {
  const rows = await service(client, owner).rpc<GradeMetric[]>(
    "internal_grade_metrics",
  );
  return rows.filter(
    (r) => r.group === "overall" && ["rank5", "rank9"].includes(r.scheme),
  );
}
async function loadExam(client: SupabaseClient, owner: string) {
  return service(client, owner).rpc<RecordRow[]>("list_own_mock_results", {
    p_limit: 1,
    p_before_at: null,
    p_before_id: null,
    p_year: null,
    p_grade_level: null,
    p_subject_id: null,
    p_attempt_id: null,
  });
}
function useFresh<T>(
  load: (client: SupabaseClient, owner: string) => Promise<T>,
) {
  const result = useOwnerData(load);
  const reload = result.reload;
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);
  return result;
}
function Grades() {
  const { data, error, reload } = useFresh(loadGrades);
  if (!data) return <DataStatus error={error} reload={reload} />;
  return (
    <section>
      <h3>나의 내신</h3>
      {data.map((r) => (
        <p key={r.scheme}>
          {r.scheme === "rank5" ? 5 : 9}등급제 · {r.eligible_count}과목 ·{" "}
          {r.average == null ? "산출 기록 부족" : r.average.toFixed(2) + "등급"}
        </p>
      ))}
      {data.some((r) => r.average != null) ? (
        <a className="button button--outline" href="/score-analysis/metrics/">
          교과별 강점과 약점, 예상 평균 확인
        </a>
      ) : (
        <a className="button button--outline" href="/score-analysis/grades/">
          과목별 등급과 학점 확인
        </a>
      )}
    </section>
  );
}
function RecentExam() {
  const { data, error, reload } = useFresh(loadExam);
  if (!data) return <DataStatus error={error} reload={reload} />;
  const row = data[0];
  return (
    <section>
      <h3>최근 자동채점</h3>
      {row?.attempt_id ? (
        <>
          <p>
            {row.exam_title} · {row.subject_label}
          </p>
          <p>
            {row.raw_score == null
              ? "원점수 미확인"
              : row.raw_score + " / " + row.max_score + "점"}{" "}
            · {grade(row)}
          </p>
          <a
            className="button button--outline"
            href={
              "/exam-analysis/results/?attempt=" +
              encodeURIComponent(row.attempt_id)
            }
          >
            문항별 결과와 감점 확인
          </a>
        </>
      ) : (
        <p>자동채점 기록이 없어요.</p>
      )}
      <a className="button button--outline" href="/exam-analysis/records/">
        직접 입력 포함 전체 기록
      </a>
    </section>
  );
}
export function LearningActions({ tab }: { tab?: string }) {
  return (
    <div className="my-panel my-college-grid">
      {(!tab || tab === "내신 LAB") && <Grades />}
      {(!tab || tab === "수능 LAB") && <RecentExam />}
    </div>
  );
}
