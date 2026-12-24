// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Course } from "../labs/school";
import type { RecordRow } from "../labs/core";
import { examFields, schoolRows, switchExam, valuesFor, type Field } from "./score-data";
import { CourseAdjustments, SchoolImport } from "./score-input";
import { ScorePanel } from "./score-panel";
import { ScoreReport, NextStudy } from "./score-view";

const {log,rpc,auth}=vi.hoisted(()=>{
  vi.stubEnv("NEXT_PUBLIC_APP96_QA","true");
  vi.stubEnv("NEXT_PUBLIC_APP96_ADMISSIONS","true");
  vi.stubEnv("NEXT_PUBLIC_APP96_M9","true");
  const rpc=vi.fn();
  const auth={client:{rpc,auth:{getSession:async()=>({data:{session:{user:{id:"owner"}}}})}},
    user:{id:"owner"},status:"authenticated"};
  return {auth,log:vi.fn(),rpc};
});
vi.mock("@/lib/analytics/client",()=>({logAnalytics:log}));
vi.mock("../auth-context",()=>({useAuth:()=>auth}));
vi.mock("./shared",()=>({useScope:()=>({owner:"owner"}),route:()=>"/unit/?id=a",Source:()=>null}));

const fields: Field[]=[
  {key:"ko",label:"국어 표준점수",min:0,max:200,step:1},
  {key:"english",label:"영어 등급",min:1,max:9,step:1},
  {key:"g_ko",label:"최저 · 국어 등급",min:1,max:9,step:1},
];
const rule={id:"sample",university:"가상대",university_id:"u",campus:"본교",track:"일반전형",
  year:2028,phase:"정시",scope:"인문",stage:"plan" as const,note:"",school:false,
  fields,source:{url:"",pages:[],title:"공식"}};
const actual={state:"full" as const,score:80,maximum:100,parts:[{label:"국어",value:80,unit:"점"}],missing:[],
  minimum:{status:"met" as const,message:"충족한 조건",combinations:["수학과 국어"]},
  eligibility:{status:"university" as const,message:"추천 조건 확인"},delta:null};
const response={rule,actual,effects:[{label:"영어",delta:2}],
  comparison:{available:true,label:"공식 자료",value:85,delta:-5,reason:""}};

beforeEach(()=>{
  rpc.mockReset();log.mockClear();auth.user.id="owner";
});
it("keeps zero, rejects invalid numeric drafts, sends neither extra fields nor blank scores",()=>{
  expect(valuesFor(fields,{ko:"0",english:"",extra:"4"})).toEqual({ko:0});
  for(const english of ["0","3.5","10","Infinity","1e0"]) expect(valuesFor(fields,{english})).toBeNull();
  expect(switchExam({ko:"180",type1:"0",inq2_kind:"1",converted1:"42.5",table_ok:"1",ko_max:"142",same_basis:"1",mean:"2.1",semester:"1",g_math:"5"},{english:"1"}))
    .toEqual({semester:"1",english:"1"});
});
it("uses only confirmed single grades from the selected exam and never treats raw points as standard",()=>{
  const rows=[
    {exam_id:"a",subject_label:"영어",grade_kind:"estimated",grade_best:1},
    {exam_id:"a",subject_label:"국어",grade_kind:"confirmed",grade_best:2,grade_worst:2,raw_score:91},
    {exam_id:"b",subject_label:"영어",student_grade:4},
  ] as RecordRow[];
  expect(examFields(rows,"a",fields).draft).toEqual({g_ko:"2"});
  expect(examFields([...rows,rows[1]],"a",fields).draft).toEqual({});
  expect(examFields(rows,"b",fields).draft).toEqual({english:"4"});
});
it("retains credits, term and achievement, excludes out-of-scope subjects and separates grade scales",()=>{
  const row:Course={id:"test",revision:1,context:{entry_year:2025,academic_year:2025,grade:1,semester:2,curriculum:"2022"},
    values:{category:"common",subject_name:"공통수학",subject_group:"수학",scheme:"rank5",rank_grade:2,achievement:"B",credits:3}};
  expect(schoolRows([row],2027).check).toEqual(["공통수학"]);
  const result=schoolRows([row,{...row,values:{...row.values,subject_name:"과학탐구실험"}}],2028);
  expect(result.courses).toEqual([{category:"common",name:"공통수학",subject:"수학",kind:"rank",scale:5,
    year:1,term:2,credits:3,grade:2,achievement:"B"}]);
  expect(result.outside).toEqual(["과학탐구실험"]);
  const unranked={...row,values:{...row.values,category:"convergence",rank_grade:undefined}};
  const career={...row,context:{...row.context,curriculum:"2015"},values:{...row.values,scheme:"rank9",category:"career"}};
  const counted={...unranked,values:{...unranked.values,enrollment_count:1}};
  expect(schoolRows([counted],2028,false,5,false,true).courses[0]).not.toHaveProperty("enrollment");
  expect(schoolRows([counted],2028,false,5,false,true,false,false,true).courses[0]).toHaveProperty("enrollment",1);
  expect(schoolRows([unranked],2028,false,5,false,true).courses[0]).toMatchObject({kind:"career",grade:undefined});
  expect(schoolRows([career],2027,false,9,false,true).courses[0]).toMatchObject({kind:"career",grade:2});
});
it("uses a reported rank before achievement and accepts GINUE D/E only for a missing rank",()=>{
  const row:Course={id:"g1",revision:1,context:{entry_year:2024,academic_year:2024,grade:1,semester:2,curriculum:"2015"},
    values:{category:"career",subject_name:"음악",subject_group:"예술",scheme:"rank9",rank_grade:4,achievement:"A",credits:3}};
  const d={...row,id:"g2",values:{...row.values,subject_name:"미술",scheme:"achievement",rank_grade:undefined,achievement:"D"}};
  const e={...row,id:"g3",values:{...row.values,subject_name:"체육",rank_grade:undefined,achievement:"E"}};
  const bad={...row,id:"g4",values:{...row.values,subject_name:"문학",rank_grade:10}};
  const rows=[row,d,e];
  expect(schoolRows([d,e],2028,true,9,false,true).check).toEqual(["미술","체육"]);
  const result=schoolRows([...rows,bad],2028,true,9,false,true,false,false,false,true);
  expect(result.check).toEqual(["문학"]);
  expect(result.courses.map(c=>[c.kind,c.grade,c.achievement])).toEqual([
    ["rank",4,undefined],["career",undefined,"D"],["career",undefined,"E"],
  ]);
  const apply=vi.fn();
  const view=render(<SchoolImport year={2028} rows={rows} scale={9} all rankFirst distributionRule career apply={apply} />);
  expect(screen.getByText(/미술.*성취도 D/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/해당 학기·과목/));
  fireEvent.click(screen.getByText("확인한 내신 반영"));
  expect(apply).toHaveBeenCalledWith(result.courses);
  const change=vi.fn();
  view.rerender(<CourseAdjustments mode="scenario" rankFirst courses={result.courses} onChange={change}/>);
  expect(screen.getAllByLabelText(/석차등급/)).toHaveLength(1);
  const achievement=screen.getAllByLabelText(/성취도/);
  expect(achievement).toHaveLength(2);
  expect(achievement[1]).toHaveValue("E");
  fireEvent.change(achievement[1],{target:{value:"D"}});
  expect(change.mock.calls[0][0][2].achievement).toBe("D");
  expect(e.values.achievement).toBe("E");
});
it("does not require an achievement for GINUE ranked five-grade courses",()=>{
  const row:Course={id:"five",revision:1,context:{entry_year:2025,academic_year:2025,grade:1,semester:2,curriculum:"2022"},
    values:{category:"common",subject_name:"수학",subject_group:"수학",scheme:"rank5",rank_grade:3,credits:2}};
  render(<SchoolImport year={2028} rows={[row]} scale={5} all rankFirst distributionRule career apply={vi.fn()} />);
  fireEvent.click(screen.getByLabelText(/해당 학기·과목/));
  expect(screen.getByText("확인한 내신 반영")).toBeEnabled();
  expect(screen.queryByLabelText(/성취도/)).toBeNull();
});
it("requires enrollment for historic ranked courses only",()=>{
  const row:Course={id:"first",revision:1,context:{entry_year:2022,academic_year:2022,grade:1,semester:2,curriculum:"2015"},
    values:{category:"general",subject_name:"독서",subject_group:"국어",scheme:"rank9",rank_grade:2,credits:3}};
  const apply=vi.fn();
  const view=render(<SchoolImport year={2025} historical enrollment graduatingOnly rows={[row]} apply={apply}/>);
  expect(screen.getByText(/소인수 과목/)).toBeVisible();
  expect(screen.getByText("확인한 내신 반영")).toBeDisabled();
  const counted={...row, values:{...row.values,enrollment_count:8}};
  view.rerender(<SchoolImport year={2025} historical enrollment graduatingOnly rows={[counted]} apply={apply}/>);
  expect(screen.queryByText(/소인수 과목/)).toBeNull();
  expect(schoolRows([counted],2025,false,9,false,false,true,false,true).courses[0]).toMatchObject({enrollment:8,entry_year:2022});
});
it("checks admission cohorts before historical import and omits superseded records",()=>{
  const old:Course={id:"first",revision:1,context:{entry_year:2022,academic_year:2022,grade:1,semester:2,curriculum:"2015"},
    values:{category:"career",subject_name:"수학",subject_group:"수학",scheme:"rank9",rank_grade:2,achievement:"B",credits:3}};
  const row={...old,id:"next",values:{...old.values,replaces_course_key:"first",raw_score:88,mean:74}};
  const {courses}=schoolRows([old,row],2025,false,9,false,false,true);
  expect(courses).toEqual([{entry_year:2022,category:"career",name:"수학",subject:"수학",kind:"career",
    scale:9,year:1,term:2,credits:3,achievement:"B"}]);
  render(<SchoolImport year={2024} historical rows={[old]} apply={vi.fn()} />);
  expect(screen.getByText(/2019~2021년 고교 입학생/)).toBeVisible();
  expect(screen.queryByRole("button",{name:"확인한 내신 반영"})).toBeNull();
});
it("requires the current owner before requesting rules",()=>{
  auth.user.id="other";
  const {container}=render(<ScorePanel/>);
  expect(container).toBeEmptyDOMElement();
  expect(rpc).not.toHaveBeenCalled();
});
it("requires an explicit same-year selection and keeps simulation changes out of records",async()=>{
  rpc.mockImplementation(async (name,{p_request:q})=>{
    expect(name).toBe("admissions_score");
    return {data:q.rule_id ? {...response,scenario:q.scenario ? {...actual,score:90,delta:10}:null}
      : {rules:[rule,{...rule,id:"old",year:2027},{...rule,id:"other",university_id:"v"}]}};
  });
  render(<ScorePanel row={{university_id:"u",year:2028,name:"가상대"}}/>);
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("나의 환산점수 확인"));
  const choice=await screen.findByText(/일반전형/);
  expect(screen.queryByText(/2027학년도/)).not.toBeInTheDocument();
  fireEvent.click(choice);
  fireEvent.change(screen.getByLabelText("국어 표준점수"),{target:{value:"120"}});
  expect(await screen.findByText("80점",{selector:"strong"})).toBeVisible();
  fireEvent.click(screen.getByText("가정 성적"));
  fireEvent.change(screen.getByLabelText("국어 표준점수"),{target:{value:"130"}});
  expect(await screen.findByText("90점",{selector:"strong"})).toBeVisible();
  expect(rpc.mock.calls.at(-1)?.[1].p_request).toEqual({university_id:"u",year:2028,rule_id:"sample",
    values:{exam_kind:"manual",ko:120},scenario:{ko:130}});
  fireEvent.click(screen.getByText("시뮬레이션 초기화"));
  expect(screen.getByLabelText("국어 표준점수")).toHaveValue("120");
  expect(screen.queryByText("90점")).not.toBeInTheDocument();
  await waitFor(()=>expect(log.mock.calls).toEqual([
    ["admission_score"],["admission_minimum"],["admission_compare"],["admission_simulate"],
  ]));
  fireEvent.change(screen.getByLabelText("국어 표준점수"),{target:{value:"300"}});
  expect(screen.queryByText("80점",{selector:"strong"})).not.toBeInTheDocument();
});
it("keeps official comparisons separate from mock and partial results",()=>{
  const {rerender}=render(<ScoreReport response={response} mode="values" mock/>);
  expect(screen.getByText(/모의고사 기준 충족/)).toBeVisible();
  expect(screen.queryByText(/85점/)).not.toBeInTheDocument();
  rerender(<ScoreReport response={{...response,actual:{...actual,state:"partial"}}} mode="values" mock={false}/>);
  expect(screen.getByText("부분 환산")).toBeVisible();
  expect(screen.queryByText(/85점/)).not.toBeInTheDocument();
});
it("links a chosen graded attempt to its own analysis and practice",()=>{
  render(<NextStudy rows={[{attempt_id:"id?1",exam_title:"합성",subject_label:"수학",submitted_at:"2026-01-01"} as RecordRow]}/>);
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"id?1"}});
  expect(screen.getByText(/맞춤 연습 확인/)).toHaveAttribute("href","/exam-analysis/results/?attempt=id%3F1");
});
it("reads only the signed-in owner's recent points and sends no score to analytics",async()=>{
  rpc.mockImplementation(async(name,{p_request:q})=>{
    expect(name).toBe("admissions_progress");
    expect(q).toEqual({action:"recent"});
    return {data:{items:[{title:"목표 대학",goal_id:"goal",rule_id:"rule",
      latest:{period:"누적",score:677.6,maximum:700,delta:39.2,time:"2026-12-24T09:00:00Z",minimum:"met",
        state:"full",refreshed:true,series:[]}}]}};
  });
  render(<ScorePanel/>);
  expect(await screen.findByText(/이전 대비/)).toHaveTextContent("+39.2점");
  expect(log.mock.calls).toEqual([["admission_refresh"]]);
});
it("keeps published grades separate from percentile and score comparisons",()=>{
  render(<ScoreReport mode="values" mock={false} response={{...response,rule:{...rule,mode:"indicator"},
    benchmarks:[{basis:"최종등록자 상위80%",page:"27",label:"영어 등급 평균",source:"",mine:2,value:2.35,delta:-0.35,unit:"등급",lower:true}]}}/>);
  expect(screen.getByText(/차이 -0.35등급/)).toBeVisible();
  expect(screen.queryByText(/직접 비교할 수 없어요/)).toBeNull();
  expect(screen.queryByRole("progressbar")).toBeNull();
});

it("does not infer a general elective from a combined common/general LAB row",()=>{
  const apply=vi.fn();
  const row:Course={id:"rank",revision:1,context:{entry_year:2024,academic_year:2024,grade:1,semester:2,curriculum:"2015"},
    values:{category:"general",subject_name:"국어",subject_group:"국어",scheme:"rank9",rank_grade:2,credits:3}};
  const view=render(<SchoolImport split rows={[row]} year={2027} apply={apply}/>);
  const confirm=view.getByLabelText(/해당 학기/);
  const submit=view.getByText("확인한 내신 반영");
  fireEvent.click(confirm);
  fireEvent.click(submit);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText(/과목 구분/),{target:{value:"common"}});
  fireEvent.click(confirm);
  fireEvent.click(submit);
  expect(apply.mock.calls[0][0][0].category).toBe("common");
  expect(row.values.category).toBe("general");
});

it("keeps a unique elective grade and history attendance within one exam", () => {
  const exam = [
    { exam_id: "a", subject_label: "수학 · 미적분", student_grade: 3 },
    { exam_id: "a", subject_label: "한국사", student_grade: 4 },
  ] as RecordRow[];
  const options = [{key:"g_math"}, {key:"attended",label:"한국사에 응시했나요?"}] as Field[];
  expect(examFields(exam,"a",options).draft).toEqual({g_math:"3",attended:"1"});
  expect(examFields([...exam,{...exam[0],subject_label:"수학"}],"a",options).draft).toEqual({attended:"1"});
  expect(switchExam({attended:"1",kind1:"2",max_ko:"140",confirmed:"1"},{})).toEqual({confirmed:"1"});
});

it("preserves reported 2028 achievement bands and keeps rank-first scores distinct",()=>{
  const row:Course={id:"check",revision:1,context:{entry_year:2025,academic_year:2025,grade:1,semester:2,curriculum:"2022"},
    values:{category:"convergence",subject_name:"사회융합",subject_group:"사회",scheme:"achievement",achievement:"C",credits:3}};
  for (const [profile,band] of [["achievement_ac",3],["achievement_ae",5],["unknown",undefined]] as const) {
    const rows=[{...row,values:{...row.values,course_profile:profile}}];
    const course=schoolRows(rows,2028,true,5,false,true,false,false,false,false,true).courses[0];
    expect(course.band).toBe(band);
    expect(course.achievement).toBe("C");
    expect(schoolRows(rows,2028,true,5,false,true).courses[0]).not.toHaveProperty("band");
  }
  const ranked={...row,values:{...row.values,scheme:"rank5",rank_grade:2}};
  const dk=schoolRows([ranked],2028,false,5,false,true,false,false,false,true).courses[0];
  expect(dk.grade).toBe(2);
  expect(dk).not.toHaveProperty("achievement");
});

it("shows typed parts, no fabricated legacy scores, no bar for an unknown maximum",()=>{
  const parts=[
    {label:"교과 반영점수",value:87.84,unit:"점"},
    {label:"석차등급 가중평균",value:2,unit:"등급",direction:"lower"},
    {label:"반영 과목 수",value:15,unit:"과목"},
    {label:"미인정 결석",value:0,unit:"일"},
    {label:"남은 봉사 시간",value:15,unit:"시간"},
    {label:"반영 학점",value:20,unit:"학점"},
    {label:"이수단위 합계",value:25,unit:"이수단위"},
    {label:"반영 계수",value:1.2,unit:""},
    {label:"배수",value:3,unit:"배"},
    {label:"반영 비율",value:80,unit:"%"},
    {label:"이전 자료",value:7},
  ];
  const view=render(<ScoreReport mode="values" mock={false} response={{...response,actual:{...actual,parts,maximum:null}}}/>);
  expect(Array.from(view.container.querySelectorAll(".sd-result dd"),x=>x.textContent))
    .toEqual(["87.84점","2.0등급","15과목","0일","15시간","20학점","25이수단위","1.2","3배","80%","7"]);
  expect(view.container.querySelector(".ac-series-bar")).toBeNull();
  expect(screen.queryByText(/막대/)).not.toBeInTheDocument();
  expect(screen.getByText(/숫자가 작을수록/)).toBeInTheDocument();
  view.rerender(<ScoreReport mode="values" mock={false} response={{...response,actual:{...actual,score:101}}}/>);
  expect(view.container.querySelector(".ac-series-bar i")).toHaveStyle({width:"100%"});
  expect(screen.getByText("101점")).toBeVisible();
});
it("uses only an explicit official comparison maximum and never a 700 fallback",()=>{
  const b={label:"국어 표준점수",value:135,mine:130,delta:-5,lower:false,basis:"수능",source:"",unit:"점",page:null};
  const view=render(<ScoreReport mode="values" mock={false} response={{...response,benchmarks:[b]}}/>);
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  expect(screen.getByText("차이 -5점")).toBeVisible();
  view.rerender(<ScoreReport mode="values" mock={false} response={{...response,benchmarks:[{...b,maximum:139}]}}/>);
  expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  expect(screen.getAllByRole("progressbar")[0]).toHaveAttribute("max","139");
});
it.each(["부산대학교","충북대학교","세종대학교"])("opens %s history by university, never by current goal IDs",async(university)=>{
  const old={...rule,year:2025,university,mode:"indicator",basis_kind:"manual",has_benchmarks:true,
    fields:[{key:"department",label:"당시 모집단위",options:["기계공학부","전기공학과"],min:0,max:1,step:1}]};
  rpc.mockImplementation(async(name,{p_request:q})=>{
    expect(name).toBe("admissions_score");
    if(q.rule_id)return {data:{...response,rule:old}};
    return {data:{rules:q.year===2028?[]:[old,{...old,university_id:"else",university:"다른 대학"}]}};
  });
  render(<ScorePanel row={{name:university,year:2028,university_id:"u",unit_id:"today",campus_id:"new"}}/>);
  fireEvent.click(screen.getByText("나의 환산점수 확인"));
  fireEvent.click(screen.getByText("이 대학 입결 비교"));
  const item=await screen.findByText("공식 입결 비교");
  expect(screen.queryByText(/다른 대학/)).not.toBeInTheDocument();
  expect(rpc.mock.calls.at(-1)?.[1].p_request).toEqual({university_id:"u"});
  fireEvent.change(screen.getByLabelText("입결 학년도"),{target:{value:"2025"}});
  fireEvent.click(item);
  fireEvent.change(screen.getByLabelText("당시 모집단위"),{target:{value:"0"}});
  await waitFor(()=>expect(rpc.mock.calls.at(-1)?.[1].p_request).toEqual({
    university_id:"u",year:2025,rule_id:"sample",values:{department:0,exam_kind:"manual"},
  }));
  expect(screen.queryByText("이 목표의 변화 기록")).not.toBeInTheDocument();
});
it("loads only a selected university-year detail after searching the summary", async()=>{
  rpc.mockImplementation(async(name,{p_request:q})=>{
    if(name==="admissions_progress")return {data:{items:[]}};
    return {data:q.rule_id?response:{rules:[q.summary?{...rule,fields:undefined}:rule]}};
  });
  render(<ScorePanel/>);
  fireEvent.click(screen.getByText(/대학별 반영점수/));
  const choice=await screen.findByText(/일반전형/);
  expect(rpc.mock.calls.at(-1)?.[1].p_request).toEqual({summary:true});
  fireEvent.click(choice);
  expect(await screen.findByLabelText("국어 표준점수")).toBeVisible();
  expect(rpc.mock.calls.some(([,args])=>args.p_request.university_id==="u" && args.p_request.year===2028 && !args.p_request.rule_id)).toBe(true);
});
it("distinguishes read-only results from missing university evidence",async()=>{
  rpc.mockImplementation(async(name,{p_request:q})=>name==="admissions_score"?{data:{rules:[]}}:
    {data:{items:q.university_id==="u"?[{year:2024,track:"교과",unit:"기계공학부"}]:[]}});
  const view=render(<ScorePanel row={{name:"가상대",year:2028,university_id:"u"}}/>);
  for(const id of ["u","other"]){
    view.rerender(<ScorePanel row={{name:"가상대",year:2028,university_id:id}}/>);
    fireEvent.click(screen.getByText("나의 환산점수 확인"));
    fireEvent.click(screen.getByText("이 대학 입결 비교"));
    expect(await screen.findByText(id==="u"?"공식 입결 조회만 가능":"이 대학의 공식 입결 자료가 없어요.")).toBeVisible();
    expect(rpc.mock.calls.at(-1)?.[1].p_request).toMatchObject({university_id:id,part:"history"});
  }
});
it("renders recent typed parts and separates actionable pending reasons",async()=>{
  const codes=["input","official","grades_changed","rule_changed","temporary","internal"];
  rpc.mockResolvedValue({data:{items:[
    ...codes.map(c=>({goal_id:c,rule_id:c,title:"목표",pending:true,pending_reason:c})),
    {goal_id:"g",rule_id:"r",title:"성적",latest:{time:"2026-12-24",series:[],minimum:"none",
      parts:[{label:"과목 수",value:15,unit:"과목"},{label:"봉사",value:3,unit:"시간"}]}},
  ]}});
  render(<ScorePanel/>);
  expect(await screen.findByText("과목 수 15과목")).toBeVisible();
  expect(screen.getByText("봉사 3시간")).toBeVisible();
  for(const text of [/부족한 성적/,/공식 산출 기준/,/성적이 변경/,/반영 기준이 변경/,/일시적으로/,/마치지 못했어요/]){
    expect(screen.getByText(text)).toBeVisible();
  }
});
