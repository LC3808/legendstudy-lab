'use client';
import {useEffect,useState,Fragment} from 'react';
import {useAuth} from '@/components/auth-context';
import {csv,duration,parseFacts,users,type Fact} from '@/lib/admin/academic';
import {formatStudyTime as time} from '@/lib/admin/study-time';
import {AdminSchoolName} from './admin-school-name';
import {searchSchools,type SchoolOption} from '@/lib/admin/school';
import {AdminMemberDetailPanel} from './admin-members-view';
import {CohortAnalysis} from './cohort-analysis';
import './academic-directory.css';

export const services=['공부','모의고사','내신','목표','논술','지원'];
export const labels:Record<string,string>={공부:'공부시간',모의고사:'모의고사·수능',내신:'내신 성적',목표:'목표 대학',논술:'논술 LAB',지원:'지원·합격'};
const fields:Record<string,string>={name:'학생명',school:'학교',level:'학년',total:'누적 시간',week:'7일',month:'30일',days:'학습일 수',recent:'최근 기록일',records:'기록 수',kor:'국어',eng:'영어',math:'수학',average:'국영수 평균',targets:'희망 대학',divisions:'희망 학과',schemes:'등급제',weighted:'전체 평균',last_weighted:'최근 학기',terms:'학기 수'};
const columns:Record<string,string[]>={
 공부:['total','week','month','days'],모의고사:['records','kor','eng','math','average'],
 내신:['schemes','weighted','last_weighted','terms','targets'],목표:['targets','divisions'],논술:['records'],지원:['records']
};
type Student=Record<string,string|number|null>&{account:string;name:string;recent:string};
type Result={key:string;total:number;students:Student[];rows:Fact[]};
const day=(n:number)=>new Date(Date.now()+32400000-n*86400000).toISOString().slice(0,10);
const initial={scope:'일반',name:'',school:'',office:'',code:'',level:'',subject:'',year:'',has:'',positive:'true',university:'',period:'전체',from:'',to:'',mode:'최근',source:'',sort:'recent',direction:'desc',page:1};
type Query=typeof initial;
export function params(filters:Query,kind:string){
 const {period,from,to,...rest}=filters;
 return {...rest,kind,from:period==='직접 지정'?from:period==='전체'?'':day(parseInt(period)-1),to:period==='직접 지정'?to:day(0)};
}
function Indicators({rows,kind,total}:{rows:Fact[];kind:string;total:number}){
 const own=rows.filter(r=>r.kind===kind);
 const recent=(n:number)=>users(own.filter(x=>x.date>=day(n-1)));
 const distinct=(key:string)=>new Set(own.map(x=>x[key]).filter(Boolean)).size;
 const metrics:Record<string,string>={'학생':total+'명'};
 if(kind==='공부'){
  const ms=duration(own);
  Object.assign(metrics,{'전체 공부':time(ms),'기록자 평균':total>=5?time(ms/total):'자료 부족','최근 7일':recent(7)+'명'});
 }else if(kind==='모의고사'){
  const manual=own.filter(x=>x.source==='직접').length;
  Object.assign(metrics,{'자동채점':own.length-manual+'건','직접 입력':manual+'건'});
 }else metrics['기록']=own.length+'건';
 if(kind==='내신')metrics['확인된 학교']=distinct('school')+'개교';
 if(kind==='목표')Object.assign(metrics,{'대학':distinct('university')+'개교','학과명':distinct('division')+'개'});
 else metrics['최근 30일']=recent(30)+'명';
 return <dl className="analytics-metrics">{Object.entries(metrics).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
function value(row:Student,key:string){
 if(key==='recent')return new Date(row.recent).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});
 if(key==='weighted')return row.means;
 if(key==='last_weighted')return row.last_means;
 if(key==='average'&&row[key]==null)return '불완전';
 if(row[key]==null)return '—';
 if(['total','week','month'].includes(key))return time(Number(row[key]));
 return String(row[key]);
}
function Export({rows}:{rows:Fact[]}){
 const [type,setType]=useState('전체');
 const output=rows.filter(r=>type==='전체'||r.kind===type);
 function download(){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\uFEFF',csv(output)],{type:'text/csv;charset=utf-8'}));
  link.download='academic-'+type+'-'+day(0)+'.csv';
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 }
 return <footer><div className="analytics-filter"><label>추출 유형<select value={type} onChange={e=>setType(e.target.value)}>{['전체',...services].map(x=><option key={x}>{x}</option>)}</select></label>
 <button type="button" disabled={!output.length} onClick={download}>가명 CSV · 전체 {users(output)}명 · {output.length}행</button></div>
 <p className="admin-muted">내부 분석용 · 필터 대상 전체의 재응시 포함 · 공부 구간은 학생별 start/end 밀리초 중복 제거 필요</p></footer>
}
export function AcademicDirectory({kind,back,filters}:{filters:Partial<Query>;kind:string;back:(kind:string)=>void}){
 const {client,user}=useAuth();
 const [q,set]=useState({...initial,...filters});
 const [result,save]=useState<Result>();
 const [failed,fail]=useState('');
 const [open,toggle]=useState('');
 const [suggestions,list]=useState<{query:string;items:SchoolOption[]}|null>(null);
 async function lookup(){
  try{list({query:q.school,items:await searchSchools(q.school)})}catch{list({query:q.school,items:[]})}
 }
 const request=params(q,kind);
 const key=JSON.stringify([user?.id,request]);
 const invalid=request.from>request.to||!request.to||(q.period==='직접 지정'&&!request.from);
 useEffect(()=>{
  if(!client||!user||invalid)return;
  let live=true;
  const timer=setTimeout(()=>{
   const [,p]=JSON.parse(key);
   void Promise.resolve(client.rpc('admin_academic_cohort',{p})).then(({data,error})=>{
    if(error||!Array.isArray(data?.students)||!Number.isInteger(data.total))throw Error();
    if(live){save({key,students:data.students,total:data.total,rows:parseFacts(data.rows)});fail('')}
   }).catch(()=>{if(live)fail(key)});
  },220);
  return ()=>{live=false;clearTimeout(timer)};
 },[key,client,user,invalid]);
 const current=result?.key===key?result:null;
 function change(patch:Partial<Query>){set({...q,page:1,...patch});toggle('');fail('')}
 const input=(label:string,k:keyof Query,type='text')=><label>{label}<input type={type} value={q[k]} onChange={e=>change({[k]:e.target.value})}/></label>;
 const picker=(label:string,k:keyof Query,list:string[])=><label>{label}<select value={q[k]} onChange={e=>change({[k]:e.target.value})}>{list.map(x=><option key={x} value={x}>{x||'전체'}</option>)}</select></label>;
 const headers=['name','school','level',...columns[kind],'recent'];
 const pages=Math.max(1,Math.ceil((current?.total??0)/10));
 return <div className="academic-directory admin-stack">
 <nav className="analytics-filter" aria-label="데이터별 학생"><button onClick={()=>back('')}>← 통합 대시보드</button>{services.map(k=><button key={k} aria-pressed={kind===k} onClick={()=>back(k)}>{labels[k]}</button>)}</nav>
 <div className="analytics-filter">
 {input('학생명','name')}<label>학교명<input value={q.school} onChange={e=>{list(null);change({school:e.target.value,office:'',code:''})}}/></label>
 <button onClick={lookup} disabled={!q.school.trim()}>학교 검색</button>{picker('현재 학년','level',['','1','2','3'])}
 {picker('기간','period',['전체','7일','30일','90일','직접 지정'])}
 {q.period==='직접 지정'&&<>{input('시작','from','date')}{input('종료','to','date')}</>}
 {input('과목','subject')}{input('연도','year')}{picker('데이터','has',['',...services.filter(k=>k!==kind)])}
 {q.has&&<label>보유 여부<select value={q.positive} onChange={e=>change({positive:e.target.value})}><option value="true">보유</option><option value="false">미보유</option></select></label>}
 {picker('응시 기준','mode',['최근','최초','최고'])}
 {picker('모의고사 입력','source',['','직접','자동'])}
 {picker('대상','scope',['일반','검수·운영','전체'])}
 <button onClick={()=>change(initial)}>초기화</button>
 {q.university&&<button onClick={()=>change({university:''})}>{q.university} ×</button>}
 </div>
 {suggestions?.query===q.school&&<div className="analytics-filter">{suggestions.items.length?suggestions.items.map(s=><button key={s.office+s.code} onClick={()=>{change({school:s.name,office:s.office,code:s.code});list(null)}}>{s.name} · {s.address}</button>):'학교 검색 결과가 없습니다.'}</div>}
 <p className="admin-muted">KST 기록일 · 최근 7일·30일은 오늘 기준 조회 기간 내 기록 · 일반은 운영자와 식별된 검수 계정 제외</p>
 {invalid?<p role="alert">조회 기간을 확인하세요.</p>:failed===key?<p role="alert">목록을 불러오지 못했습니다. 권한과 연결을 확인하세요.</p>:!current?<p role="status">목록 조회 중…</p>:<>
 <Indicators rows={current.rows} total={current.total} kind={kind}/>
 <h3>{labels[kind]} · {current.total}명</h3>
 {kind==='모의고사'&&<p>가장 최근 응시 시험의 국어·영어·수학만 사용합니다. 등급 범위나 미등록 과목이 있으면 평균에서 제외합니다.</p>}
 {kind==='내신'&&<p>교육과정·등급제별 학점 또는 단위 가중평균입니다.</p>}
 {kind==='목표'&&<p>관심 대학은 희망 목록에 포함하며 실제 지원은 지원·합격에서 구분합니다.</p>}
 <div className="analytics-table"><table><thead><tr>{headers.map(k=><th key={k} aria-sort={q.sort===k?q.direction==='asc'?'ascending':'descending':'none'}>
 <button onClick={()=>change({sort:k,direction:q.sort===k&&q.direction==='desc'?'asc':'desc'})}>{fields[k]}{q.sort===k?q.direction==='desc'?' ↓':' ↑':''}</button></th>)}<th>상세</th></tr></thead>
 <tbody>{current.students.map(r=><Fragment key={r.account}><tr>{headers.map(k=><td key={k}>{k==='name'?<button onClick={()=>toggle(open===r.account?'':r.account)}>{r.name||'이름 미등록'}</button>:k==='school'&&!r.school&&r.office&&r.school_code?<AdminSchoolName office={String(r.office)} school={String(r.school_code)}/>:value(r,k)}</td>)}
 <td><button aria-expanded={r.account===open} onClick={()=>toggle(open===r.account?'':r.account)}>{open===r.account?'닫기':'상세 보기'}</button></td></tr>
 {open===r.account&&<tr><td colSpan={headers.length+1}><section aria-label="Student 360"><AdminMemberDetailPanel key={r.account} accountId={r.account}/><button onClick={()=>toggle('')}>상세 닫기</button></section></td></tr>}</Fragment>)}</tbody></table></div>
 {!current.students.length&&<p>조건에 해당하는 학생이 없습니다.</p>}
 <nav className="analytics-filter" aria-label="학생 목록 페이지"><button disabled={q.page===1} onClick={()=>change({page:q.page-1})}>이전</button>
 <span>{q.page} / {pages} 페이지 · 전체 {current.total}명</span><button disabled={q.page>=pages} onClick={()=>change({page:q.page+1})}>다음</button></nav>
 <CohortAnalysis rows={current.rows} mode={q.mode} kind={kind} onUniversity={university=>{change({university});window.scrollTo({top:0})}}/>
 <Export rows={current.rows}/>
 </>}
 </div>
}
