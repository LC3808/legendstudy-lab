import { useState } from "react";
import { withinMaximum, lowerGrade, partValue, admissionAction, type Response, type Result, type Rule } from "./score-data";
import { Source } from "./shared";
import type { RecordRow } from "../labs/core";

export const modes = { values: "현재 성적", scenario: "가정 성적", target: "목표 성적" };
export type Mode = keyof typeof modes;
const states = { full: "해당 정량 산식 완전 환산", partial: "부분 환산", missing: "점수 확인 필요" };
const statuses = { met: "충족", unmet: "미충족", unknown: "확인 필요", university: "대학 확인 필요", none: "별도 확인" };
const stage = { draft:"모집요강(안) · 확정 전",faq:"입학처 자주 묻는 질문", statistics:"공식 입시 통계",guide: "모집요강", plan: "시행계획 · 변경될 수 있어요", portal: "대입정보포털 공개 기준 · 모집요강 확인 필요" };

export function RuleHeader({ rule }: { rule: Rule }) {
  return (
    <header>
      <p className="sd-kind">{rule.year}학년도 · {rule.phase} · {stage[rule.stage]}</p>
      <h3>{rule.university} {rule.campus} · {rule.track}</h3>
      <p>{rule.scope}</p>
      {rule.inactive&&<p>자료 확인용 · 목표 등록 대기</p>}
      {rule.note && <p>{rule.note}</p>}
      <details><summary>공식 반영 방식과 출처</summary>
      {rule.minimum_source?.url&&rule.source.url!==rule.minimum_source.url&&<Source title="수능 최저 공식 자료" url={rule.minimum_source.url}/>}
      {rule.revision && <p>산출 기준 버전 · {rule.revision}</p>}
      <Source
        url={rule.source.url}
        title={[
          rule.source.title, rule.source.section,
          rule.source.pages?.length ? rule.source.pages.join(", ") + "쪽" : "",
        ].filter(Boolean).join(" · ")}
      />
      </details>
    </header>
  );
}

function change(n: number) {
  return (n > 0 ? "+" : "") + n + "점";
}

function Score({ label, value }: { label: string; value: Result }) {
  const { score, maximum, delta } = value;
  return (
    <div className={"sd-result " + (label === modes.target ? "sd-target" : label === modes.scenario ? "sd-scenario" : "sd-actual")}>
      <div className="sd-row">
        <b>{label}</b>
        <span>{states[value.state]}</span>
      </div>
      {score != null && <div className="sd-value"><strong>{score}점</strong>
        {maximum != null && maximum>0 && <small> / {maximum}점 기준</small>}
        {delta != null && <b>현재 대비 {change(delta)}</b>}
      </div>}
      {score != null && maximum != null && maximum > 0 && score >= 0 && (
        <div className="ac-series-bar" aria-hidden>
          <i style={{ width: Math.min(score / maximum,1) * 100 + "%" }} />
        </div>
      )}
      {value.state === "partial" && <p>확인된 항목만 표시해요. 전형 총점과 구분해 주세요.</p>}
      {score!=null&&maximum!=null&&maximum>0&&score>maximum&&<p>기준점을 넘는 가산점은 숫자에만 반영했어요.</p>}
      {score!=null && (!maximum||maximum<=0) && <p>표시된 정량 항목의 점수예요. 반영 범위는 공식 반영 방식에서 확인하세요.</p>}
      {score == null && <p>전체 환산점수는 아직 계산할 수 없어요.</p>}
      {!!value.missing.length && <p>더 필요한 정보 · {value.missing.join(" · ")}</p>}
      {!!value.parts.length && (
        <details>
          <summary>교과·영역별 반영점수</summary>
          {value.parts.some(lowerGrade)&&<p>등급은 숫자가 작을수록 좋아요.</p>}
          <dl>{value.parts.map((part, i) => (
            <div key={part.label + i}>
              <dt>{part.label}</dt><dd>{partValue(part)}</dd>
            </div>
          ))}</dl>
        </details>
      )}
    </div>
  );
}

function Conditions({ value, mock, title }: {value: Result; mock: boolean; title: string}) {
  const { minimum, eligibility } = value;
  if (minimum.status === "none" && eligibility.status === "none") return null;
  return (
    <div className="sd-conditions">
      <h4>{title} 기준</h4>
      {minimum.status !== "none" && <>
        <div className="sd-row">
          <span>수능 최저 충족 여부</span>
          <b className={"sd-" + minimum.status}>{mock && "모의고사 기준 "}{statuses[minimum.status]}</b>
        </div>
        <p>{minimum.message}</p>
        {!!minimum.combinations?.length && (
          <details>
            <summary>{minimum.status==="met" ? "충족 조합 확인" : "보완할 등급 확인"}</summary>
            <ul>{minimum.combinations.map((c,i) => <li key={i}>{c}</li>)}</ul>
          </details>
        )}
      </>}
      {eligibility.status !== "none" && <>
        <div className="sd-row"><span>지원 자격</span><b className={"sd-" + eligibility.status}>{statuses[eligibility.status]}</b></div>
        <p>{eligibility.message}</p>
      </>}
    </div>
  );
}

export function ScoreReport({ response, mock, mode }: {
  response: Response; mock: boolean; mode: Mode;
}) {
  const { actual, scenario, target, effects, comparison } = response;
  const minimumOnly = response.rule.mode?.endsWith("minimum");
  const info = ["information","indicator"].includes(response.rule.mode??"");
  const refs=response.benchmarks;
  const projection = mode === "target" ? target : mode === "scenario" ? scenario : null;
  const comparable = comparison.available && comparison.value != null && comparison.delta != null
    && !!comparison.label && actual.state === "full" && actual.score != null && !mock;
  return (
    <div className="sd-report">
      <h3>{info?"공식 기준 확인":minimumOnly ? "수능 최저 충족 여부" : "나의 환산점수"}</h3>
      <p>{mock && "모의고사 기준 · "}{!info && !minimumOnly && actual.score!=null && actual.score>=0 && !!actual.maximum && actual.maximum>0 && "막대는 공식 기준점 대비 반영점수예요."}</p>
      {info?null:minimumOnly ? <p>수능 최저 기준만 확인할 수 있어요.</p> : <div className="sd-bars" aria-live="polite">
        <Score label={modes.values} value={actual} />
        {projection && <Score label={modes[mode]} value={projection} />}
      </div>}
      {response.rule.mode!=="indicator"&&<Conditions value={actual} title={modes.values} mock={mock} />}
      {projection && <Conditions value={projection} title={modes[mode]} mock={mock} />}
      {!minimumOnly && response.rule.mode!=="information" && <div className="sd-compare">
        <h4>공식 입결</h4>
        {refs?.length?<><p>공식 입결 비교 가능</p><p>{refs[0].basis}</p>
          {refs.map(r=><div key={r.label}><h4>{r.label}</h4>
            <p>내 성적 {r.mine}{r.unit}</p>
            {!r.lower&&r.unit!=="등급"&&withinMaximum(r.mine,r.maximum)&&withinMaximum(r.value,r.maximum)&&<progress aria-label="내 성적" max={r.maximum!} value={r.mine}/>}
            <p>공식 입결 {r.value}{r.unit}</p>
            {!r.lower&&r.unit!=="등급"&&withinMaximum(r.mine,r.maximum)&&withinMaximum(r.value,r.maximum)&&<progress aria-label="공식 입결" max={r.maximum!} value={r.value}/>}
            <p>차이 {r.delta>0?"+":""}{r.delta}{r.unit}{r.lower&&" · 등급은 숫자가 작을수록 좋아요"}</p>
          </div>)}
          <Source title={refs[0].page?"공식 통계 "+refs[0].page+"쪽":"공식 통계 확인"} url={refs[0].source}/></>:response.rule.mode==="indicator"?<p>{response.rule.basis_kind?"성적이나 기준 확인이 더 필요해요. 과거 모집단위와 공식 산출 기준을 확인하세요.":response.rule.year+"학년도 수능 성적표와 같은 모집단위를 선택해 주세요."}</p>:comparable
          ? <p>{comparison.label} · {comparison.value}점<br />현재 성적과 차이 <b>{change(comparison.delta!)}</b></p>
          : <p>직접 비교할 수 없어요. {mock ? "모의고사 성적은 별도로 확인해 주세요." : comparison.reason || "산출 기준과 모집단 확인이 필요해요."}</p>}
      </div>}
      {!!effects.length && <details className="sd-effect" onToggle={e=>{ if(e.currentTarget.open) admissionAction("effect"); }}>
        <summary>과목별 개선 효과</summary>
        <p>한 항목만 바꿨을 때 이 전형의 환산점수 변화예요. 학습 우선순위는 실제 오답과 함께 살펴보세요.</p>
        <dl>{effects.map((e, i) => <div key={i}><dt>{e.label}</dt><dd>{change(e.delta)}</dd></div>)}</dl>
      </details>}
    </div>
  );
}

export function NextStudy({ rows }: {rows: RecordRow[]}) {
  const [attempt, pick] = useState("");
  const graded = rows.filter((r) => !!r.attempt_id);
  const selected = graded.find((r) => r.attempt_id === attempt);
  const practice = process.env.NEXT_PUBLIC_APP96_M9 === "true";
  return (
    <div className="sd-learn">
      <h3>관련 학습</h3>
      <p>기록이 있는 과목의 오답을 먼저 살펴보세요. 연습 결과는 입시 성적과 따로 기록해요.</p>
      <div className="ac-line">
        <a href="/score-analysis/metrics/" onClick={() => admissionAction("grade_lab")}>내신 LAB · 교과 분석, 시뮬레이터와 목표 →</a>
        <a href="/score-analysis/goals/" onClick={() => admissionAction("grade_lab")}>내신 목표 대학 관리 →</a>
        <a href="/exam-analysis/records/" onClick={() => admissionAction("exam_lab")}>수능 LAB · 과목별 기록 →</a>
      </div>
      {graded.length > 0 ? (
        <>
          <label>자동채점 기록으로 이어 가기
            <select value={attempt} onChange={e=>pick(e.target.value)}>
              <option value="">시험과 과목 선택</option>
              {graded.map((r) => <option key={r.attempt_id} value={r.attempt_id}>
                {r.exam_title} · {r.subject_label} · {r.submitted_at.slice(0,10)}
              </option>)}
            </select>
          </label>
          {selected && <p>{selected.exam_title} · {selected.subject_label} · {selected.submitted_at.slice(0,10)}</p>}
          {selected?.attempt_id &&
            <a href={"/exam-analysis/results/?attempt=" + encodeURIComponent(selected.attempt_id)}
              onClick={() => admissionAction(practice ? "practice" : "exam_lab")}>
              {selected.subject_label} 오답 분석{practice ? " · 맞춤 연습 확인" : ""} →
            </a>}
        </>
      ) : <a href="/exam-analysis/scoring/" onClick={() => admissionAction("exam_lab")}>기출 문제로 시작하기 →</a>}
    </div>
  );
}
