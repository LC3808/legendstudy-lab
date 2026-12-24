import { useEffect, useState } from "react";
import type { API, RecordRow } from "../labs/core";
import type { Course } from "../labs/school";
import type { Rule, Reuse } from "./score-data";
import { admissionAction, examFields, numeric, schoolRows, type Draft, type Field, type SchoolScore } from "./score-data";
import type { Mode } from "./score-view";

export function ScoreField({ field, value, hint, readOnly, onChange }: {
  field: Field;
  value?: string;
  hint?: string;
  readOnly?: boolean;
  onChange: (value: string) => void;
}) {
  const bad = !!value && numeric(field, value) === null;
  return (
    <label>
      {field.label}
      {field.options ? (
        <select value={value ?? ""} onChange={e=>onChange(e.target.value)}>
          <option value="">{hint ? "현재 · " + field.options[Number(hint)] : "선택해 주세요"}</option>
          {field.options.map((title, index) => <option key={index} value={index}>{title}</option>)}
        </select>
      ) : (
        <input type="text" readOnly={readOnly} inputMode={Number.isInteger(field.step) ? "numeric" : "decimal"}
          value={value ?? ""} maxLength={10} autoComplete="off"
          placeholder={hint ? "현재 " + hint : field.min + " ~ " + field.max}
          aria-invalid={bad} onChange={e=>onChange(e.target.value.replace(",", "."))} />
      )}
      {bad && <span role="alert">{field.min}~{field.max} 사이, {field.step || 1} 단위로 입력해 주세요.</span>}
    </label>
  );
}

export function SchoolImport({ planAB,topThree,weighted,year: admissionYear, rows, apply, all, scale, career, achievementOnly, split,distributionRule,historical,relative,graduatingOnly,enrollment,rankOnly,rankFirst,confirmation }: { planAB?:boolean;topThree?:boolean;weighted?:boolean;rankFirst?:boolean; confirmation?:string; rankOnly?:boolean; enrollment?:boolean; graduatingOnly?:boolean;historical?:boolean;relative?:boolean; distributionRule?:boolean;split?:boolean; achievementOnly?:boolean; all?:boolean;scale?:number;career?:boolean; year: number; rows: Course[]; apply: (courses: SchoolScore[]) => void }) {
  const [chosen, choose] = useState("");
  const years = [...new Set(rows.map(r => r.context.entry_year))].sort((a,b) => b-a);
  const year = chosen || (years.length === 1 ? String(years[0]) : "");
  const lastEntry = admissionYear - 3;
  const firstEntry = graduatingOnly ? lastEntry : 2019;
  const wrongYear = historical && year !== "" &&
    (!Number.isInteger(Number(year)) || Number(year) < firstEntry || Number(year) > lastEntry);
  const { courses, check, outside } = schoolRows(wrongYear ? [] : rows.filter(r => String(r.context.entry_year) === year), admissionYear,all,scale,achievementOnly,distributionRule,historical,relative,enrollment,rankFirst,planAB);
  if(split) for(const c of courses)if(c.category!=="convergence")c.category=c.kind==="career"?"career":undefined;
  const [edits, set] = useState<Record<number,SchoolScore|null>>({});
  const selected = courses.flatMap((c,i)=> i in edits ? edits[i] ? [edits[i]] : [] : [c]);
  const missingEnrollment = historical && enrollment && selected.some(c =>
    c.kind==="rank" && !(c.year===3 && c.term===2) && (!Number.isInteger(c.enrollment) || (c.enrollment??0)<1));
  const usesAchievement = (c:SchoolScore) => Boolean(weighted && (achievementOnly || c.category==="career"));
  const incomplete = missingEnrollment || (split && selected.some(c=>!c.category)) || selected.some(c=>c.scale===5 &&
    ((!c.grade && (weighted ? !usesAchievement(c) : !(career && c.kind==="career"))) || (c.grade??0)>5 || (!rankOnly && (!weighted || usesAchievement(c)) && !(rankFirst && c.grade) && !/^[A-E]$/.test(c.achievement ?? ""))));
  const [confirmed, confirm] = useState(false);
  return (
    <div>
      <h4>내신 LAB 성적 확인</h4>
      {years.length === 0 && <p>저장한 내신 성적이 없어요.</p>}
      {years.length > 1 && <label>입학 연도
        <select value={year} onChange={e=>{choose(e.target.value);set({});confirm(false);}}>
          <option value="">입학 연도 선택</option>
          {years.map(y => <option key={y}>{y}</option>)}
        </select>
      </label>}
      {wrongYear && <p>이 입결은 {firstEntry === lastEntry ? lastEntry : `${firstEntry}~${lastEntry}`}년 고교 입학생의 9등급제 내신만 비교할 수 있어요.</p>}
      {!!outside.length && <p>교과 분류 확인 또는 반영 제외 · {outside.join(", ")}</p>}
      {!!check.length && <p>등급·이수단위 확인 필요 · {check.join(", ")}</p>}
      {courses.length > 0 && <>
        {missingEnrollment && <p>소인수 과목 보정을 위해 내신 LAB에서 석차등급 과목의 수강자 수를 입력해 주세요.</p>}
        {topThree && <p>보통교과는 석차등급을 먼저 사용해요. 사회·과학 융합선택은 상위 3과목을 반영해요.</p>}
        {planAB && <p>융합선택·체육·예술·과학탐구실험도 포함하고 성취도 평가 단계를 확인하세요.</p>}
        {rankFirst && !topThree && <p>전 교과의 석차등급을 먼저 반영하고, 등급이 없을 때만 성취도를 써요.</p>}
        {rankOnly&&<p>석차등급이 있는 과목만 반영해요. 반영 학기와 등급을 확인하세요.</p>}
        {split&&<p>학생부를 보고 공통과목과 일반선택을 구분해 주세요. 이 구분은 이번 계산에만 반영되며 홈에서 자동으로 갱신되지 않아요.</p>}
        <details open={incomplete || undefined}>
          <summary>반영 후보 {courses.length}과목 확인</summary>
          {(scale??(admissionYear===2028?5:9))===5 && <p>반영 과목과 필요한 등급·성취도를 확인하세요.</p>}
          {courses.map((c,i)=>{
            const value = i in edits ? edits[i] : c;
            const update = (next:SchoolScore|null)=>{set({...edits,[i]:next});confirm(false);};
            return <div key={i}>
              <label className="sd-check">
                <input type="checkbox" disabled={historical} checked={!!value} onChange={e=>update(e.target.checked?c:null)} />
                고{c.year} {c.term}학기 · {c.subject} · {c.name} · {c.credits}단위
                {c.scale===9 && (c.kind === "career" ? (rankFirst ? " · 성취도 " : " · 진로선택 ") + c.achievement : " · " + c.grade + "등급")}
              </label>
              {split && value && c.kind==="rank" && c.category!=="convergence" && <label>과목 구분
                <select value={value.category??""} onChange={e=>update({...value,category:e.target.value})}>
                  <option value="" disabled>선택</option><option value="common">공통과목</option><option value="general">일반선택</option>
                </select></label>}
              {value && c.scale===5 && <CourseFields rankFirst={rankFirst} rankOnly={rankOnly || Boolean(weighted && !usesAchievement(c))} value={value} onChange={update} unranked={usesAchievement(c) || (distributionRule && !c.grade)} />}
            </div>;
          })}
        </details>
        <label className="sd-check">
          <input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)} />
          {confirmation??"해당 학기·과목과 도덕의 사회 포함 여부를 확인했어요."} {admissionYear===2027 && "성취도만 있는 과목은 진로선택이에요."}
        </label>
        <button disabled={!confirmed || !!check.length || !selected.length || incomplete} onClick={()=>apply(selected)}>확인한 내신 반영</button>
      </>}
      <a href="/score-analysis/grades/" onClick={()=>admissionAction("grade_lab")}>내신 LAB에서 기록 확인 →</a>
    </div>
  );
}

function CourseFields({value,baseline,onChange,unranked,rankOnly,rankFirst}: {
  rankFirst?:boolean;
  rankOnly?:boolean;
  unranked?:boolean;
  value: SchoolScore; baseline?: SchoolScore; onChange:(next:SchoolScore)=>void;
}) {
  return <div className="sd-fields">
    {!unranked && !(rankFirst && value.kind==="career") && (value.kind==="rank" || value.scale===5) &&
      <label>석차등급
        <select value={value.grade ?? ""} onChange={e=>onChange({...value,grade:Number(e.target.value)})}>
          <option value="" disabled>선택</option>
          {Array.from({length:value.scale},(_,j)=><option key={j} value={j+1}>
            {j+1}등급{baseline?.grade===j+1 ? " · 현재" : ""}
          </option>)}
        </select>
      </label>}
    {!rankOnly && !(rankFirst && value.grade) && (value.kind==="career" || value.scale===5) &&
      <label>성취도
        <select value={value.achievement ?? ""} onChange={e=>onChange({...value,achievement:e.target.value})}>
          <option value="" disabled>선택</option>
          {(value.scale===5||rankFirst?"ABCDE":"ABC").split("").map(v=><option key={v} value={v}>
            {v}{baseline?.achievement===v ? " · 현재" : ""}
          </option>)}
        </select>
      </label>}
  </div>;
}

export function CourseAdjustments({ courses, submitted, mode, onChange, rankFirst }: {
  rankFirst?:boolean;
  courses: SchoolScore[]; submitted?: SchoolScore[]; mode: Mode; onChange: (rows: SchoolScore[])=>void;
}) {
  if (!courses.length) return null;
  return (
    <details className="sd-adjust">
      <summary>{mode === "values" ? "반영한 내신" : "과목별 성적 조정"} · {courses.length}과목</summary>
      <div className="sd-fields">
        {courses.map((c,i) => {
          const current = submitted?.[i] ?? c;
          return <div key={i}>
            <b>고{c.year} {c.term}학기 · {c.name} · {c.credits}단위</b>
            {mode === "values" ? <p>{[c.grade && c.grade+"등급", c.achievement].filter(Boolean).join(" · ")}</p> :
              <CourseFields rankFirst={rankFirst} value={current} baseline={c} onChange={value=>{
                const next = [...(submitted ?? courses)];
                next[i] = value;
                onChange(next);
              }} />}
          </div>;
        })}
      </div>
    </details>
  );
}

export function ExamImport({ rows, fields, apply, api,rule }: {
  api: API;rule: Rule;
  rows: RecordRow[]; fields: Field[];
  apply: (draft: Draft, exam: RecordRow, sources: string[], reuse?:Reuse)=>void;
}) {
  const [id, select] = useState("");
  const key=(r:RecordRow)=>r.exam_id+(r.attempt_id?"":":manual");
  const exams = [...new Map(rows.map(r=>[key(r),r])).values()];
  const selected = exams.find(r=>key(r)===id);
  const {draft,used} = examFields(rows.filter(r=>key(r)===id),selected?.exam_id??"",fields);
  const [loaded,setLoaded]=useState<{id:string;data?:Reuse}>();
  const lookup=rule.phase==="정시" && rule.mode!=="indicator" && rule.mode!=="information";
  useEffect(()=>{
    if(!selected||!lookup)return;
    let active=true;
    api.rpc<Reuse>("admissions_progress",{p_request:{action:"reuse",rule_id:rule.id,revision:rule.revision,
      exam_id:selected.exam_id,origin:selected.attempt_id?"자동채점":"직접 기록"}})
      .then(data=>{if(active)setLoaded({id,data});})
      .catch(()=>{if(active)setLoaded({id});});
    return ()=>{active=false;};
  },[api,id,lookup,selected,rule]);
  const reuse=loaded?.id===id?loaded?.data:undefined;
  const count=Object.keys(reuse?.marks??{}).length;
  return (
    <div>
      <label>수능 LAB 시험 선택
        <select value={id} onChange={e=>{setLoaded(undefined);select(e.target.value);}}>
          <option value="">{exams.length ? "시험 선택" : "저장한 시험이 없어요"}</option>
          {exams.map(r=><option key={key(r)} value={key(r)}>{r.attempt_id?"자동채점":"직접 기록"} · {r.exam_title} · 고{r.grade_level}</option>)}
        </select>
      </label>
      {selected && <>
        <p>{used.length ? used.join(", ") : "바로 반영할 등급이 없어요."}</p>
        <p>같은 시험의 확정 등급과 직접 입력 등급만 불러와요. 중복 기록과 예상 등급은 제외해요. 기존 시험 입력과 가정·목표는 초기화돼요.</p>
        {count>0&&<p>이 시험에서 확인한 공통 성적 {count}개도 불러와요.</p>}
        {lookup&&loaded?.id===id&&!reuse&&<p>공통 성적을 읽지 못했어요. 다시 선택하거나 직접 입력하세요.</p>}
        <button disabled={lookup&&loaded?.id!==id} onClick={()=>apply(draft, selected, used,reuse)}>선택한 시험 반영</button>
      </>}
      <a href="/exam-analysis/score-input/" onClick={()=>admissionAction("exam_lab")}>수능 LAB에서 성적 입력 →</a>
    </div>
  );
}
