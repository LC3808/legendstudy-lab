import {useEffect, useState} from "react";
import type {API} from "../labs/core";
import {lowerGrade, partValue, type Part, admissionAction, type Rule, type Sitting, type Values} from "./score-data";
import type {Goal} from "./model";
import {Source} from "./shared";

type Point = {time:string;period:string;score?:number;maximum?:number;state:string;delta?:number;minimum:string;refreshed:boolean;series:Point[];parts?:Part[]};
type Item = {title:string;goal_id:string;rule_id:string;pending:boolean;pending_reason?:string;latest?:Point};
type Catalog = {schools?:{id:string;name:string}[]; items?:{year:string;unit:string;track:string;campus:string;places?:number;phase:string;basis:string;summary:string;url?:string}[]};

const pendingMessages:Record<string,string>={
  input:"부족한 성적이나 반영 조건을 추가해 주세요.",
  official:"공식 산출 기준을 확인하고 있어요.",
  grades_changed:"성적이 변경됐어요. 최신 성적으로 다시 계산해 주세요.",
  rule_changed:"대학의 반영 기준이 변경됐어요. 전형을 다시 선택해 주세요.",
  temporary:"일시적으로 계산하지 못했어요. 다시 시도해 주세요.",
  internal:"계산을 마치지 못했어요. 잠시 후 다시 시도해 주세요.",
};
const pendingMessage=(reason?:string)=>pendingMessages[reason??""]??"재계산 대기 · LAB 성적과 반영 조건을 확인하세요.";
const changed="admission-progress";
const progress=<T,>(api:API,p_request:object)=>api.rpc<T>("admissions_progress",{p_request});
export function Recent({api,compact,goalIds}:{api:API;compact?:boolean;goalIds?:string[]}){
  const [items,set]=useState<Item[]>([]);
  const [error,fail]=useState(false);
  useEffect(()=>{
    let serial=0;
    async function reload(){
      const id=++serial;
      try{
        const {items}=await progress<{items:Item[]}>(api,{action:"recent"});
        if(id!==serial)return;
        if(items?.some(i=>i.latest?.refreshed))admissionAction("refresh");
        set([...(items??[])].sort((a,b)=>(b.latest?.time??"").localeCompare(a.latest?.time??"")));fail(false);
      }catch{if(serial===id){set([]);fail(true);}}
    }
    void reload();
    window.addEventListener(changed,reload);window.addEventListener("focus",reload);
    return ()=>{serial++;window.removeEventListener(changed,reload);window.removeEventListener("focus",reload);};
  },[api]);
  const visible=items.filter(i=>!goalIds||goalIds.includes(i.goal_id));
  if(error)return <button onClick={()=>window.dispatchEvent(new Event(changed))}>최근 환산 결과 다시 불러오기</button>;
  return <>{(compact?visible.slice(0,1):visible).map(({title,goal_id,rule_id,pending_reason,latest:a})=>
    <section className="sd-report" key={goal_id+rule_id}>
     <h3>{title}</h3>
     {!a?<><p>{pendingMessage(pending_reason)}</p>
      {["temporary","internal","grades_changed"].includes(pending_reason??"")&&<button onClick={()=>window.dispatchEvent(new Event(changed))}>다시 계산</button>}</>:<>
       {a.score!=null?<b>{a.score}{a.maximum!=null?" / "+a.maximum:""}점 {a.state==="partial"&&" · 부분 환산"}</b>:
         a.parts?.slice(0,2).map(p=><p key={p.label}>{p.label} {partValue(p)}</p>)}
       {a.score==null&&a.parts?.slice(0,2).some(lowerGrade)&&<p>등급은 숫자가 작을수록 좋아요.</p>}
       {a.delta!=null&&<strong> · 이전 대비 {a.delta>0?"+":""}{a.delta}점</strong>}
       {a.minimum!=="none"&&<p>수능 최저 {a.minimum==="met"?"충족":a.minimum==="unmet"?"미충족":"확인 필요"}</p>}
       <p>{a.period} · {a.time.slice(0,10)}</p>
       {!compact&&a.series.length>1&&<details><summary>같은 산식으로 본 변화</summary>
         {a.series.map(p=><p key={p.time}>{p.time.slice(0,10)} · {p.period} · {p.score}점
          {p.score!=null&&p.score>=0&&!!p.maximum&&p.maximum>0&&<progress aria-label={p.period} max={p.maximum} value={Math.min(p.score,p.maximum)}/>}</p>)}</details>}
     </>}
     {compact?<a href="/admissions/my/" onClick={()=>admissionAction("home")}>나의 입시에서 변화 보기 →</a>:<button onClick={async()=>{
       if(!confirm("이 목표의 환산 이력을 지울까요? 원래 성적과 목표는 유지돼요."))return;
       try{await progress(api,{action:"forget",goal_id,rule_id});window.dispatchEvent(new Event(changed));}
       catch{fail(true);}
     }}>홈 연결 해제 및 이력 삭제</button>}
    </section>)}
    {error&&<p role="alert">다시 시도해 주세요.</p>}</>;
}
export function Follow({api,goal,rule,values,sitting,exam,prior}:{prior?:Record<string,number>;api:API;goal:Goal;rule:Rule;values:Values;sitting?:Sitting;exam?:string}){
 const [verified,confirm]=useState(false),[share,setShare]=useState(false);
 const marks=Object.fromEntries(Object.entries(values).filter(([key])=>"ko math inq1 inq2 ko_max math_max inq1_max inq2_max math_kind inq1_kind inq2_kind type1 type2".split(" ").includes(key)));
 const canShare=!!prior && rule.fields.some(f=>f.key in marks && /^(국어|수학|탐구 [12]|통합사회|통합과학) (표준점수|백분위)$/.test(f.label));
 const hasMarks=Object.keys(marks).length>0;
 const [message,show]=useState(""), [busy,wait]=useState(false);
 if(!goal.id||!goal.track_ids||rule.mode==="indicator"||rule.mode==="information")return null;
 return <div className="sd-report"><h4>이 목표의 변화 기록</h4>
 <p>저장된 LAB 성적과 확인한 출결·봉사 조건으로 다시 계산해요. 가정값과 임시 성적은 제외돼요.</p>
 {rule.phase==="정시" && hasMarks && (sitting?<label><input type="checkbox" disabled={busy} checked={verified} onChange={e=>confirm(e.target.checked)}/>{exam} 성적표와 일치해요. 직접 보충한 점수와 과목 조건을 이 목표에 저장해요.</label>
 :<p>보충 점수를 저장하려면 수능 LAB의 가장 최근 시험을 선택하세요.</p>)}
 {verified && canShare && <label><input type="checkbox" disabled={busy} checked={share} onChange={e=>setShare(e.target.checked)}/>
 같은 시험의 공통 성적을 다른 대학에도 사용</label>}
 {verified && canShare && <p>같은 학년도와 점수 기준만 함께 갱신해요. 이 대학의 가산점과 선택 조건은 제외해요.</p>}
 <button disabled={busy} onClick={async()=>{
   wait(true);
   try{
    const inputs=Object.fromEntries(Object.entries(values).filter(([key])=>rule.school && ["confirmed","semester","absences","late","service","standard_units","early","missed",...(["d5region-school","d6school","d6focus"].includes(rule.mode??"")?["department"]:[])].includes(key)));
    const {items}=await progress<{items:Item[]}>(api,{action:"follow",goal_id:goal.id,goal_revision:goal.revision,
     rule_id:rule.id,revision:rule.revision,confirmed:true,inputs,...(sitting&&verified?{supplement:{sitting,marks,verified,...(canShare&&share?{share:true,prior}:{})}}:{})});
    show(items[0]?.pending?"연결했어요. "+pendingMessage(items[0]?.pending_reason):"나의 입시에 연결했어요.");
    window.dispatchEvent(new Event(changed));
   }catch{show("시험이나 목표가 변경됐을 수 있어요. 성적을 다시 선택하고 적용 조건을 확인하세요.");}
   finally{wait(false);}
 }}>{verified?"보충 성적 저장 후 연결":"조건 확인 후 나의 입시에 연결"}</button>
 <p role="status">{message}</p></div>;
}
export function Official({api,historyId}:{api:API;historyId?:string}){
 const [open,toggle]=useState(!!historyId),[uid,select]=useState(historyId??""),[part,tab]=useState(historyId?"history":"plan");
 const [query,search]=useState(""),[skip,page]=useState(0),[data,set]=useState<Catalog>(),[failed,fail]=useState(false);
 const key=JSON.stringify({action:"catalog",university_id:uid||undefined,query,part,skip});
 useEffect(()=>{
   if(!open)return;
   let alive=true;
   const timer=setTimeout(()=>progress<Catalog>(api,JSON.parse(key)).then(result=>{if(alive)set(result);})
     .catch(()=>{if(alive)fail(true);}),200);
   return ()=>{alive=false;clearTimeout(timer);};
 },[key,api,open]);
 function reset(){set(undefined);fail(false);page(0);}
 const body=<>
 {uid?<>{!historyId&&<><button onClick={()=>{reset();select("");search("");}}>대학 바꾸기</button>
 <label>자료 구분<select value={part} onChange={e=>{reset();tab(e.target.value);}}>
 <option value="plan">모집인원</option><option value="ratios">반영비율</option><option value="history">공식 입결</option></select></label></>}
 {historyId&&!!data?.items?.length&&<p>공식 입결 조회만 가능</p>}
 <p>{part==="history"?"공식 발표 당시의 모집단위와 전형별 수치예요.":"2028학년도 시행계획 · 바뀔 수 있어요. 비율만으로 점수를 계산하지 않아요."}</p>
 <label>학과 또는 전형<input type="search" maxLength={60} value={query} onChange={e=>{reset();search(e.target.value);}}/></label>
 {data?.items?.slice(0,20).map((r,i)=><div className="sd-report" key={i}><b>{[r.year,r.campus,r.unit].filter(Boolean).join(" · ")}</b><p>{r.phase} {r.track}</p>
 <p>{r.places!=null&&r.places+"명"} {r.basis} {r.summary}</p>
 {r.url&&<Source title="공식 자료 확인" url={r.url}/>}</div>)}
 {data?.items?.length===0&&<p>{historyId&&!query&&!skip?"이 대학의 공식 입결 자료가 없어요.":"확인된 자료가 없어요."}</p>}
 {skip>0&&<button onClick={()=>{reset();page(skip-20);}}>이전</button>}
 {(data?.items?.length??0)>20&&<button onClick={()=>{reset();page(skip+20);}}>다음</button>}</>:
 <label>대학 선택<select value={uid} onChange={e=>{reset();select(e.target.value);}}>
 <option value="">대학을 선택하세요</option>{data?.schools?.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
 {failed?<p role="alert">다시 열어 주세요.</p>:!data&&<p>자료를 찾고 있어요.</p>}</>;
 return historyId?body:<details onToggle={e=>{reset();toggle(e.currentTarget.open);}}><summary>공식 모집인원 · 반영비율 · 입결</summary>{body}</details>;
}
