import {observe} from "./analysis-evidence";
import type {Report,Change} from './evaluation-report';
export type GrowthPoint={university?:string;exam?:string;rewrite?:boolean;report:Report;runId:string;at:string;label:string};
export type GrowthSeries={id:string;at:string;title:string;points:GrowthPoint[];changes:Change[];strengths:Report['strengths'];weaknesses:Report['weaknesses']};
/** Exact exam/question/version identity only; no score averaging or inferred Math scores. */
export function growthHistory(entries:{run:Record<string,unknown>;reports:Report[];title:(id:string,index:number)=>string}[]):GrowthSeries[]{
 const groups=new Map<string,GrowthPoint[]>(),titles=new Map<string,string>();
 for(const {run,reports,title} of entries.sort((a,b)=>String(a.run.created_at).localeCompare(String(b.run.created_at))||String(a.run.id).localeCompare(String(b.run.id)))){
  reports.forEach((report,index)=>{
   const valid=report.pins.length>0&&report.pins.every(Boolean);
   const key=valid?JSON.stringify([run.exam_id,...report.pins]):report.id;
   const points=groups.get(key)??[];
   if(points.some(p=>p.report.id===report.id))return;
   points.push({university:typeof run.university==='string'?run.university.trim():undefined,exam:typeof run.exam_id==='string'?run.exam_id:undefined,rewrite:!!run.parent_id,report,runId:String(run.id),at:String(run.created_at),label:run.parent_id?'무료 재첨삭':points.length?'새 답안 첨삭':'최초 첨삭'});
   groups.set(key,points);titles.set(key,title(report.id,index));
  });
 }
 return [...groups.entries()].map(([key,points])=>{
  const first=points[0].report,last=points.at(-1)!.report;
  const changes:Change[]=points.length<2?[]:last.rubric.flatMap(a=>{const b=first.rubric.find(b=>b.id===a.id&&b.name===a.name);return b?[{id:a.id,name:a.name,before:b,after:a,direction:a.stars===null||b.stars===null?'UNAVAILABLE':a.stars>b.stars?'IMPROVED':a.stars<b.stars?'DECLINED':'UNCHANGED'}]:[];});
  return {id:last.id,at:points.at(-1)!.at,title:titles.get(key)!,points,changes,strengths:last.strengths,weaknesses:last.weaknesses};
 }).sort((a,b)=>a.at.localeCompare(b.at));
}
/** Missing, duplicate or renamed criteria are gaps, never interpolated. */
export function criterionValues(points:GrowthPoint[],id:string,name:string){return points.map(p=>{const matches=p.report.rubric.filter(c=>c.id===id);return matches.length===1&&matches[0].name===name?matches[0].stars:null;});}
export function resultHref(point:GrowthPoint){return '/my/essays/result/?source=exam&id='+encodeURIComponent(point.runId);}

export function universityProgress(series:GrowthSeries[],cutoff:number){
 const groups=new Map<string,{runs:Set<string>;completed:Set<string>;rewritten:Set<string>}>();
 for(const {points} of series)for(const {university,exam,rewrite,report,at,runId} of points){
  if(!university||!exam||!(Date.parse(at)>=cutoff)||!report.id.startsWith(runId+'/'))continue;
  const question=report.id.slice(runId.length+1);
  if(!question||question.includes('/'))continue;
  const key=exam+'/'+question;
  const g=groups.get(university)??{runs:new Set<string>(),completed:new Set<string>(),rewritten:new Set<string>()};
  g.runs.add(runId);
  g.completed.add(key);
  if(rewrite)g.rewritten.add(key);
  groups.set(university,g);
 }
 return [...groups].map(([name,g])=>({name,completed:observe("E5",g.completed.size,cutoff?String(cutoff)+" 이후":"조회된 완료 기록",[...g.runs].map(id=>[id,null]),{samples:g.completed.size,partial:true}).value,rewritten:g.rewritten.size}));
}
