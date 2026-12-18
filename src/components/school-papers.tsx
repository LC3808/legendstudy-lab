"use client";
import {useState,useEffect,useRef,type FormEvent} from "react";
import {getBrowserAuthClient} from "@/lib/browser-auth-client";
import {assertOwner,readMyProfile} from "@/lib/my/data";
import {lookupSchoolName,searchSchools,type SchoolOption} from "@/lib/admin/school";
import {MaterialPdfViewer} from "./materials/pdf-viewer";
import {hashPdf,openPdf} from "@/lib/materials/pdf";

const kinds={print:'유인물·프린트',textbook:'교과서',activity:'학습 활동지',supplement:'부교재',scope:'시험 범위 안내',answer:'정답지'};
type Attachment={file:File;kind:keyof typeof kinds};
type Paper={id:string;missing_page?:boolean;subject:string;exam_name:string;academic_year:number;grade:number;ai_allowed:boolean;material_role:string};
type Job={title:string;subject:string;status:string;questions:string;solutions:string};
export function SchoolPapers({owner}:{owner:string}){
 const client=getBrowserAuthClient()!;
 const [school,choose]=useState<SchoolOption>();
 const [schools,list]=useState<SchoolOption[]>([]);
 const [rows,show]=useState<Paper[]>([]);
 const [jobs,library]=useState<Job[]>([]);
 const [subjectFilter,setFilter]=useState("");
 const [curriculum,setCurriculum]=useState("2022");
 const [catalog,setCatalog]=useState<{name:string;curriculum_version:string|null}[]>([]);
 useEffect(()=>{
   const ctl=new AbortController();
   void (async()=>{
     try {
       const {data}=await client.from("subjects").select("name,curriculum_version").eq("is_active",true).order("sort_order").abortSignal(ctl.signal);
       if(!ctl.signal.aborted && data)setCatalog(data);
     } catch { /* Keep manual entry available when the catalog is offline. */ }
   })();
   return ()=>ctl.abort();
 },[client]);
 const suggestions=(version?:string)=>{
   const seen=new Set<string>();
   return catalog.filter(x=>!version||!x.curriculum_version||x.curriculum_version===version)
    .map(x=>x.name).filter(name=>{
      const key=name.normalize("NFC").toLowerCase().replace(/[\s·ㆍ・]+/g,"").replace(/[Ⅰⅰ]/g,"1").replace(/[Ⅱⅱ]/g,"2");
      if(seen.has(key))return false;
      seen.add(key);return true;
    }).map(name=><option key={name} value={name}/>);
 };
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
  const result=await rpc("school_exam_search",{p_own:own,p_filters:own?{}:{office_code:school!.office,school_code:school!.code,...(subjectFilter.trim()?{subject:subjectFilter.trim()}:{})}});
  show(result);library(own?await rpc("school_exam_library"):[]);
  notice(result.length?"":own?"등록한 자료가 없어요.":subjectFilter.trim()?"해당 과목의 시험지가 없어요.":"첫 시험지를 등록해 주세요.");
 }
 type PdfPart={bucket:string;path:string;sha256:string};
 const [parts,setParts]=useState<PdfPart[]>([]);
 const [preview,setPreview]=useState<{title:string;load:()=>Promise<Uint8Array>}>();
 async function readBlob(bucket:string,path:string,expected?:string){
  await assertOwner(client,owner);
  if(!["school-exam-public","school-exam-private","school-exam-results"].includes(bucket))throw Error();
  const {data,error}=await client.storage.from(bucket).download(path);
  if(error||!data)throw Error();
  if(expected){
   const bytes=await data.arrayBuffer();
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(v=>v.toString(16).padStart(2,"0")).join("");
   if(hash!==expected)throw Error();
  }
  await assertOwner(client,owner);
  return data;
 }
 function view(title:string,bucket:string,path:string,hash?:string){
  setPreview({title,load:async()=>{
   const bytes=new Uint8Array(await (await readBlob(bucket,path,hash)).arrayBuffer());
   await assertOwner(client,owner);
   return bytes;
  }});
 }
 async function download(bucket:string,path:string,label:string,expected?:string){
  const data=await readBlob(bucket,path,expected);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(data);a.download=label;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 const [exam,selectExam]=useState<Paper|null>();
 const [kind,setKind]=useState<keyof typeof kinds>("print");
 const [attached,attach]=useState<Attachment[]>([]);
 async function send(files:File[],metadata:object,role:string){
  if(files.length>40||files.reduce((n,f)=>n+f.size,0)>83886080)throw Error();
  const manifest=[];
  for(const file of files){
   if(!file.size||file.size>20971520)throw Error();
   const bytes=new Uint8Array(await file.arrayBuffer());
   let hash:string,page_count=1;
   if(file.type==="application/pdf"){
    hash=await hashPdf(bytes);
    const doc=await openPdf(bytes);
    page_count=doc.numPages;await doc.destroy();
   }else{
    if(!["image/jpeg","image/png"].includes(file.type))throw Error();
    hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(v=>v.toString(16).padStart(2,"0")).join("");
   }
   manifest.push({hash,size:file.size,mime:file.type,page_count,ordinal:manifest.length});
  }
  if(new Set(manifest.map(x=>x.hash)).size!==files.length||manifest.reduce((n,x)=>n+x.page_count,0)>40)throw Error();
  const payload={p_metadata:metadata,p_role:role,p_files:manifest};
  const fingerprint=JSON.stringify(payload);
  if(retry.current.fingerprint!==fingerprint)retry.current={fingerprint,id:crypto.randomUUID()};
  const p_request=retry.current.id;
  const target=await rpc("school_exam_begin_upload",{p_request,...payload});
  if(!target.complete){
   for(const [i,file] of files.entries()){
    await assertOwner(client,owner);
    const {error}=await client.storage.from("school-exam-private").upload(target.paths[i],file,{upsert:false,contentType:file.type});
    if(error&&String(error.statusCode)!=="409")throw error;
   }
   await rpc("school_exam_finish_upload",{p_request});
  }
  return target.id as string;
 }
 function upload(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const form=e.currentTarget,f=new FormData(form);
  void run(async()=>{
   const file=f.get("file");
   if(!school||!(file instanceof File))throw Error();
   const metadata={school_name:school.name,office_code:school.office,school_code:school.code,academic_year:Number(f.get("year")),grade,semester:Number(f.get("semester")),subject:String(f.get("subject")).trim(),curriculum:f.get("curriculum"),exam_type:f.get("type"),exam_name:f.get("name")};
   const role=String(f.get("role"));
   if(role==="missing_page")await send([file],{...metadata,contribution:"missing_page"},"question");
   else await send([file],metadata,role);
   form.reset();await search(true);notice("시험지를 비공개로 등록했어요.");
  });
 }
 function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  void run(async()=>{
   if(!exam&&!attached.length)return;
   const p_lesson=attached.length?await send(attached.map(x=>x.file),{subject:exam?.subject??data.get("subject"),kinds:attached.map(x=>x.kind)},"lesson"):null;
   await rpc("school_exam_request",{p_id:exam?.id??null,p_lesson,p_count:Number(data.get("count")),p_level:data.get("level"),p_scope:data.get("scope")});
   attach([]);selectExam(undefined);await search(true);notice("응용 문제 요청을 저장했어요.");
  });
 }
 function add(files:FileList|null){
  const next=Array.from(files??[]).map(file=>({kind,file}));
  attach(old=>[...old,...next]);
 }
 if(exam!==undefined)return <section><h3>AI 응용 문제</h3>
 <form onSubmit={create}><fieldset disabled={busy}>
 {exam?<h4>{exam.exam_name} · {exam.subject}</h4>:<select name="subject" aria-label="과목"><option>국어</option><option>영어</option><option>수학</option></select>}
 <h4>수업 자료 추가{exam?" (선택)":""}</h4>
 <p>수업 프린트나 교과서 자료를 추가하면 시험 범위에 더 맞는 문제를 만들 수 있어요.</p>
 <select aria-label="자료 유형" value={kind} onChange={e=>setKind(e.target.value as keyof typeof kinds)}>{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
 <label>사진 촬영<input type="file" capture="environment" accept="image/jpeg,image/png" onChange={e=>{add(e.target.files);e.target.value=""}}/></label>
 <label>파일 추가<input type="file" multiple accept="image/jpeg,image/png,application/pdf" onChange={e=>{add(e.target.files);e.target.value=""}}/></label>
 {attached.map(({file,kind},i)=><p key={i}>{kinds[kind]} · {file.name}
 <button type="button" onClick={()=>attach(old=>old.filter((_,index)=>index!==i))}>첨부 삭제</button></p>)}
 <p>첨부한 자료는 나만 볼 수 있어요.</p>
 <select name="level" aria-label="난이도" defaultValue="standard"><option value="basic">기본</option><option value="standard">실전</option><option value="advanced">심화</option></select>
 <select name="count" aria-label="문항 수" defaultValue="10">{[5,10,20].map(n=><option key={n} value={n}>{n}문항</option>)}</select>
 <input name="scope" maxLength={200} aria-label="시험 범위" placeholder={exam?"원본 시험 전체":"수업 자료 전체"}/>
 <button type="button" onClick={()=>{attach([]);selectExam(undefined);notice("")}}>취소</button>
 <button disabled={!exam&&!attached.length}>응용 문제 요청 저장</button>
 </fieldset></form><p role="status">{message}</p></section>;
 if(preview)return <section>
 <button onClick={()=>{setPreview(undefined);setParts([])}}>목록으로</button>
 <h3>{preview.title}</h3>
 {parts.length>1&&parts.map((f,i)=><button key={i} onClick={()=>view(preview.title,f.bucket,f.path,f.sha256)}>파일 {i+1}</button>)}
 <MaterialPdfViewer load={preview.load} positionKey="school-paper-position"/>
 </section>;
 return <section><h3>학교별 기출문제</h3>
 <fieldset disabled={busy}>
 <form onSubmit={e=>{e.preventDefault();const q=String(new FormData(e.currentTarget).get("q"));void run(async()=>list(await searchSchools(q)));}}>
 <input required name="q" placeholder="학교 이름" aria-label="학교 이름"/><button>학교 찾기</button></form>
 {schools.map(s=><button key={s.office+s.code} onClick={()=>{choose(s);list([]);show([]);library([]);}}>{s.name} {s.address}</button>)}
 <input aria-label="과목 검색" list="exam-filters" placeholder="전체 과목 · 과목명 검색" value={subjectFilter}
 onChange={e=>{setFilter(e.target.value);show([]);library([]);notice("");}}
 onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing&&school)void run(()=>search());}}/>
 <datalist id="exam-filters">{suggestions()}</datalist>
 <div className="button-row"><button disabled={!school} onClick={()=>void run(()=>search())}>{school?.name} 기출문제</button>
 <button onClick={()=>void run(()=>search(true))}>나의 자료 · 응용 문제</button></div>
 <button onClick={()=>{notice("");selectExam(null)}}>수업 자료로 응용 문제 만들기</button>
 {rows.map(r=><article key={r.id}><h4>{r.material_role!=="lesson"&&<>{r.academic_year}년 {r.grade}학년 </>}{r.subject} · {r.exam_name}{r.missing_page?" · 누락 페이지":r.material_role==="answer"?" · 정답지":""}</h4>
 <button onClick={()=>void run(async()=>{
  const files=await rpc("school_exam_files",{p_id:r.id});
  const pdfs=files.filter((f:{mime:string})=>f.mime==="application/pdf");
  const pdf=pdfs[0];
  if(!pdf){notice("정리본 PDF가 아직 없어요.");return;}
  setParts(pdfs);
  view(r.exam_name,pdf.bucket,pdf.path,pdf.sha256);
 })}>{r.material_role==="lesson"?"자료 보기":"시험지 보기"}</button>
 <button onClick={()=>void run(async()=>{const files=await rpc("school_exam_files",{p_id:r.id});for(const [i,f] of files.entries())await download(f.bucket,f.path,"시험자료-"+(i+1)+(f.mime==="application/pdf"?".pdf":f.mime==="image/png"?".png":".jpg"),f.sha256);})}>다운로드</button>
 {r.ai_allowed&&r.material_role==="question"&&/^(공통)?(국어|영어|수학)[ⅠⅡ12]?$/.test(r.subject.replace(/\s/g,""))&&<button onClick={()=>{notice("");selectExam(r)}}>응용 문제 만들기</button>}</article>)}
 {jobs.map((j,i)=><article key={i}>{j.title} · {j.subject}
 {j.status==="ready"?<>{[j.questions,j.solutions].map((path,k)=><span key={k}><button onClick={()=>view(k?"정답·해설":"문제지","school-exam-results",path)}>{k?"정답·해설":"문제지"}</button><button onClick={()=>void run(()=>download("school-exam-results",path,k?"정답해설.pdf":"문제지.pdf"))}>{k?"정답·해설 다운로드":"문제지 다운로드"}</button></span>)}</>:" 생성 대기"}</article>)}
 {school&&<details><summary>시험지 등록</summary><form onSubmit={upload}>
 <input type="file" accept="application/pdf" name="file" required/>
 <p>{school.name}</p>
 <input aria-label="학년도" type="number" name="year" min="2000" max="2200" defaultValue={new Date().getFullYear()} required/>
 <select aria-label="학년" value={grade} onChange={e=>setGrade(Number(e.target.value))}>{[1,2,3].map(n=><option key={n} value={n}>{n}학년</option>)}</select>
 <select name="semester" aria-label="학기" defaultValue={new Date().getMonth()>=7?2:1}><option value="1">1학기</option><option value="2">2학기</option></select>
 <select name="curriculum" aria-label="교육과정" value={curriculum} onChange={e=>setCurriculum(e.target.value)}><option>2022</option><option>2015</option></select>
 <select name="type" aria-label="시험 유형"><option value="midterm">중간고사</option><option value="final">기말고사</option></select>
 <input name="subject" required maxLength={100} list="paper-subjects" aria-label="등록 과목" placeholder="과목 검색 또는 직접 입력"/><datalist id="paper-subjects">{suggestions(curriculum)}</datalist><input name="name" required placeholder="시험명"/>
 <select name="role" aria-label="자료 유형"><option value="question">문제지</option><option value="missing_page">누락 페이지</option><option value="answer">정답지</option></select>
 <button>비공개 등록</button></form></details>}
 </fieldset><p role="status">{message}</p></section>;
}
