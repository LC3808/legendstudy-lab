'use client';
import {StudyExecutionPanel} from "./study-execution";
import {StudyGoal} from "./study-goal";
import {useState} from 'react';
import {DataStatus, useOwnerData} from './owner-data';
import {readStudy, studyDuration, type StudySummary} from '@/lib/my/foundation';

/**
 * 나의 학습시간 — presentation only.
 *
 * Reads the shared server aggregation `my_study_summary` (study-summary-v1), the
 * same RPC the APP consumes, so the APP and the Web show the same numbers for the
 * same records. Rendered as a calm dashboard — summary stats + a 7-day bar chart
 * (oldest → today, today on the right) with a 7-day average line — not a raw
 * per-day text list. No Web-only calculation is introduced. `StudyBars` is reused
 * by the Admin Student 360 view so both read the trend the same way.
 */
export function StudySummaryPanel() {
  const result = useOwnerData(readStudy);
  if (!result.data) return <DataStatus error={result.error} reload={result.reload} />;
  return <StudyDashboard d={result.data} reload={result.reload} />;
}

/** daily7 entries are 'YYYY-MM-DD'; the last one is today. Compact "M/D" / "오늘". */
function dayLabel(date: string, isToday: boolean) {
  if (isToday) return '오늘';
  const [, month, day] = date.split('-');
  return `${Number(month)}/${Number(day)}`;
}

export type StudyDay = {date: string; milliseconds: number};

/** 7-day bar chart (oldest → today) with a 7-day average line + an accessible table. */
export function StudyBars({days, interactive = false}: {days: StudyDay[]; interactive?: boolean}) {
  const [table, setTable] = useState(false);
  const [selected, choose] = useState("");
  if (days.length === 0) return null;
  const last = days.length - 1;
  const detail = days.find(d => d.date === selected) ?? days[last];
  const average = Math.round(days.reduce((sum, x) => sum + x.milliseconds, 0) / days.length);
  const canAverage = !interactive || days.every(d=>d.milliseconds>0);
  const averageText = canAverage ? '7일 평균 '+studyDuration(average) : '기록이 없는 날이 있어 평균을 표시하지 않아요';
  const observed = (ms:number) => interactive && ms===0 ? '기록 없음' : studyDuration(ms);
  const highest = Math.max(...days.map((x) => x.milliseconds));
  const scale = Math.max(highest, average, 1);
  const W = 560, H = 176, padT = 14, padB = 4, padX = 6;
  const chartH = H - padT - padB;
  const step = (W - padX * 2) / days.length;
  const barW = step * 0.56;
  const yOf = (ms: number) => padT + chartH - (ms / scale) * chartH;
  const avgY = yOf(average);
  return (
    <figure className="my-study__chart">
      {interactive && <button type="button" style={{minHeight:48,border:"1px solid var(--product-border)",borderRadius:8,paddingInline:12}} onClick={()=>setTable(!table)}>{table?"그래프 보기":"표 보기"}</button>}
      {!table && <div style={{position:"relative"}}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
           aria-label={`최근 7일 학습시간 막대그래프. ${averageText}, 7일 최고 ${studyDuration(highest)}.`}>
        {canAverage && <line className="my-study__avg" x1={padX} x2={W - padX} y1={avgY} y2={avgY} />}
        {days.map((day, i) => {
          const top = interactive && day.milliseconds === 0 ? padT + chartH - 2 : yOf(day.milliseconds);
          const x = padX + i * step + (step - barW) / 2;
          return (
            <rect key={day.date} className={`my-study__bar${i === last ? ' my-study__bar--today' : ''}`}
                  x={x} y={top} width={barW} height={padT + chartH - top}
                  data-empty={interactive && day.milliseconds===0}>
              <title>{dayLabel(day.date, i === last)} · {observed(day.milliseconds)}</title>
            </rect>
          );
        })}
      </svg>
      <div className="my-study__xaxis" aria-hidden="true">
        {days.map((day, i) => (
          <span key={day.date} className={i === last ? 'is-today' : ''}>{dayLabel(day.date, i === last)}</span>
        ))}
      </div>
      {interactive && <div style={{position:"absolute",inset:0,display:"grid",gridTemplateColumns:"repeat(7,1fr)"}}>
        {days.map(day=><button type="button" key={day.date} aria-label={day.date+" 학습시간"} aria-pressed={detail.date===day.date}
          style={{background:"transparent",border:0,borderBottom:detail.date===day.date?"3px solid var(--analysis-selected, #2563eb)":"3px solid transparent",minWidth:0,padding:0}}
          onClick={()=>choose(day.date)} />)}
      </div>}
      </div>}
      {interactive && <p aria-live="polite">{detail.date} · {observed(detail.milliseconds)} · 최근 7일 중 공부한 날 {days.filter(d=>d.milliseconds>0).length}일</p>}
      <table className={table ? undefined : "sr-only"}>
        <caption>최근 7일 일별 학습시간</caption>
        <thead><tr><th scope="col">날짜</th><th scope="col">학습시간</th></tr></thead>
        <tbody>
          {days.map((day, i) => (
            <tr key={day.date}><th scope="row">{i === last ? '오늘' : day.date}</th><td>{observed(day.milliseconds)}</td></tr>
          ))}
        </tbody>
      </table>
      {!table && <figcaption className="my-study__caption">막대 = 일별 학습시간 · {canAverage?"점선 = ":""}{averageText}</figcaption>}
    </figure>
  );
}

function StudyDashboard({d, reload}: {d: StudySummary; reload: () => void}) {
  const days = d.daily7; // oldest → newest; days[6] is today (contract-guaranteed)
  const average = days.length ? Math.round(days.reduce((sum, x) => sum + x.milliseconds, 0) / days.length) : 0;
  const highest = days.length ? Math.max(...days.map((x) => x.milliseconds)) : 0;
  const empty = d.last30_ms === 0 || days.length === 0;
  return (
    <div className="my-panel my-study">
      <dl className="my-study__stats">
        <div><dt>오늘</dt><dd>{studyDuration(d.today_ms)}</dd></div>
        <div><dt>이번 주</dt><dd>{studyDuration(d.week_ms)}</dd></div>
        <div><dt>최근 30일</dt><dd>{studyDuration(d.last30_ms)}</dd></div>
        {(process.env.NEXT_PUBLIC_APP96_QA!=="true" || (days.length===7&&days.every(d=>d.milliseconds>0))) && <div><dt>7일 평균</dt><dd>{studyDuration(average)}</dd></div>}
        <div><dt>7일 최고</dt><dd>{studyDuration(highest)}</dd></div>
      </dl>
      {empty ? (
        <div className="my-study__empty">
          <p className="my-study__empty-title">아직 완료된 학습 기록이 없어요.</p>
          <p className="my-study__empty-sub">앱에서 공부를 완료하면 최근 7일 기록이 여기에 쌓여요.</p>
        </div>
      ) : (
        <StudyBars days={days} interactive={process.env.NEXT_PUBLIC_APP96_QA === "true"} />
      )}
      {process.env.NEXT_PUBLIC_APP96_QA==="true" && <StudyExecutionPanel key={d.as_of} asOf={d.as_of}/>}
      {process.env.NEXT_PUBLIC_APP96_QA==="true" && process.env.NEXT_PUBLIC_APP96_GOALS==="true" && <StudyGoal summary={d}/>}
      <p className="my-study__note">한국 시간 기준 · 앱에서 완료하고 동기화한 기록이에요.</p>
      <button className="text-link" onClick={reload}>새로고침</button>
    </div>
  );
}
