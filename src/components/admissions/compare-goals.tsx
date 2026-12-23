import { observe } from "@/lib/my/analysis-evidence";
import { useState } from "react";
import { LearningActions } from "../my/learning-actions";
import type { Goal, Unit } from "./model";
import { route, Source, useRpc } from "./shared";
export function GoalComparison({ goals }: { goals: Goal[] }) {
  const [selected, select] = useState<string[]>([]);
  const active = goals.filter((g) => selected.includes(g.id));
  if (!goals.length) return null;
  return (
    <section>
      <h2>나의 입시 준비 현황</h2>
      <fieldset>
        <legend>나란히 확인할 목표를 두 개까지 선택하세요.</legend>
        {goals.map((g) => (
          <label key={g.id}>
            <input
              type="checkbox"
              checked={selected.includes(g.id)}
              disabled={active.length >= 2 && !selected.includes(g.id)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...active.map((a) => a.id), g.id]
                    : selected.filter((id) => id !== g.id),
                )
              }
            />
            {g.year} · {g.name} {g.campus} ·{" "}
            {g.unit || g.manual_unit || "모집단위 미정"} ·{" "}
            {g.tracks.join(", ") || "전형 미정"}
          </label>
        ))}
      </fieldset>
      {active.length > 0 && (
        <>
          <div className="ac-split">
            {active.map((g) => (
              <section key={g.id}>
                <h3>
                  {g.name} · {g.campus}{" "}
                  {g.unit || g.manual_unit || "모집단위 미정"}
                </h3>
                <p>
                  {g.year}학년도 · {g.tracks.join(", ") || "전형 미정"}
                </p>
                {g.unit_id && g.track_ids.length ? (
                  <OfficialTracks goal={g} />
                ) : (
                  <p>
                    공식 모집단위와 전형을 선택하면 세부 조건을 확인할 수
                    있어요.
                  </p>
                )}
                <a href={"/admissions/calendar/?year=" + g.year}>
                  {g.next_date || "일정 확인"} · 입시 일정
                </a>
                <a href={route(g)}>
                  {g.unit_id ? "전형 및 공식 입결" : "대학 상세"}
                </a>
              </section>
            ))}
          </div>
          <h3>나의 기록</h3>
          <p>
            성적 기록 보유 여부로 지원 자격이나 합격 가능성을 판단하지 않습니다.
          </p>
          <LearningActions />
        </>
      )}
    </section>
  );
}
function OfficialTracks({ goal }: { goal: Goal }) {
  const { data, status } = useRpc<Unit>("unit_detail", {
    p_unit_id: goal.unit_id,
    p_year: goal.year,
  });
  if (!data) return status;
  if (
    data.unit_id !== goal.unit_id ||
    data.year !== goal.year ||
    data.university_id !== goal.university_id
  )
    return <p>관심 전형의 공식 조건을 확인해 주세요.</p>;
  const rows = data.tracks.filter(
    (t) =>
      goal.track_ids.includes(t.id) && t.verification_status === "VERIFIED",
  );
  const verified = observe(
    "X3",
    rows.length,
    goal.year + "학년도",
    rows.map((t) => [t.id, t.revision?.toString() ?? null]),
  );
  return (
    <>
      {verified.value !== null && (
        <p>공식 조건을 확인한 관심 전형 {verified.value}개</p>
      )}
      {rows.length !== goal.track_ids.length && (
        <p>연결되지 않은 전형은 공식 자료에서 확인하세요.</p>
      )}
      {rows.map((t) => (
        <div key={t.id}>
          <strong>
            {t.phase} · {t.name} · {t.kind}
          </strong>
          <p>모집인원 {t.quota == null ? "미확인" : t.quota + "명"}</p>
          {["전형 요소", "수능최저", "학생부 반영"].map((name) => (
            <p key={name}>
              {name} · {t.details?.[name] || "공식 자료 확인 필요"}
            </p>
          ))}
          <Source url={t.url} title={"공식 자료 " + t.page + "쪽"} />
        </div>
      ))}
    </>
  );
}
