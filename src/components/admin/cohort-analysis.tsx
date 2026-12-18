import {useState} from "react";
import type {ReactNode} from 'react';
import {groups,users,course,elective,type Fact} from '@/lib/admin/academic';
import {formatStudyTime} from '@/lib/admin/study-time';
import {learners,goals,weighted,exact,band,scheme,study,changes,minimum,mean,family,subjects,hours,type Learner} from '@/lib/admin/cohort-analysis';

type Props={rows:Fact[];kind:string;mode:string;onUniversity:(name:string)=>void};
type Group=[string,Learner[]];
const decimal=(n:number)=>n.toFixed(2);
const sample=(n:number)=>n? n<minimum?n+'명 · 자료 부족':n+'명':'미등록';
function avg(values:(number|undefined)[],format=decimal){
 const v=values.filter((n):n is number=>n!=null&&Number.isFinite(n));
 return v.length<minimum?sample(v.length):format(mean(v))+' ('+v.length+'명)';
}
const time=(a:Learner[],field:'ms'|'week'|'month')=>avg(a.map(p=>p[field]),formatStudyTime);
function groupBy<T>(items:T[],key:(v:T)=>string){
 const result=new Map<string,T[]>();
 for(const v of items){
  const k=key(v);
  if(!result.has(k))result.set(k,[]);
  result.get(k)!.push(v);
 }
 return [...result];
}
function Grid({header,items}:{header:string;items:ReactNode[][]}){
 return items.length?<div className="admin-table-scroll"><table className="admin-table">
 <thead><tr>{header.split('|').map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{items.map((a,i)=><tr key={i}>{a.map((x,j)=><td key={j}>{x}</td>)}</tr>)}</tbody>
 </table></div>:<p>비교 가능한 기록이 없습니다.</p>;
}
function Bar({values,max,format=decimal}:{values:(number|undefined)[];max:number;format?:(n:number)=>string}){
 const valid=values.filter((x):x is number=>x!=null&&Number.isFinite(x));
 return <span>{avg(valid,format)} {valid.length>=minimum&&<meter max={max} value={mean(valid)} aria-label="평균"/>}</span>;
}
function mockSummary(a:Learner[]){
 const byExam=groupBy(a.filter(p=>p.average!=null),p=>String(p.exam.examId));
 if(!byExam.length)return a.some(p=>p.mock.length)?'국영수 미완성':'미등록';
 return byExam.map(([id,list])=><div key={id}>{String(list[0].exam.exam)} · <Bar values={list.map(p=>p.average)} max={9}/></div>);
}
function internalSummary(a:Learner[]){
 const facts=a.flatMap(p=>p.internal);
 if(!facts.length)return '미등록';
 return groups(facts,scheme).map(([key,rows])=><div key={key}>{key} · {avg(groups(rows,r=>r.sid).map(([,x])=>weighted(x)))}</div>);
}
function top(a:Learner[],division=false){
 return goals(a,division).filter(x=>x.list.length>=minimum).slice(0,10).map(x=>x.k+' '+x.list.length+'명').join(' / ')||'자료 부족';
}
function breakdown(a:Learner[]){
 const counts=groupBy(a,x=>band(x.month));
 return counts.map(([k,x])=>k+' '+sample(x.length)).join(' / ');
}
function subjectTime(a:Learner[],label:string){
 return avg(a.map(p=>study(p.work.filter(r=>family(r)===label))),formatStudyTime);
}
function Bands({sets}:{sets:Group[]}){
 const maxTime=Math.max(1,...sets.flatMap(([,a])=>a.map(p=>p.month??0)));
 const names=Array.from(new Set([...subjects,...sets.flatMap(([,a])=>a.flatMap(p=>p.work.map(family)))]));
 return <>
 <Grid header="구간|학생|공부 기록|7일 평균|30일 평균|기간 평균|모의 기록|모의 평균 · 시험별|내신 기록|내신 평균 · 체계별|주요 대학|희망 학과"
 items={sets.map(([k,a])=>[k,a.length,a.filter(p=>p.work.length).length,time(a,'week'),<Bar key="month" values={a.map(p=>p.month)} max={maxTime} format={formatStudyTime}/>,time(a,'ms'),
 a.filter(p=>p.mock.length).length,mockSummary(a),a.filter(p=>p.internal.length).length,internalSummary(a),top(a),top(a,true)])}/>
 <details><summary>구간별 과목 평균 공부시간</summary>
 <Grid header={['구간',...names].join('|')} items={sets.map(([k,a])=>[k,...names.map(n=>subjectTime(a,n))])}/></details>
 </>;
}
function Universities({students,kind,onUniversity}:{students:Learner[];kind:string;onUniversity:Props['onUniversity']}){
 const sorted=goals(students);
 const list=kind==='공부'?sorted.slice(0,10):sorted;
 return <>
 <h4>대학별 희망 학생 {kind==='공부'?'TOP 10':''}</h4>
 <Grid header="대학|희망 학생|공부 기록|기간 평균|모의 기록|모의 평균|내신 기록|내신 평균|논술 이용"
 items={list.map(({k,list:a})=>[<button type="button" key={k} onClick={()=>onUniversity(k)}>{k}</button>,
 <span key="count">{a.length}명 {a.length>=minimum&&<meter value={a.length} max={sorted[0].list.length}/>}</span>,a.filter(p=>p.work.length).length,time(a,'ms'),
 a.filter(p=>p.mock.length).length,mockSummary(a),a.filter(p=>p.internal.length).length,internalSummary(a),
 a.filter(p=>p.all.some(r=>r.kind==='논술')).length])}/>
 <details><summary>대학·학과별 분포</summary>
 <Grid header="대학·학과|학생|30일 공부시간|모의 등급대|내신 등급대"
 items={goals(students,true).filter(x=>x.list.length>=minimum).map(({k,list:a})=>[k,a.length,breakdown(a),distribution(a),distribution(a,true)])}/></details>
 </>;
}
function distribution(students:Learner[],internal=false){
 const sets=internal?schoolBands(students):mockBands(students);
 return sets.map(([key,a])=>key+' '+sample(a.length)).join(' / ')||'미등록';
}
function schoolBands(students:Learner[]):Group[]{
 const schemes=new Set(students.flatMap(p=>p.internal.map(scheme)));
 return [...schemes].flatMap(name=>groupBy(students.filter(p=>p.internal.some(r=>scheme(r)===name)),p=>{
  const value=weighted(p.internal.filter(r=>scheme(r)===name));
  return name+' · '+(value==null?'산출 불가':Math.floor(value)+'등급대');
 })).sort(([a],[b])=>a.localeCompare(b,'ko'));
}
function mockBands(a:Learner[]):Group[]{
 return groupBy(a.filter(p=>p.mock.length),p=>p.average==null?'국영수 미완성':Math.floor(p.average)+'등급대')
 .sort(([a],[b])=>a.localeCompare(b,'ko'));
}
function Scores({students,sets}:{students:Learner[];sets:Group[]}){
 const items=sets.flatMap(([bandName,list])=>{
  const facts=list.flatMap(p=>p.mock);
  return groups(facts,r=>[r.examId,r.paper,elective(r),r.max].join('/')).map(([,a])=>{
   const label=family(a[0]);
   const ids=new Set(a.map(r=>r.sid));
   const paired=list.filter(p=>ids.has(p.sid)).map(p=>({...p,internal:p.internal.filter(r=>family(r)===label)}));
   return [bandName,a[0].exam,a[0].level,course(a[0]),a[0].max,users(a),avg(a.map(x=>x.score)),avg(a.map(exact)),subjectTime(paired,label),
   paired.filter(p=>p.internal.length).length,internalSummary(paired)];
  });
 });
 const work=students.flatMap(p=>p.work);
 return <>
 <details open><summary>과목별 공부시간과 성적</summary>
 <Grid header="과목|공부 기록|평균 시간|모의 보유|내신 보유" items={groups(work,family).map(([key,rows])=>{
  const ids=new Set(rows.map(r=>r.sid)),a=students.filter(p=>ids.has(p.sid));
  return [key,ids.size,subjectTime(a,key),a.filter(p=>p.mock.some(r=>family(r)===key)).length,a.filter(p=>p.internal.some(r=>family(r)===key)).length];
 })}/>
 <Grid header="구간|시험|응시 학년|과목|만점|기록자|평균 원점수|평균 등급|동일 과목 공부|내신 동시 보유|동일 교과 내신"
 items={items}/></details>
 </>;
}
function SemesterLines({records}:{records:Fact[]}){
 const series=groups(records,r=>[scheme(r),r.group].join(' · ')).map(([label,a])=>{
  const points=groups(a,r=>[r.year,r.level,r.term].join(' · ')).sort(([x],[y])=>x.localeCompare(y,'ko')).map(([term,x])=>{
   const grades=groups(x,r=>r.sid).map(([,f])=>weighted(f)).filter((n):n is number=>n!=null);
   return {term,value:mean(grades),count:grades.length};
  });
  return {label,points,limit:a[0].scheme==='rank5'?5:9};
 }).filter(s=>s.points.length>=2&&s.points.every(p=>p.count>=minimum));
 return <>{series.map(({label,points,limit})=><figure key={label} style={{margin:0}}>
 <figcaption>{label}</figcaption>
 <svg width="300" height="90" viewBox="0 0 300 90" role="img" aria-label={label+' 학기별 평균 등급 변화'}>
 <polyline fill="none" stroke="currentColor" strokeWidth="2" points={points.map((p,i)=>[10+280*i/(points.length-1),8+74*(p.value-1)/(limit-1)].join(',')).join(' ')}/>
 {points.map((p,i)=><circle key={p.term} cx={10+280*i/(points.length-1)} cy={8+74*(p.value-1)/(limit-1)} r="4" fill="currentColor"><title>{p.term} · {decimal(p.value)} ({p.count}명)</title></circle>)}
 </svg></figure>)}</>;
}
function Terms({students}:{students:Learner[]}){
 const records=students.flatMap(p=>p.internal);
 return <>
 <details open><summary>학교별 내신 분포</summary>
 <Grid header="현재 학교|기록자|체계별 등급대" items={groupBy(students.filter(p=>p.internal.length),p=>String(p.internal[0].school??'학교 미등록')).map(([key,a])=>[key,a.length,distribution(a,true)])}/></details>
 <details open><summary>학기·교과별 변화</summary><SemesterLines records={records}/>
 <Grid header="체계 · 연도 · 학년 · 학기 · 교과|기록자|평균 등급" items={groups(records,r=>[scheme(r),r.year,r.level,r.term,r.group].join(' · ')).sort(([a],[b])=>a.localeCompare(b,'ko')).map(([key,a])=>[key,users(a),avg(groups(a,r=>r.sid).map(([,x])=>weighted(x)))])}/></details>
 </>;
}
function Trend({students}:{students:Learner[]}){
 const pairs=groupBy(changes(students),r=>r.key);
 const points=pairs.filter(([,a])=>a.length>=minimum).map(([id,a])=>({id,label:a[0].label,x:mean(a.map(p=>p.hours)),y:mean(a.map(p=>p.grade)),n:a.length}));
 const xMax=Math.max(1,...points.map(p=>Math.abs(p.x)));
 const yMax=Math.max(1,...points.map(p=>Math.abs(p.y)));
 return <details><summary>응시 전 7일 공부시간과 국영수 등급 변화</summary>
 {points.length>=2&&<figure style={{margin:0}}><figcaption>시험 쌍별 평균 변화 · 오른쪽은 공부시간 증가, 위쪽은 등급 향상</figcaption>
 <svg width="300" height="160" viewBox="0 0 300 160" role="img" aria-label="공부시간과 등급 변화">
 <path d="M 0 80 H 300 M 150 0 V 160" stroke="currentColor" opacity=".35"/>
 {points.map(p=><circle key={p.id} cx={150+140*p.x/xMax} cy={80+70*p.y/yMax} r="4" fill="currentColor">
 <title>{p.label} · {p.n}명 · {decimal(p.x)}시간 · {decimal(p.y)}등급</title></circle>)}
 </svg></figure>}
 <Grid header="연속 두 시험|학생|평균 시간 차이(h)|평균 등급 차이" items={pairs.map(([,a])=>[a[0].label,a.length,avg(a.map(x=>x.hours)),avg(a.map(x=>x.grade))])}/>
 </details>;
}
export function CohortAnalysis({rows,kind,mode,onUniversity}:Props){
 const [today]=useState(()=>new Date(Date.now()+32400000).toISOString().slice(0,10));
 const students=learners(rows,mode,today);
 if(!students.length)return <p>현재 조건에 해당하는 학생이 없습니다.</p>;
 const all=students.length;
 const sets:Group[]=kind==='내신'?schoolBands(students):kind==='모의고사'?mockBands(students):kind==='공부'?
 [...hours.map(h=>band(h*3600000)),band(undefined)].map(label=>[label,students.filter(p=>band(p.month)===label)] as Group).filter(([,a])=>a.length):[];
 return <>
 <h3>전체 {all}명 · 교차 기록</h3>
 <Grid header="유형|학생 수|보유율" items={['공부','모의고사','내신','목표','논술','지원'].filter(k=>k!==kind).map(k=>{
  const n=users(rows.filter(r=>r.kind===k));
  return [k,n+' / '+all,n>=minimum?<span key={k}><meter max={all} value={n}/> {(100*n/all).toFixed(1)}%</span>:'자료 부족'];
 })}/>
 <p>학생별 한 번씩 집계합니다. 5명 미만은 평균과 비율을 숨깁니다. 미기록은 평균에서 제외합니다.</p>
 {kind!=='논술'&&kind!=='지원'&&<>
 <p>조회 기간 내 기록 · 최근 7일과 30일은 오늘까지(KST) · 모의고사는 최근 동일 시험 국영수 세 등급이 모두 있을 때만 평균 · 범위 등급 제외 · 내신은 등급제·교육과정별 학점 또는 단위 가중 평균. 관찰된 차이로 인과관계를 판단할 수 없습니다.</p>
 {sets.length>0&&<><h4>{kind==='공부'?'최근 30일 공부시간':kind+' 평균 등급'} 구간별 비교</h4><Bands sets={sets}/></>}
 <Scores students={students} sets={sets.length?sets:[['전체',students]]}/>
 {kind==='내신'&&<Terms students={students}/>}
 <Trend students={students}/>
 <Universities students={students} kind={kind} onUniversity={onUniversity}/>
 </>}
 </>;
}
