"use client";
import {useState,useEffect,useRef,type FormEvent} from "react";
import {getBrowserAuthClient} from "@/lib/browser-auth-client";
import {assertOwner,readMyProfile} from "@/lib/my/data";
import {lookupSchoolName,searchSchools,type SchoolOption} from "@/lib/admin/school";
import {hashPdf,openPdf} from "@/lib/materials/pdf";

type Paper={id:string;subject:string;exam_name:string;academic_year:number;grade:number;ai_allowed:boolean;material_role:string};
type Job={title:string;subject:string;status:string;questions:string;solutions:string};
export function SchoolPapers({owner}:{owner:string}){
 const client=getBrowserAuthClient()!;
 const [school,choose]=useState<SchoolOption>();
 const [schools,list]=useState<SchoolOption[]>([]);
 const [rows,show]=useState<Paper[]>([]);
 const [jobs,library]=useState<Job[]>([]);
 const [grade,setGrade]=useState(1);
 const [message,notice]=useState("");
 const [busy,setBusy]=useState(false);
 const retry=useRef({fingerprint:"",id:""});
 useEffect(()=>{
  const ctl=new AbortController();
  void (async()=>{
   const p=await readMyProfile(client,owner);
   if(!p.neis_office_code||!p.neis_school_code)return;
   const office=p.neis_office_code,code=p.neis_school_code;
   const name=await lookupSchoolName(office,code,ctl.signal);
   if(name&&!ctl.signal.aborted){choose({office,code,name,address:""});setGrade(p.grade_level||1);}
  })().catch(()=>{});
  return ()=>ctl.abort();
 },[client,owner]);
 async function run(fn:()=>Promise<void>){
  if(busy)return;
  setBusy(true);notice("");
  try{await assertOwner(client,owner);await fn();}
  catch{notice("처리하지 못했어요. 학교와 파일을 확인해 주세요.");}
  finally{setBusy(false);}
 }
 async function rpc(name:string,params={}){
  await assertOwner(client,owner);
  const result=await client.rpc(name,params);
  await assertOwner(client,owner);
  if(result.error)throw result.error;
  return result.data;
 }
 async function search(own=false){
  if(!own&&!school)return;
  const result=await rpc("school_exam_search",{p_own:own,p_filters:own?{}:{office_code:school!.office,school_code:school!.code}});
  show(result);library(own?await rpc("school_exam_library"):[]);
  notice(result.length?"":own?"등록한 자료가 없어요.":"첫 시험지를 등록해 주세요.");
 }
 async function download(bucket:string,path:string,label:string,expected?:string){
  if(!["school-exam-public","school-exam-private","school-exam-results"].includes(bucket))throw Error();
  const {data,error}=await client.storage.from(bucket).download(path);
  if(error||!data)throw Error();
  if(expected){
   const bytes=await data.arrayBuffer();
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(v=>v.toString(16).padStart(2,"0")).join("");
   if(hash!==expected)throw Error();
  }
  await assertOwner(client,owner);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(data);a.download=label;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function upload(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const form=e.currentTarget,f=new FormData(form);
  void run(async()=>{
   const file=f.get("file");
   if(!school||!(file instanceof File)||file.size>20971520)throw Error();
   const bytes=new Uint8Array(await file.arrayBuffer());
   const hash=await hashPdf(bytes);
   const doc=await openPdf(bytes);
   const page_count=doc.numPages;
   await doc.destroy();
   if(page_count>40)throw Error();
   const metadata={school_name:school.name,office_code:school.office,school_code:school.code,academic_year:Number(f.get("year")),grade,semester:Number(f.get("semester")),subject:String(f.get("subject")).trim(),curriculum:f.get("curriculum"),exam_type:f.get("type"),exam_name:f.get("name")};
   const payload={p_metadata:metadata,p_role:f.get("role"),p_files:[{hash,size:file.size,mime:"application/pdf",page_count,ordinal:0}]};
   const fingerprint=JSON.stringify(payload);
   if(retry.current.fingerprint!==fingerprint)retry.current={fingerprint,id:crypto.randomUUID()};
   const p_request=retry.current.id;
   const target=await rpc("school_exam_begin_upload",{p_request,...payload});
   if(!target.complete){
    const {error}=await client.storage.from("school-exam-private").upload(target.paths[0],file,{upsert:false,contentType:"application/pdf"});
    if(error&&String(error.statusCode)!=="409")throw error;
    await rpc("school_exam_finish_upload",{p_request});
   }
   form.reset();await search(true);notice("시험지를 비공개로 등록했어요.");
  });
 }
 return <section><h3>학교별 기출문제</h3>
 <fieldset disabled={busy}>
 <form onSubmit={e=>{e.preventDefault();const q=String(new FormData(e.currentTarget).get("q"));void run(async()=>list(await searchSchools(q)));}}>
 <input required name="q" placeholder="학교 이름" aria-label="학교 이름"/><button>학교 찾기</button></form>
 {schools.map(s=><button key={s.office+s.code} onClick={()=>{choose(s);list([]);show([]);library([]);}}>{s.name} {s.address}</button>)}
 <div className="button-row"><button disabled={!school} onClick={()=>void run(()=>search())}>{school?.name} 기출문제</button>
 <button onClick={()=>void run(()=>search(true))}>나의 자료 · 응용 문제</button></div>
 {rows.map(r=><article key={r.id}><h4>{r.academic_year}년 {r.grade}학년 {r.subject} · {r.exam_name}</h4>
 <button onClick={()=>void run(async()=>{const files=await rpc("school_exam_files",{p_id:r.id});for(const [i,f] of files.entries())await download(f.bucket,f.path,"시험자료-"+(i+1)+(f.mime==="application/pdf"?".pdf":f.mime==="image/png"?".png":".jpg"),f.sha256);})}>자료 다운로드</button>
 {r.ai_allowed&&r.material_role==="question"&&<button onClick={()=>void run(async()=>{await rpc("school_exam_request",{p_id:r.id,p_count:10,p_level:"standard",p_scope:""});await search(true);})}>실전 10문항 요청 저장</button>}</article>)}
 {jobs.map((j,i)=><article key={i}>{j.title} · {j.subject}
 {j.status==="ready"?<>{[j.questions,j.solutions].map((path,k)=><button key={k} onClick={()=>void run(()=>download("school-exam-results",path,k?"정답해설.pdf":"문제지.pdf"))}>{k?"정답·해설":"문제지"}</button>)}</>:" 생성 대기"}</article>)}
 {school&&<details><summary>시험지 등록</summary><form onSubmit={upload}>
 <input type="file" accept="application/pdf" name="file" required/>
 <p>{school.name}</p>
 <input aria-label="학년도" type="number" name="year" min="2000" max="2200" defaultValue={new Date().getFullYear()} required/>
 <select aria-label="학년" value={grade} onChange={e=>setGrade(Number(e.target.value))}>{[1,2,3].map(n=><option key={n} value={n}>{n}학년</option>)}</select>
 <select name="semester" aria-label="학기" defaultValue={new Date().getMonth()>=7?2:1}><option value="1">1학기</option><option value="2">2학기</option></select>
 <select name="curriculum" aria-label="교육과정"><option>2022</option><option>2015</option></select>
 <select name="type" aria-label="시험 유형"><option value="midterm">중간고사</option><option value="final">기말고사</option></select>
 <input name="subject" required placeholder="과목"/><input name="name" required placeholder="시험명"/>
 <select name="role" aria-label="자료 유형"><option value="question">문제지</option><option value="answer">정답지</option></select>
 <button>비공개 등록</button></form></details>}
 </fieldset><p role="status">{message}</p></section>;
}
