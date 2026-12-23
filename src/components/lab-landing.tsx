import { PersonalEntry } from "@/components/personal-entry";

/**
 * LegendStudy LAB landing — Axis Data Tracks.
 *
 * The landing states what the service gives a student, not how it is built. It
 * carries the Hero, the four services and one value statement, and nothing
 * else: no implementation status, no policy wording and no repeated explanation.
 * The track diagrams are conceptual only and render no student score, date,
 * prediction or live-product data.
 */

const labs = [
  {
    no: "01",
    title: "내신 LAB",
    copy: "과목별 성적과 변화에서 강점과 보완점을 확인합니다.",
  },
  {
    no: "02",
    title: "수능 LAB",
    copy: "모의고사와 수능을 채점하고 성적을 기록하세요.",
  },
  {
    no: "03",
    title: "논술 LAB",
    copy: "대학별 평가 기준에 맞춰 내 답안을 점검하고 다시 써봅니다.",
  },
  {
    no: "04",
    title: "입시 LAB",
    copy: "대학과 학과를 찾고 목표부터 지원 일정까지 관리하세요.",
  },
] as const;

const dataTracks = [
  ["내신", "과목별 성취도 · 변화"],
  ["모의고사 · 수능", "시험별 성적 · 강점과 약점"],
  ["논술", "작성 · 첨삭 · 재작성"],
] as const;

function DataTrackGraphic() {
  return (
    <figure className="ll-data-tracks">
      <figcaption className="sr-only">
        내신, 모의고사·수능, 논술의 기록이 하나로 연결되는 개념도입니다.
      </figcaption>
      <div className="ll-data-tracks__list">
        {dataTracks.map(([label, detail]) => (
          <div className="ll-data-track" key={label}>
            <strong>{label}</strong>
            <span className="ll-data-track__line" aria-hidden="true">
              <span className="ll-data-track__point" />
              <span className="ll-data-track__rule" />
              <span className="ll-data-track__point ll-data-track__point--orange" />
              <span className="ll-data-track__rule" />
              <span className="ll-data-track__point" />
            </span>
            <p>{detail}</p>
          </div>
        ))}
      </div>
      <p className="ll-data-tracks__note">하나의 기록으로 연결됩니다.</p>
    </figure>
  );
}

export function LabLanding() {
  return (
    <div className="lab-landing">
      <section className="ll-hero ll-wrap" aria-labelledby="lab-hero-title">
        <div className="ll-hero__copy">
          <p className="ll-eyebrow">레전드스터디+ · LegendStudy LAB</p>
          <h1 className="ll-hero__title" id="lab-hero-title">
            <span>데이터가 쌓일수록,</span>
            <span>나의 가능성은 선명해집니다.</span>
          </h1>
          <div className="ll-hero__support">
            <p>점수 하나만으로 학생의 가능성을 설명할 수는 없습니다.</p>
            <p>
              내신과 모의고사·수능, 그리고 논술까지. 흩어진 입시 데이터를 연결해
              지금의 위치를 이해하고 다음 선택을 더 명확하게 만듭니다.
            </p>
          </div>
        </div>
        <DataTrackGraphic />
      </section>

      <section
        className="ll-labs ll-wrap"
        id="three-labs"
        aria-labelledby="three-labs-title"
      >
        <div className="ll-section-heading">
          <p className="ll-eyebrow">Four LABs</p>
          <h2 className="ll-section-title" id="three-labs-title">
            나에게 필요한 LAB
          </h2>
        </div>
        <div
          className="ll-labs__grid"
          aria-label="LegendStudy LAB의 네 가지 서비스"
        >
          {labs.map((lab, index) => (
            <article key={lab.no} className="ll-lab">
              <span className="ll-lab__no">{lab.no}</span>
              <h3>{lab.title}</h3>
              <p className="ll-lab__copy">{lab.copy}</p>
              <a
                className="lab-enter"
                href={
                  ["/score-analysis/", "/exam-analysis/", "/essay-lab/", "/admissions/"][index]
                }
              >
                {lab.title} 바로가기 →
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="ll-cta ll-wrap" aria-labelledby="cta-title">
        <h2 className="ll-section-title" id="cta-title">
          이제, 나의 기록을 쌓아보세요.
        </h2>
        <div className="ll-cta__actions">
          <PersonalEntry className="ll-btn ll-btn--navy">
            레전드스터디 계정으로 시작하기 <span aria-hidden="true">→</span>
          </PersonalEntry>
        </div>
      </section>
    </div>
  );
}
