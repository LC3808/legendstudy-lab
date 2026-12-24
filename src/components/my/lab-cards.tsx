'use client';
import Link from 'next/link';
import {useRef} from 'react';
export function LabCards(){
 const dialog=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement|null>(null);
 const open=(button:HTMLButtonElement)=>{trigger.current=button;dialog.current?.showModal();};
 return <><nav className="my-nav-grid my-lab-grid" aria-label="나의 LAB">
  <Link className="my-nav-card my-nav-card--active" href="/account/essay/"><strong>논술 LAB</strong><span>내 논술 첨삭과 재작성 기록을 확인하세요.</span></Link>
  <Link className="my-nav-card" href="/score-analysis/"><strong>내신 LAB</strong><span>과목별 성적을 입력하고 확인하세요.</span></Link>
  {process.env.NEXT_PUBLIC_APP96_QA==="true"?<>
  <Link className="my-nav-card" href="/exam-analysis/"><strong>수능 LAB</strong><span>성적과 문항별 감점을 확인하세요.</span></Link>
  <Link className="my-nav-card" href="/admissions/"><strong>입시 LAB</strong><span>{process.env.NEXT_PUBLIC_APP96_ADMISSIONS==="true"?"대학별 반영점수와 입시 일정을 확인하세요.":"목표 대학의 전형과 일정을 확인하세요."}</span></Link>
  </>:['수능 LAB'].map(label=><button className="my-nav-card my-nav-card--disabled" key={label} type="button" aria-disabled="true" onClick={e=>open(e.currentTarget)}><strong>{label}</strong><span className="my-nav-card__tag">준비 중</span><span>서비스 준비 중입니다.</span></button>)}
 </nav><dialog ref={dialog} className="my-lab-dialog" aria-labelledby="lab-coming-title" onClose={()=>trigger.current?.focus()}><h2 id="lab-coming-title">서비스 준비 중입니다.</h2><form method="dialog"><button autoFocus className="button button--primary">확인</button></form></dialog></>;
}
