import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth-context";
import { service, history, type API, type RecordRow } from "../labs/core";
import type { Course } from "../labs/school";
import { DataStatus } from "../my/owner-data";
import { useScope, route } from "./shared";
import {Recent,Follow,Official} from "./score-progress";
import type { Goal, Row } from "./model";
import {
  admissionSearchKey, admissionAction, scoreEnabled, switchExam, valuesFor, type Draft, type Request,
  type Reuse, type Response, type Rule, type SchoolScore, type Values,
} from "./score-data";
import { CourseAdjustments, ExamImport, SchoolImport, ScoreField } from "./score-input";
import { modes, NextStudy, RuleHeader, ScoreReport, type Mode } from "./score-view";
import "./score.css";

type Load = "school" | "exam" | Request | { university_id?: string;summary?:boolean;year?:number };

function useRead<T>(api: API, query: Load | null) {
  const [nonce, retry] = useState(0);
  const key = JSON.stringify({ query, nonce });
  const [result, set] = useState<{key: string; data?: T}>();
  useEffect(() => {
    const {query} = JSON.parse(key);
    if (!query) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = query === "school" ? await api.rpc("internal_grade_list")
          : query === "exam" ? await history(api)
          : await api.rpc("admissions_score", {p_request:query});
        if (active) set({key,data:data as T});
      } catch {
        if (active) set({key});
      }
    }, query.rule_id ? 280 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [key,api]);
  useEffect(()=>{
    if (query!=="school" && query!=="exam") return;
    const refresh=()=>retry(n=>n+1);
    window.addEventListener("focus",refresh);
    window.addEventListener("pageshow",refresh);
    return ()=>{
      window.removeEventListener("focus",refresh);
      window.removeEventListener("pageshow",refresh);
    };
  },[query]);
  const data = result?.key === key ? result.data : undefined;
  const status = query && !data
    ? <DataStatus error={result?.key === key} reload={()=>retry(n=>n+1)} /> : null;
  return {data,status};
}

export function ScorePanel({ row,compact,goalIds }: { row?: Row;compact?:boolean;goalIds?:string[] }) {
  const {owner} = useScope();
  const {client,user,status,recoveryActive} = useAuth();
  const api = useMemo(() => client && owner ? service(client,owner) : null, [client,owner]);
  if (!scoreEnabled || !api || recoveryActive || status !== "authenticated" || user?.id !== owner) return null;
  return <ChooseRule key={[owner,row?.year,row?.university_id,row?.campus_id,row?.unit_id,row?.manual_unit,JSON.stringify(scope(row))].join(":")} row={row} api={api} compact={compact} goalIds={goalIds} />;
}

function scope(row?: Row) {
  return row ? {university_id:row.university_id,year:row.year,campus_id:row.campus_id??undefined,
    unit_id:row.unit_id??undefined, manual_unit:row.manual_unit??undefined, track_ids:"track_ids" in row?(row as Goal).track_ids:undefined} : {};
}

function ChooseRule({api,row,compact,goalIds}: {api: API;row?:Row;compact?:boolean;goalIds?:string[]}) {
  const [open, expand] = useState(false);
  const [selected, select] = useState<Rule>();
  const [query, search] = useState("");
  const [limit, show] = useState(8);
  const [compare,comparison]=useState(false);
  const [year,chooseYear]=useState(0);
  const {data,status} = useRead<{rules:Rule[]}>(api,!open?null:
    !row?{summary:true}:compare?{university_id:row.university_id}:scope(row));
  const index=useMemo(()=>data?.rules.filter(r=>!row ||
    (r.university_id===row.university_id && (compare?r.has_benchmarks||r.mode==="indicator":r.year===row.year))
  ).map(r=>({r,key:admissionSearchKey(r)})),[row,data,compare]);
  const years=Array.from(new Set(index?.map(({r})=>r.year))).sort((a,b)=>b-a);
  const words=query.trim().toLowerCase().split(/\s+/);
  const rules=index?.filter(({r,key})=>(!year||r.year===year)&&words.every(q=>key.includes(q)));
  const detail=useRead<{rules:Rule[]}>(api,open && selected && !selected.fields?
    {university_id:selected.university_id,year:selected.year}:null);
  const active=selected?.fields?selected:detail.data?.rules.find(r=>r.id===selected?.id&&
    r.university_id===selected.university_id && r.year===selected.year &&
    r.campus===selected.campus && r.scope===selected.scope && r.track===selected.track &&
    r.revision===selected.revision && !!r.fields);
  return (
    <div className="sd">
      {!row && goalIds?.length!==0 && <Recent api={api} compact={compact} goalIds={goalIds}/>}
      <button className="sd-trigger" aria-expanded={open} onClick={()=>expand(!open)}>
        {row ? "나의 환산점수 확인" : "대학별 반영점수 · 공식 전형 찾기"}
        <span aria-hidden>{open?"−":"＋"}</span>
      </button>
      {open && <div className="sd-body">
        {!selected ? <>
          {!row && <Official api={api}/>}
          <h3>{row ? row.name + " · " + row.year + "학년도" : "공식 성적 반영 방식"}</h3>
          {row?.university_id && <button aria-pressed={compare} onClick={()=>{
            comparison(!compare);search("");chooseYear(0);show(8);
          }}>{compare?"선택한 대학·학년도로 돌아가기":"이 대학 입결 비교"}</button>}
          <p>{compare?"과거 학년도와 전형을 고른 뒤 당시 모집단위를 직접 선택하세요. 비교 결과는 현재 목표에 저장되지 않아요.":
            "해당하는 캠퍼스·모집단위·전형을 확인하고 선택해 주세요. 목표를 등록하지 않아도 사용할 수 있어요."}</p>
          {compare && years.length>0 && <label>입결 학년도<select value={year} onChange={e=>{chooseYear(Number(e.target.value));show(8);}}>
            <option value={0}>전체 연도</option>
            {years.map(y=><option key={y} value={y}>{y}학년도</option>)}
          </select></label>}
          {(!row || (compare && years.length>0)) && <label>전형 검색
            <input type="search" placeholder={compare?"학년도·전형·모집단위":"대학명, 학년도, 전형"} value={query}
              onChange={e=>{search(e.target.value);show(8);}} />
          </label>}
          {status}
          {rules?.slice(0,limit).map(({r:rule})=>(
            <button className="sd-choice" key={rule.id} onClick={()=>select(rule)}>
              <small>{rule.year}학년도 · {rule.phase} · {rule.stage==="faq"?"입학처 FAQ":rule.stage==="draft"?"모집요강(안)":rule.stage==="statistics"?"공식 입시 통계":rule.stage === "plan" ? "시행계획" : rule.stage === "guide" ? "모집요강" : "대입정보포털"}</small>
              <b>{rule.university} {rule.campus} · {rule.track}</b>
              <span>{rule.scope}</span>
              {compare && <b>공식 입결 비교</b>}
            </button>
          ))}
          {!!rules && rules.length > limit && <button onClick={()=>show(limit+8)}>더 보기</button>}
          {rules?.length===0 && (compare && row && !index?.length?
            <Official key={row.university_id} api={api} historyId={row.university_id}/>:
            <p>{row&&!compare?"선택한 학년도와 모집단위에 맞는 환산 기준이 없어요. 이 대학 입결 비교에서 과거 자료를 확인하세요.":
              "일치하는 전형이 없어요. 검색어나 학년도를 확인하세요."}</p>)}
        </> : <>
          <button onClick={()=>select(undefined)}>← 전형 다시 선택</button>
          {detail.status}
          {active?<><RuleHeader rule={active} />
          <Calculator key={active.id} api={api} row={compare?undefined:row} rule={active} /></>:
            detail.data&&<p>공식 산출 기준이 달라졌어요. 목록에서 다시 선택해 주세요.</p>}
        </>}
        {!compare && row?.unit_id && <a href={route(row)+"&tab=outcomes"}>이 모집단위의 공개 입결 보기 →</a>}
      </div>}
    </div>
  );
}

type Input = { fields: Draft; courses?: SchoolScore[] };
const empty: Input = { fields:{} };

function Calculator({ api, rule,row }: {row?:Row;api: API; rule: Rule}) {
  const [mode, switchTo] = useState<Mode>("values");
  const [inputs, edit] = useState({values:empty,scenario:empty,target:empty});
  const [kind, setKind] = useState<Values["exam_kind"]>("manual");
  const [record, importExam] = useState<RecordRow>();
  const [imported, mark] = useState<{fields:Draft; sources:string[];reuse?:Reuse}>();
  const [load, read] = useState<"school"|"exam">();
  const [schoolVersion, rememberSchool] = useState("");
  const [examVersion, rememberExam] = useState("");
  const school = useRead<Course[]>(api,load==="school" || schoolVersion ? "school" : null);
  const exams = useRead<RecordRow[]>(api,load==="exam" || record ? "exam" : null);
  const schoolChanged = schoolVersion && schoolVersion !== JSON.stringify(school.data);
  const examChanged = record && examVersion !== JSON.stringify(exams.data?.filter(r=>r.exam_id === record.exam_id));
  const planAB=rule.formula==="plan_ab", topThree=rule.formula==="plan_top3";
  const rankFirst=topThree || rule.formula==="rank_or_achievement_attendance";
  const rankOnly=rule.scale===5 && ["knu","credit_trunc","equal_groups","rank_absence","credit_minimum","rank_intervals","category_split5","attendance_credit","rank_85","attendance_50"].includes(rule.formula??"");
  const split=["common_split","choice_matrix","category_split5"].includes(rule.formula??"");
  const historical=rule.formula?.startsWith("d5cmp_");
  const current = inputs.values;
  const selected = inputs[mode];
  const values = valuesFor(rule.fields,current.fields,current.courses);
  const changes = valuesFor(rule.fields,selected.fields,selected.courses);
  const projection = mode !== "values" && changes && Object.keys(changes).length ? {[mode]:changes} : {};
  const request = values && changes && !schoolChanged && !examChanged ? {
    ...scope(row), year:rule.year, rule_id:rule.id, university_id:rule.university_id,
    values:{...values,exam_kind:kind,exam_year:record?.year ?? (kind==="csat"? rule.year-1 : undefined)},
    ...projection
  } : null;
  const {data,status} = useRead<Response>(api,request);
  const matched = data?.rule?.id === rule.id && data.rule.university_id === rule.university_id &&
    data.rule.year === rule.year && data.rule.campus === rule.campus && data.rule.track === rule.track &&
    data.rule.scope === rule.scope && data.rule.stage === rule.stage && data.rule.revision === rule.revision;
  const logged = useRef(new Set<string>());
  useLayoutEffect(()=>{
    if (!matched || !data) return;
    const once = (event:"score"|"minimum"|"compare")=>{
      if (!logged.current.has(event)) {
        logged.current.add(event);
        admissionAction(event);
      }
    };
    if(data.benchmarks?.length)once("compare");
    if (data.actual.score != null) once("score");
    if (["met","unmet"].includes(data.actual.minimum.status)) once("minimum");
    if (kind !== "mock" && data.actual.state==="full" && data.comparison.available &&
        data.comparison.value != null && data.comparison.delta != null && data.comparison.label) once("compare");
  },[matched,data,kind]);

  const reset = (values = current) => {
    edit({values,scenario:empty,target:empty});
    switchTo("values");
  };
  const update = (input:Input)=>{
    if(mode==="values") reset(input);
    else edit({...inputs,[mode]:input});
  };
  return (
    <>
      <div className="sd-layout">
        <div className="sd-form">
          <h3>{rule.mode==="indicator"?"공식 입결 비교":rule.mode==="information"?"전형과 자격 확인":rule.mode?.endsWith("minimum") ? "수능 최저 확인" : "성적 시뮬레이션"}</h3>
          <p>이 화면에서만 계산해요. 저장된 성적과 목표는 바뀌지 않아요.</p>
          {!rule.basis_kind && <><p>현재 성적을 바꾸면 가정·목표 입력이 초기화돼요.</p>
          <div className="ac-line">
            {(Object.keys(modes) as Mode[]).map(m=>
              <button key={m} aria-pressed={m===mode}
                onClick={()=>{if (m!==mode && m!=="values") admissionAction("simulate");switchTo(m);read(undefined);}}>
                {modes[m]}
              </button>)}
          </div></>}
          {mode==="values" ? <>
            <div className="ac-line">
              {rule.school && <button aria-expanded={load==="school"} onClick={()=>read(load==="school"?undefined:"school")}>내신 LAB 불러오기</button>}
              {rule.fields.some(f=>/^(g_|ko$|math$|history$|english$)/.test(f.key)) && <button aria-expanded={load==="exam"} onClick={()=>read(load==="exam"?undefined:"exam")}>수능 LAB 불러오기</button>}
            </div>
            {load==="school" && (school.data ?
              <SchoolImport planAB={planAB} topThree={topThree} weighted={rule.formula==="weighted"} rankFirst={rankFirst} confirmation={rule.fields.find(f=>f.key==="confirmed")?.label} rankOnly={rankOnly} enrollment={["choice_matrix","career_four","d5cmp_korea25"].includes(rule.formula??"")} graduatingOnly={["d5cmp_sg","d5cmp_sg23","d5cmp_hy23","d5cmp_korea25"].includes(rule.formula??"")||(rule.formula==="d5cmp_korea" && rule.year===2024)} historical={historical} relative={rule.formula==="relative_mean" && rule.scale===5} distributionRule={planAB||topThree||rule.formula==="knu"||rule.mode==="d4region-school"||["d5region-school","d6school","d6focus"].includes(rule.mode??"")} split={split} scale={rule.scale} all={rule.all_subjects} achievementOnly={rule.achievement_only||rule.formula==="gc-ach"} career={planAB||topThree||rule.formula==="knu"||["d5region-school","d6school","d6focus"].includes(rule.mode??"")||rule.achievement_only||rule.formula==="weighted"||rule.formula==="gc-ach"} year={rule.year} rows={school.data} apply={courses=>{
                rememberSchool(JSON.stringify(school.data));
                reset({...current,courses,fields:{...current.fields,...(historical?{mean:"",same_basis:""}:{confirmed:"1"})}});
                read(undefined);
              }} />
              : school.status)}
            {load==="exam" && (exams.data ?
              <ExamImport api={api} rule={rule} rows={exams.data} fields={rule.fields} apply={(fields,row,sources,reuse)=>{
                const shared=Object.fromEntries(Object.entries(reuse?.marks??{}).map(([k,v])=>[k,String(v)]));
                mark({fields,sources,reuse});
                rememberExam(JSON.stringify(exams.data?.filter(r=>r.exam_id===row.exam_id)));
                reset({...current,fields:switchExam(current.fields,{...shared,...fields})});setKind("mock");importExam(row);read(undefined);
              }}/>
              : exams.status)}
            {(rule.basis_kind==="csat"||rule.fields.some(f=>/^(g_|ko$|math$|history$|english$)/.test(f.key))) && (record ?
              <div>
                <b>{record.exam_title} · 모의고사 기준</b>
                <p>{imported?.sources.join(", ")}</p>
                {!!Object.keys(imported?.reuse?.marks??{}).length&&<p>저장한 공통 성적을 반영했어요. 바뀐 값만 수정하세요.</p>}
                <p>같은 시험의 빠진 점수만 보충해 주세요.</p>
                <button onClick={()=>{importExam(undefined);setKind("manual");reset({...current,fields:switchExam(current.fields,{})});}}>시험 입력 지우기</button>
              </div> :
              <label>시험 성적 기준
                <select value={kind} onChange={e=>{
                  setKind(e.target.value as Values["exam_kind"]);reset({...current,fields:switchExam(current.fields,{})});
                }}>
                  <option value="manual">직접 입력 · 참고용</option>
                  <option value="mock">모의고사</option>
                  <option value="csat">{rule.year-1}년 시행 수능</option>
                </select>
              </label>)}
          </> : <p>바꿀 과목만 조정하세요. 입력하지 않은 항목은 현재 성적을 사용해요.</p>}
          {historical && <>
            <p>{current.courses?"내신으로 자동 계산해요. 같은 학년도 성적과 반영 학기가 모두 필요해요.":"지원 당시 9등급제 내신을 불러오거나 공식 산출값을 직접 입력하세요."}</p>
            {current.courses && <button onClick={()=>{rememberSchool("");reset({fields:{...current.fields,same_basis:""}});}}>공식 산출값 직접 입력으로 변경</button>}
          </>}
          {!historical && <CourseAdjustments rankFirst={rankFirst} mode={mode} courses={current.courses ?? []} submitted={selected.courses}
            onChange={courses=>update({...selected,courses})}/>}
          <div className="sd-fields">
            {rule.fields.filter(f=>(mode==="values"||f.key!=="department") && !(historical && current.courses && f.key==="mean")).map(field=>
              <ScoreField key={field.key} field={field} value={selected.fields[field.key]}
                readOnly={mode==="values" && !!record && !!imported?.fields[field.key]}
                hint={mode!=="values" ? current.fields[field.key] : undefined}
                onChange={v=>update({...selected,fields:{...selected.fields,...(["department","mean","series"].includes(field.key)?{same_basis:""}:{}),[field.key]:v}})} />)}
          </div>
          {mode!=="values" && <div className="ac-line">
            <button onClick={()=>switchTo("values")}>현재 성적 복귀</button>
            <button onClick={()=>reset()}>시뮬레이션 초기화</button>
          </div>}
        </div>
        {status}
        {schoolChanged && (school.status ?? <p role="alert">내신 기록이 변경됐어요. 현재 성적에서 내신 LAB을 다시 불러오세요.</p>)}
        {examChanged && (exams.status ?? <p role="alert">시험 기록이 변경됐어요. 현재 성적에서 수능 LAB을 다시 불러오세요.</p>)}
        {(!values || !changes) && <p role="alert">표시된 입력값을 먼저 확인해 주세요.</p>}
        {data && (matched ? <ScoreReport response={data} mock={kind==="mock"} mode={mode} />
          : <p role="alert">공식 기준이 변경됐어요. 새로고침 후 다시 선택해 주세요.</p>)}
      </div>
      {row && "track_ids" in row && data && matched && values && !split && <Follow prior={imported?.reuse?.sitting?.token===data.sitting?.token?imported?.reuse?.marks:undefined} key={JSON.stringify(request)} sitting={record && record.exam_id===data.sitting?.id && (record.attempt_id?"자동채점":"직접 기록")===data.sitting?.origin?data.sitting:undefined} exam={record?.exam_title} api={api} goal={row as Goal} values={values} rule={rule}/>}
      <NextStudy key={record?.exam_id} rows={record ? (exams.data ?? []).filter(x=>x.exam_id===record.exam_id) : []}/>
    </>
  );
}
