

import { InternalGrades } from "./internal-grades";
export function ScoreLabLanding({ exam = false }: { exam?: boolean }) {
  return <section className="score-lab page-section content-wrap">
    <div className="score-lab__surface"><p className="eyebrow eyebrow--accent">LegendStudy LAB</p>
    <h1>{exam ? "수능 LAB" : "내신 LAB"}</h1>
    <p className="score-lab__value">{exam ? "모의고사·수능 성적 기반 영역별 분석" : "내신 성적 기반 강점·보완 분석"}</p>
    <p>{exam ? "관심 대학을 기준으로 나의 성적을 살펴보세요." : "앱과 같은 계정으로 내신 성적을 관리하세요."}</p>
    {exam ? <div className="button-row"><button type="button" className="button lab-preview-button" disabled>서비스 준비 중</button></div> : <InternalGrades />}
    </div>
  </section>;
}
