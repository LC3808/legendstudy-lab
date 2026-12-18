import {duration,groups,selectAttempts,type Fact} from './academic';

export const minimum=5;
export const hours=[0,10,30,60,100,150];
export const core=['국어','영어','수학'];
export const subjects=[...core,'사회','과학'];

export function family(r:Fact){
 const name=String(r.group||r.subject||'미지정');
 return subjects.find(s=>name===s || name.startsWith(s+' ') || name.startsWith(s+'('))
  ?? (/^(물리|화학|지구과학|생명과학|과학탐구|통합과학)/.test(name)?'과학':
      /^(정치|경제|지리|세계지리|한국지리|사회탐구|통합사회|윤리|생활과|동아시아사|세계사|사회·?문화)/.test(name)?'사회':name);
}
export const exact=(r:Fact)=>Number(r.grade)>0 && (!r.worst || Number(r.worst)===Number(r.grade)) ? Number(r.grade):undefined;
export function weighted(rows:Fact[]){
 const ranked=rows.filter(r=>exact(r)!=null&&Number(r.credits)>0&&['rank5','rank9'].includes(String(r.scheme)));
 if(!ranked.length || new Set(ranked.map(scheme)).size!==1)return;
 return ranked.reduce((sum,r)=>sum+Number(r.grade)*Number(r.credits),0)/ranked.reduce((sum,r)=>sum+Number(r.credits),0);
}
export const scheme=(r:Fact)=>[r.scheme==='rank5'?'5등급제':r.scheme==='rank9'?'9등급제':'기타',r.curriculum??'과정 미등록'].join(' · ');
export const latest=(rows:Fact[])=>[...rows].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
export const mean=(numbers:number[])=>numbers.reduce((sum,v)=>sum+v,0)/numbers.length;
export function mockAverage(rows:Fact[]){
 const grades=core.map(s=>latest(rows.filter(r=>family(r)===s))).map(r=>r&&exact(r));
 if(!rows[0]?.examId || new Set(rows.map(r=>r.examId)).size!==1 || grades.some(g=>g==null))return;
 return mean(grades as number[]);
}
export const windowStart=(end:string,days:number)=>new Date(Date.parse(end)-(days-1)*86400000).toISOString().slice(0,10);
export function study(rows:Fact[],end?:string,days=30){
 const selected=end?rows.filter(r=>r.date<=end && r.date>=windowStart(end,days)):rows;
 return selected.length?duration(selected):undefined;
}
export function band(ms:number|undefined){
 if(ms==null)return '미기록';
 const index=hours.findLastIndex(n=>ms>=n*3600000);
 return [hours[index]+'시간 이상',hours[index+1]&&hours[index+1]+'시간 미만'].filter(Boolean).join(' ');
}
export function learners(rows:Fact[],mode:string,today:string){
 return groups(rows,r=>r.sid).map(([sid,all])=>{
  const only=(kind:string)=>all.filter(r=>r.kind===kind);
  const work=only('공부'), attempts=only('모의고사'), target=only('목표'), internal=only('내신');
  const exam=latest(attempts);
  const mock=selectAttempts(attempts,mode);
  const recent=mock.filter(r=>exam?.examId && r.examId===exam.examId);
  const average=mockAverage(recent);
  return {sid,all,work,mock,target,internal,exam,average,ms:study(work),week:study(work,today,7),month:study(work,today)};
 });
}
export type Learner=ReturnType<typeof learners>[number];
export function goals(students:Learner[],division=false){
 const map=new Map<string,Set<Learner>>();
 for(const s of students)for(const r of s.target){
  if(!r.university || (division&&!r.division))continue;
  const key=division?[r.university,r.division].join(' · '):String(r.university);
  if(!map.has(key))map.set(key,new Set());
  map.get(key)!.add(s);
 }
 return [...map].map(([k,set])=>({k,list:[...set]})).sort((a,b)=>b.list.length-a.list.length||a.k.localeCompare(b.k,'ko'));
}
export function changes(s:Learner[]){
 const pairs=[];
 for(const student of s){
  const exams=groups(student.mock.filter(r=>r.examId!=null),r=>String(r.examId))
   .map(([id,rows])=>({id,at:latest(rows),grade:mockAverage(rows)}))
   .filter(e=>e.grade!=null).sort((a,b)=>Date.parse(b.at.at)-Date.parse(a.at.at));
  const [last,prior]=exams;
  if(!prior||last.at.level!==prior.at.level||last.at.date===prior.at.date)continue;
  const before=(r:Fact)=>study(student.work,windowStart(r.date,2),7);
  const a=before(prior.at),b=before(last.at);
  if(a==null||b==null)continue;
  pairs.push({key:prior.id+'/'+last.id,label:prior.at.exam+' → '+last.at.exam,hours:(b-a)/3600000,grade:last.grade!-prior.grade!});
 }
 return pairs;
}
