'use client';
import {useState,useEffect,type ReactNode} from 'react';
import {useAuth} from '@/components/auth-context';
import {course,elective,csv,duration,groups,parseFacts,selectAttempts,users,type Fact} from '@/lib/admin/academic';
import {formatStudyTime as time} from '@/lib/admin/study-time';
import {AcademicDirectory,labels} from './academic-directory';
import {AdminPanel} from './admin-surface';
import './admin-analytics.css';

function day(n=0){return new Date(Date.now()+32400000-n*86400000).toISOString().slice(0,10)}
function Table({header,rows}:{header:string;rows:ReactNode[][]}){
 return !rows.length?<p>미등록</p>:<div className="admin-table-scroll"><table className="admin-table"><thead><tr>{header.split('|').map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v??'—'}</td>)}</tr>)}</tbody></table></div>
}
function Picker({title,value,options,onChange}:{title:string;value:string;options:string[];onChange:(v:string)=>void}){
 return <label>{title}<select value={value} onChange={e=>onChange(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></label>
}
const services=['공부','모의고사','내신','논술','목표','지원'];
const only=(a:Fact[],kind:string)=>a.filter(x=>x.kind===kind);
const grade=(r:Fact)=>r.grade==null?'미등록':String(r.grade)+(r.worst&&r.worst!==r.grade?'~'+r.worst:'');
const sessions=(a:Fact[])=>new Set(only(a,'공부').map(x=>x.sid+'/'+x.session)).size;
function Study({rows}:{rows:Fact[]}){
 const byDay=groups(rows,x=>x.date).sort(([a],[b])=>b.localeCompare(a));
 const max=Math.max(1,...byDay.map(([,a])=>duration(a)));
 let streak=0;
 const days=new Set(byDay.map(([d])=>d));
 while(days.has(day(streak)))streak++;
 return <><p>누적 {time(duration(rows))} · 이번 달 {time(duration(rows.filter(r=>r.date.startsWith(day().slice(0,7)))))} · {days.size}일 · 오늘까지 연속 {streak}일</p>
 <Table header="과목|공부 시간" rows={groups(rows,x=>x.subject||'미지정').map(([k,a])=>[k,time(duration(a))])}/>
 <Table header="일자|시간|추이" rows={byDay.map(([k,a])=>[k,time(duration(a)),<meter key={k} max={max} value={duration(a)}/>])}/></>
}
function Responses({r}:{r:Fact}){
 if(!r.answers||!r.total)return <>—</>;
 const pct=(n:number)=>(100*n/Number(r.total)).toFixed(1)+'%';
 return <details><summary>{pct(Number(r.correct))} / {pct(Number(r.total)-Number(r.correct)-Number(r.blank))} / {pct(Number(r.blank))}</summary>{r.answers}</details>
}
function Detail({rows,tab,mode}:{rows:Fact[];tab:string;mode:string}){
 if(tab==='공부')return <Study rows={only(rows,tab)}/>;
 if(tab==='모의고사')return <Table header="응시일|시행년·시험|학년|과목·유형|원점수 / 만점|등급|근거|입력|정답 / 오답 / 미응답" rows={selectAttempts(only(rows,tab),mode).map(r=>[r.date,[r.year,r.exam].join(' '),r.level,[r.subject,r.variant].join(' '),[r.score??'—',r.max??'—'].join(' / '),grade(r),r.basis,r.source,<Responses key="q" r={r}/>])}/>;
 if(tab==='내신')return <Table header="연도|학년|학기|교과|과목|과정|체계|점수|등급|성취도|평균|학점·단위|버전" rows={only(rows,tab).map(r=>[r.year,r.level,r.term,r.group,r.subject,r.curriculum,r.scheme,r.score,grade(r),r.achievement,r.mean,r.credits,r.revision])}/>;
 if(tab==='논술')return <Table header="완료일|출처|대학|시험|평가" rows={only(rows,tab).map(r=>[r.date,r.source,r.university,r.exam,r.evaluation])}/>;
 if(tab==='입시')return <Table header="유형|학년도|대학|학과|전형|상태·결과" rows={rows.filter(r=>['지원','목표'].includes(r.kind)).map(r=>[r.kind,r.year,r.university,r.division,r.track,r.outcome??(r.status==='interested'?'관심':r.status)??'미등록'])}/>;
 return <Table header="서비스|기록 수|최근 등록" rows={services.map(k=>{const a=only(rows,k);return [k,k==='공부'?sessions(a):a.length,a[0]?.date]})}/>;
}
function Trends({rows,mode}:{rows:Fact[];mode:string}){
 const scores=selectAttempts(only(rows,'모의고사'),mode==='전체'?'최근':mode);
 const study=only(rows,'공부');
 const grades=only(rows,'내신');
 const series=groups(scores,x=>JSON.stringify([x.sid,course(x),x.level,x.max]));
 return <>
 <details><summary>학생별 공부 시간과 과목별 성적 변화 · {users(scores)}명</summary>
 <p>과목·학년·만점별 최근 순서입니다. 시간은 조회 기간 안에서 응시 전 7일간의 기록입니다. 시험별 난이도는 다를 수 있습니다.</p>
 <Table header="가명|학년|과목|응시일 · 시험 · 원점수 · 직전 7일 공부|내신 학기별 등급 (같은 교과)" rows={series.map(([,a])=>{
  const first=a[0];
  const same=grades.filter(x=>x.sid===first.sid&&(x.subject===first.subject||(x.group&&x.group===first.group)));
  return [first.sid.slice(0,10),first.level,course(first),a.map((r,i)=>{
   const end=Date.parse(r.at), start=end-7*86400000;
   const segments=study.filter(x=>x.sid===r.sid&&x.end!>start&&x.start!<end).map(x=>({...x,start:Math.max(start,x.start!),end:Math.min(end,x.end!)}));
   return <p key={i}>{r.date} · {r.exam} · {r.score??'—'} / {r.max} · {segments.length?time(duration(segments)):'미등록'}</p>;
  }),same.length?same.map((x,i)=><p key={i}>{x.year}년 {x.term}학기 · {x.subject} · {x.curriculum} {x.scheme} · {grade(x)}</p>):'미등록'];
 })}/>
 </details>
 <details><summary>논술 평가 변화 · {users(only(rows,'논술'))}명</summary>
 <Table header="가명|대학|시험|횟수|완료일과 평가 (최근순)" rows={groups(only(rows,'논술'),r=>JSON.stringify([r.sid,r.university,r.exam])).map(([,a])=>[a[0].sid.slice(0,10),a[0].university,a[0].exam,a.length,a.map((x,i)=><p key={i}>{x.date} · {x.evaluation??'미등록'}</p>)])}/>
 </details>
 </>
}
function Compare({rows,mode}:{rows:Fact[];mode:string}){
 const mock=selectAttempts(only(rows,'모의고사'),mode==='전체'?'최근':mode);
 const study=only(rows,'공부');
 const internal=only(rows,'내신');
 return <>
 <Trends rows={rows} mode={mode}/>
 <h4>시험·과목별 비교</h4>
 <p>학생별 {mode==='전체'?'최근':mode} 응시 기준 · 공부 기록 보유자만 시간 집계 · 인과관계를 뜻하지 않습니다.</p>
 <Table header="시험|과목|학생|원점수 / 만점|공부 기록자|평균 공부|동일 과목 기록자|과목 평균 시간|내신 동시 보유" rows={groups(mock,r=>[r.paper,elective(r),r.max,r.score].join('/')).map(([,a])=>{
  const ids=new Set(a.map(x=>x.sid)),s=study.filter(x=>ids.has(x.sid)),sub=s.filter(x=>x.subject&&(x.subject===a[0].subject||x.subject===a[0].group));
  return [a[0].exam,course(a[0]),a.length,[a[0].score??'—',a[0].max??'—'].join(' / '),users(s),users(s)>=5?time(duration(s)/users(s)):'자료 부족',users(sub),users(sub)>=5?time(duration(sub)/users(sub)):'자료 부족',users(internal.filter(x=>ids.has(x.sid)))];
 })}/>
 <details><summary>학교·학년별 공부 시간과 성적 분포</summary>
 <Table header="학교·학년|기록자|평균 공부|시험·과목·등급별 인원" rows={groups(rows.filter(r=>['모의고사','공부','내신'].includes(r.kind)),x=>[x.school??'학교 미확인',x.gradeLevel??'학년 미등록'].join(' · ')).map(([k,a])=>{
 const s=only(a,'공부');return [k,users(s),users(s)>=5?time(duration(s)/users(s)):'자료 부족',groups([...selectAttempts(only(a,'모의고사'),'최근'),...only(a,'내신')],r=>[r.year,r.term,r.exam,course(r),r.curriculum,r.scheme,grade(r)].filter(Boolean).join(' ')).map(([label,g])=>label+' · '+users(g)+'명').join(' / ')||'—']})}/></details>
 <details><summary>대학별 목표 등록 및 논술 평가 추이</summary>
 <Table header="대학|목표 학생|첨삭 학생|첨삭 건수|평가 (최근순)" rows={groups(rows.filter(r=>['목표','논술'].includes(r.kind)),r=>String(r.university??'미등록')).map(([k,a])=>[k,users(only(a,'목표')),users(only(a,'논술')),only(a,'논술').length,only(a,'논술').map(r=>r.evaluation).join(' / ')])}/></details>
 <details><summary>월별 이용 추이</summary>
 <Table header={['월','이용자',...services].join('|')} rows={groups(rows.filter(r=>r.kind!=='가입'),r=>r.date.slice(0,7)).map(([k,a])=>[k,users(a),...services.map(s=>s==='공부'?sessions(a):only(a,s).length)])}/></details>
 </>
}
export function AcademicPanel({facts,dashboard=false}:{facts:Fact[];dashboard?:boolean}){
 const [tab,setTab]=useState('종합'),[school,setSchool]=useState(''),[level,setLevel]=useState('전체'),[subject,setSubject]=useState(''),[year,setYear]=useState('전체'),[kind,setKind]=useState('전체'),[mode,setMode]=useState('전체'),[period,setPeriod]=useState('전체'),[from,setFrom]=useState(()=>day(29)),[to,setTo]=useState(()=>day()),[scope,setScope]=useState('일반');
 const start=period==='전체'?'':period==='지정'?from:day(parseInt(period)-1),end=period==='지정'?to:day();
 const [section,choose]=useState('');
 function navigate(k:string){choose(k);const url=new URL(window.location.href);if(k)url.searchParams.set('kind',k);else url.searchParams.delete('kind');window.history.replaceState(null,'',url)}
 useEffect(()=>{if(dashboard){const k=new URLSearchParams(window.location.search).get('kind');if(k&&services.includes(k))queueMicrotask(()=>choose(k))}},[dashboard]);
 if(!dashboard&&!facts.length)return <p>추가 성적 기록이 없거나 연결 전입니다.</p>;
 const cohort=facts.filter(r=>!dashboard||((scope==='전체'||(scope==='검수·운영')===!!(r.operator||r.qa||r.qaAccount))&&(!school||String(r.school??'').includes(school))&&(level==='전체'||String(r.gradeLevel)===level)));
 const rows=cohort.filter(r=>(!dashboard||r.eligible!==false)&&r.date>=start&&r.date<=end&&(year==='전체'||String(r.year??r.date.slice(0,4))===year)&&(!subject||[r.subject,r.group,elective(r)].some(x=>String(x??'').includes(subject))));
 const study=only(rows,'공부'),mock=only(rows,'모의고사');
 const output=rows.filter(x=>x.kind!=='가입'&&(kind==='전체'||x.kind===kind));
 function download(){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF',csv(output)],{type:'text/csv;charset=utf-8'}));a.download='academic-'+end+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 if(dashboard&&section)return <AcademicDirectory key={section} kind={section} back={navigate} filters={{period:period==='지정'?'직접 지정':period,from,to,scope,mode:mode==='전체'?'최근':mode,year:year==='전체'?'':year,subject,school,level:level==='전체'?'':level}}/>;
 return <div className="admin-stack">
 <div className="analytics-filter">
 <Picker title="기간" options={['7일','30일','90일','전체','지정']} value={period} onChange={setPeriod}/>
 {period==='지정'&&<><label>시작<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>종료<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></>}
 {dashboard&&<><Picker title="대상" options={['일반','검수·운영','전체']} value={scope} onChange={setScope}/><label>학교<input value={school} onChange={e=>setSchool(e.target.value)}/></label><Picker title="학년" options={['전체','1','2','3']} value={level} onChange={setLevel}/></>}
 <Picker title="연도" options={['전체',...Array.from(new Set(facts.map(r=>String(r.year??r.date.slice(0,4))))).sort().reverse()]} value={year} onChange={setYear}/>
 <label>과목<input value={subject} onChange={e=>setSubject(e.target.value)}/></label>
 <Picker title="응시 비교" options={['전체','최초','최근','최고']} value={mode} onChange={setMode}/>
 </div>
 {dashboard&&<p>일반은 운영자와 확인된 검수 첨삭 제외 · 미분류 검수 포함 가능 · 학교는 현재 확인된 이름 기준 · 기간은 KST 기록일 기준</p>}
 <dl className="analytics-metrics">
 {dashboard&&Object.entries({'전체 가입자':users(only(cohort,'가입')),'신규 가입':users(only(rows,'가입')),'활성 학습':users(rows.filter(x=>services.slice(0,4).includes(x.kind))),'복수 서비스':groups(rows.filter(x=>x.kind!=='가입'),x=>x.sid).filter(([,a])=>new Set(a.map(x=>x.kind)).size>1).length}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}명</dd></div>)}
 <div><dt>공부 시간</dt><dd>{time(duration(study))}</dd></div>
 {dashboard&&<div><dt>기록자 평균</dt><dd>{users(study)>=5?time(duration(study)/users(study)):'자료 부족'}</dd></div>}
 {services.map(k=><div key={k}><dt>{dashboard?<button className="text-link" onClick={()=>navigate(k)}>{labels[k]} →</button>:labels[k]}</dt><dd>{dashboard?<button type="button" className="text-link" aria-label={labels[k]+' 학생 목록'} onClick={()=>navigate(k)}>{users(only(rows,k))}명 · {k==='공부'?sessions(study):only(rows,k).length}건</button>:<>{k==='공부'?sessions(study):only(rows,k).length}건</>}</dd></div>)}
 <div><dt>자동 응시</dt><dd>{mock.filter(x=>x.source!=='직접').length}건</dd></div>
 </dl>
 {dashboard?<><Compare rows={rows} mode={mode}/><div className="analytics-filter"><Picker title="추출 유형" value={kind} onChange={setKind} options={['전체',...services]}/><button disabled={!output.length} onClick={download}>가명 CSV · {output.length}행</button></div><p>내부 분석 전용 · 전체 응시 포함 · 공부 구간은 학생별 start/end 밀리초 중복 제거 필요</p></>:<>
 <div className="analytics-filter">{['종합','공부','모의고사','내신','논술','입시'].map(k=><button type="button" key={k} aria-pressed={tab===k} onClick={()=>setTab(k)}>{tab===k?'✓ ':''}{k}</button>)}</div>
 <Detail rows={rows} tab={tab} mode={mode}/></>}
 </div>
}
export function AcademicDashboard(){
 const {client,user}=useAuth();
 const [result,setResult]=useState<{id:string;data?:Fact[]}>();
 useEffect(()=>{
 if(!client||!user)return;
 let live=true;
 void Promise.resolve(client.rpc('admin_academic_report')).then(({data,error})=>{
 if(error)throw error;
 if(live)setResult({id:user.id,data:parseFacts(data)});
 }).catch(()=>{if(live)setResult({id:user.id})});
 return ()=>{live=false};
 },[client,user]);
 return <AdminPanel title="성적·학습 분석">{!user||result?.id!==user.id?<p>조회 중…</p>:result.data?<AcademicPanel key={user.id} facts={result.data} dashboard/>:<p role="alert">분석 연결 또는 관리자 권한을 확인하세요.</p>}</AdminPanel>
}
