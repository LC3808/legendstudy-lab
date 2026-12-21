"use client";

import {SchoolPapers} from "./school-papers";
import { useEffect, useState, type FormEvent } from "react";
import { getBrowserAuthClient } from "@/lib/browser-auth-client";

type Row = {
  id: string;
  revision: number;
  context: { grade: number; academic_year: number; semester: number };
  values: { subject_name: string; scheme: string; rank_grade?: number };
};

export function InternalGrades() {
  const [owner, setOwner] = useState<string>();
  useEffect(() => {
    const client = getBrowserAuthClient();
    const auth = client?.auth.onAuthStateChange((_, session) => setOwner(session?.user.id ?? ""));
    return () => auth?.data.subscription.unsubscribe();
  }, []);
  if (owner === undefined) return null;
  if (!owner) return <p>내신 성적을 관리하려면 로그인해 주세요.</p>;
  return <GradeEditor key={owner} owner={owner} />;
}

function GradeEditor({owner}: {owner: string}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [editing, edit] = useState<Row>();
  const [busy, setBusy] = useState(true);
  const [message, report] = useState("");
  const [papers,setPapers]=useState(false);
  const [ready, enable] = useState(false);
  const client = getBrowserAuthClient()!;
  useEffect(() => {
    let active = true;
    void (async () => {
      const caps = await client.rpc("internal_lab_capabilities");
      if (!active || !caps.data?.grades) return;
      setPapers(caps.data.school_exams===true);
      const result = await client.rpc("internal_grade_list");
      if (!active) return;
      if (result.error) {report("성적을 불러오지 못했어요.");return;}
      setRows(result.data);
      enable(true);
      setBusy(false);
    })();
    return () => { active = false; };
  }, [client, owner]);

  async function change(remove: boolean, form?: FormData) {
    if (busy || (remove && !window.confirm("이 과목 기록을 삭제할까요?"))) return;
    setBusy(true);
    report("");
    const row = editing;
    try {
      const params = {p_id:row?.id ?? crypto.randomUUID(), p_expected:row?.revision ?? 0,p_request:crypto.randomUUID()};
      const current = async () => (await client.auth.getSession()).data.session?.user.id === owner;
      if (!(await current())) return;
      if (!remove && form) {
        const year = Number(form.get("year"));
        const grade = Number(form.get("grade"));
        const entry = Number(form.get("entry"));
        const rank = Number(form.get("rank"));
        const nine = row ? row.values.scheme === "rank9" : entry < 2025;
        if (!nine && rank > 5) { report("5등급제는 1~5등급을 입력해 주세요."); return; }
        let context = row?.context;
        if (!context) {
          const {data} = await client.from("profiles").select("neis_office_code,neis_school_code").eq("id",owner).maybeSingle();
          if (!data?.neis_office_code || !data.neis_school_code) { report("MY에서 학교를 먼저 선택해 주세요.");return; }
          if (!(await current())) return;
          context = {...{entry_year:entry,curriculum:nine?"2015":"2022",school_office:data.neis_office_code,school_code:data.neis_school_code},academic_year:year,grade,semester:Number(form.get("term"))};
        }
        const values = row ? {...row.values,rank_grade:rank} : {
          subject_name:String(form.get("subject")).trim(),subject_group:String(form.get("group")).trim(),
          scheme:nine?"rank9":"rank5",rank_grade:rank,[nine?"units":"credits"]:Number(form.get("credits"))
        };
        const {error} = await client.rpc("internal_grade_save",{...params,p_context:context,p_values:values});
        if (error) throw error;
      } else if (remove && row) {
        const {error} = await client.rpc("internal_grade_remove",params);
        if (error) throw error;
      } else return;
      if (!(await current())) return;
      edit(undefined);
      const result = await client.rpc("internal_grade_list");
      if (result.error) {enable(false);report("저장한 목록을 새로고침해 주세요.");return;}
      setRows(result.data);
      report(remove?"삭제했어요.":"저장했어요.");
    } catch { report("변경하지 못했어요. 입력값과 최신 성적을 확인해 주세요."); }
    finally { setBusy(false); }
  }
  if (!ready) return <p role="status">{message || "서비스 준비 중"}</p>;
  return <div style={{textAlign:"left",maxWidth:600,margin:"auto"}}>
    <h2>내신 성적</h2>
    {rows.map(r => <p key={r.id}>{r.context.academic_year}년 {r.context.grade}학년 {r.context.semester}학기 · {r.values.subject_name} {r.values.rank_grade && r.values.rank_grade+"등급"}{" "}
      {["rank5","rank9"].includes(r.values.scheme) && <button type="button" className="button" disabled={busy} onClick={()=>edit(r)}>수정</button>}</p>)}
    <form key={editing?.id ?? rows.length} onSubmit={(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();void change(false,new FormData(e.currentTarget));}}>
      <fieldset disabled={busy} style={{display:"grid",gap:12,padding:16}}>
        <legend>{editing?.values.subject_name ?? "과목 추가"}</legend>
        {!editing && <>
          <label>입학 연도 <input name="entry" type="number" min="2018" max="2200" required /></label>
          <label>성적 연도 <input name="year" type="number" min="2018" max="2200" required /></label>
          <label>학년 <input name="grade" type="number" min="1" max="3" required /></label>
          <label>학기 <input name="term" type="number" min="1" max="2" required /></label>
          <label>교과 <input name="group" required /></label>
          <label>과목 <input name="subject" required /></label>
          <label>학점·단위 <input name="credits" type="number" min="1" required /></label>
        </>}
        <label>석차등급 <input name="rank" type="number" min="1" max="9" defaultValue={editing?.values.rank_grade} required /></label>
        <div className="button-row"><button className="button" type="submit">저장</button>
          {editing && <><button type="button" onClick={()=>edit(undefined)}>취소</button><button type="button" onClick={()=>void change(true)}>삭제</button></>}
        </div>
      </fieldset>
    </form><p role="status">{message}</p>
    {papers&&<SchoolPapers owner={owner}/>}
  </div>;
}

