"use client";
import { observe } from "@/lib/my/analysis-evidence";
import { useEffect, useState } from "react";
import type { API } from "./core";

type Scope = {
  p_year: number;
  p_semester: number;
  p_scale: number;
  p_subject: string;
};
type State = { revision: number; target_hundredths?: number | null };

export async function exchange(
  api: API,
  scope: Scope,
  write?: { expected: number; target: number | null },
): Promise<State> {
  const data = await api.rpc<
    State & {
      deleted: boolean;
      academic_year: number;
      semester: number;
      subject_group: string;
      scale: number;
      recorded_at: string;
    }
  >("app96_grade_goal", {
    ...scope,
    p_owner: api.owner,
    ...(write
      ? {
          p_expected: write.expected,
          p_target: write.target,
          p_delete: write.target === null,
        }
      : {}),
  });
  if (!write && data?.revision === 0 && Object.keys(data).length === 1)
    return data;
  const target = data?.target_hundredths;
  if (
    !data ||
    !Number.isSafeInteger(data.revision) ||
    data.revision < 1 ||
    data.academic_year !== scope.p_year ||
    data.semester !== scope.p_semester ||
    data.subject_group !== scope.p_subject ||
    data.scale !== scope.p_scale ||
    data.deleted !== (target === null) ||
    typeof data.recorded_at !== "string" ||
    !Number.isFinite(Date.parse(data.recorded_at)) ||
    (target !== null &&
      (typeof target !== "number" ||
        !Number.isSafeInteger(target) ||
        target < 100 ||
        target > scope.p_scale * 100)) ||
    (write && (data.revision !== write.expected + 1 || target !== write.target))
  )
    throw Error("INVALID_GRADE_TARGET");
  return data;
}

export function GradeTarget({
  api,
  scope,
  actual,
  forecast,
}: {
  api?: API;
  scope: Scope;
  actual: number;
  forecast: number;
}) {
  const [remote, set] = useState<State>();
  const [busy, lock] = useState(!!api);
  const [failed, fail] = useState(false);
  const [draft, edit] = useState("");
  const [nonce, reload] = useState(0);
  const { p_scale, p_subject, p_year, p_semester } = scope;
  function apply(data: State) {
    set(data);
    edit(
      data.target_hundredths ? (data.target_hundredths / 100).toFixed(2) : "",
    );
    fail(false);
    lock(false);
  }
  useEffect(() => {
    if (!api) return;
    let active = true;
    exchange(api, { p_scale, p_subject, p_year, p_semester }).then(
      (data) => {
        if (active) apply(data);
      },
      () => {
        if (active) {
          fail(true);
          lock(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [api, p_scale, p_subject, p_year, p_semester, nonce]);
  async function write(target: number | null) {
    if (!api || !remote || busy || failed) return;
    lock(true);
    try {
      apply(await exchange(api, scope, { expected: remote.revision, target }));
    } catch {
      fail(true);
      lock(false);
    }
  }
  const value = draft.trim().replace(",", ".");
  const target =
    /^[1-9](?:[.][0-9]{1,2})?$/.test(value) && Number(value) <= p_scale
      ? Math.round(Number(value) * 100)
      : null;
  function describe(current: number) {
    if (target === null) return "";
    const gap = Math.round(current * 100) - target;
    return gap === 0
      ? "목표와 같아요"
      : (Math.abs(gap) / 100).toFixed(2) +
          "등급 " +
          (gap > 0 ? "개선 필요" : "목표 초과 달성");
  }
  const stored = remote?.target_hundredths
    ? observe(
        "G8",
        (Math.round(actual * 100) - remote.target_hundredths) / 100,
        scope.p_year + "년 " + scope.p_semester + "학기",
        [
          ["grade_metrics/" + scope.p_scale + "/" + scope.p_subject, null],
          [
            "grade_goal/" + scope.p_scale + "/" + scope.p_subject,
            String(remote.revision),
          ],
        ],
      )
    : null;
  return (
    <fieldset className="grade-goal" disabled={busy}>
      <legend>{p_subject || "학기 전체"} 목표</legend>
      <div aria-live="polite" className="grade-scale">
        {(
          [
            ["실제 평균", actual],
            ["예상 평균", forecast],
            ["목표 평균", target === null ? null : target / 100],
          ] as const
        ).map(([label, score]) => (
          <div key={label}>
            <strong>
              {label} {score === null ? "미설정" : score.toFixed(2) + "등급"}
            </strong>
            <span className="grade-track" aria-hidden>
              {score !== null && (
                <i
                  style={{
                    width: ((p_scale - score) / (p_scale - 1)) * 100 + "%",
                  }}
                />
              )}
            </span>
          </div>
        ))}
        <p>
          {actual.toFixed(2) === forecast.toFixed(2)
            ? "예상 등급을 바꾸면 변화가 보여요."
            : Math.abs(actual - forecast).toFixed(2) +
              "등급 " +
              (actual > forecast ? "개선" : "악화")}
        </p>
      </div>
      <label>
        목표 평균등급{" "}
        <input
          type="text"
          inputMode="decimal"
          placeholder={"1~" + p_scale + "등급"}
          value={draft}
          onChange={(e) => edit(e.target.value)}
          onBlur={() => edit(draft.trim().replace(",", "."))}
        />
      </label>
      {value && target === null && (
        <p>1~{p_scale} 범위로 소수 둘째 자리까지 입력해 주세요.</p>
      )}
      <div aria-live="polite">
        {!api ? (
          <p>이 화면에서만 목표를 비교할 수 있어요.</p>
        ) : failed ? (
          <p>목표를 확인하지 못했어요. 다시 불러온 뒤 저장해 주세요.</p>
        ) : busy ? (
          <p>목표 확인 중</p>
        ) : (
          <p>
            {stored && remote?.target_hundredths
              ? "저장된 목표 " +
                (remote.target_hundredths / 100).toFixed(2) +
                "등급"
              : "저장된 목표 없음"}
          </p>
        )}
        {!failed && !busy && stored && (
          <p>
            저장 기준 실제 평균과 차이 {Math.abs(stored.value!).toFixed(2)}등급
          </p>
        )}
        {target !== null && (
          <>
            <p>
              실제 {actual.toFixed(2)} · {describe(actual)}
            </p>
            <p>
              예상 {forecast.toFixed(2)} · {describe(forecast)}
            </p>
          </>
        )}
      </div>
      {api && (
        <div className="bar">
          <button
            disabled={
              failed || target === null || target === remote?.target_hundredths
            }
            onClick={() => write(target)}
          >
            {remote?.target_hundredths ? "목표 수정" : "목표 저장"}
          </button>
          {remote?.target_hundredths && (
            <button disabled={failed} onClick={() => write(null)}>
              목표 삭제
            </button>
          )}
          {failed && (
            <button
              onClick={() => {
                lock(true);
                reload((n) => n + 1);
              }}
            >
              다시 불러오기
            </button>
          )}
        </div>
      )}
    </fieldset>
  );
}
