// @vitest-environment jsdom
import {cleanup,fireEvent,screen,render,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {SchoolPapers} from "./school-papers";

afterEach(cleanup);
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/browser-auth-client",()=>({getBrowserAuthClient:()=>({rpc})}));
vi.mock("@/lib/my/data",()=>({assertOwner:async()=>{},readMyProfile:async()=>({neis_office_code:"Z",neis_school_code:"001",grade_level:2})}));
vi.mock("@/lib/admin/school",()=>({lookupSchoolName:async()=>"검수학교"}));

it("uses profile school for search and requests only saved jobs in the library",async()=>{
 rpc.mockResolvedValueOnce({data:[{id:"test",subject:"수학",grade:2,academic_year:2026,exam_name:"중간고사",material_role:"question",ai_allowed:false}]})
 .mockResolvedValueOnce({data:[]}).mockResolvedValueOnce({data:[{title:"기말",subject:"국어",status:"ready",questions:"private-path-a",solutions:"private-path-b"}]});
 render(<SchoolPapers owner="fixture"/>);
 fireEvent.click(await screen.findByText("검수학교 기출문제"));
 expect(await screen.findByRole("heading",{name:/수학 · 중간고사/})).toBeInTheDocument();
 expect(rpc).toHaveBeenCalledWith("school_exam_search",{p_own:false,p_filters:{office_code:"Z",school_code:"001"}});
 expect(screen.queryByText(/실전 10/)).toBeNull();
 const mine=screen.getByText("나의 자료 · 응용 문제");
 await waitFor(()=>expect(mine).toBeEnabled());
 fireEvent.click(mine);
 expect(await screen.findByText("정답·해설")).toBeInTheDocument();
 expect(screen.queryByText(/private-path/)).toBeNull();
 expect(rpc.mock.calls.map(c=>c[0])).toEqual(["school_exam_search","school_exam_search","school_exam_library"]);
});

it("allows a private lesson without an exam and removes files before sending",async()=>{
 render(<SchoolPapers owner="fixture" />);
 fireEvent.click(screen.getAllByText("수업 자료로 응용 문제 만들기").at(-1)!);
 const submit=screen.getByText("응용 문제 요청 저장");
 expect(submit).toBeDisabled();
 expect(screen.getByLabelText("문항 수")).toHaveValue("10");
 expect(screen.getByLabelText("난이도")).toHaveValue("standard");
 fireEvent.change(screen.getByLabelText("파일 추가"),{target:{files:[new File(["fixture"],"lesson.pdf",{type:"application/pdf"})]}});
 expect(submit).toBeEnabled();
 fireEvent.click(screen.getByText("첨부 삭제"));
 expect(submit).toBeDisabled();
});

it.each(["일본어","기술·가정","정보","로봇 설계 실습"])("searches and offers PDF actions without generation for %s",async subject=>{
 rpc.mockResolvedValueOnce({data:[{id:"paper",subject,material_role:"question",exam_name:"기말",ai_allowed:true}]});
 render(<SchoolPapers owner="fixture"/>);
 const search=await screen.findByText("검수학교 기출문제");
 fireEvent.change(screen.getByLabelText("과목 검색"),{target:{value:subject}});
 fireEvent.click(search);
 expect(await screen.findByText("시험지 보기")).toBeEnabled();
 expect(screen.getByText("다운로드")).toBeEnabled();
 expect(screen.queryByText("응용 문제 만들기")).toBeNull();
 expect(rpc).toHaveBeenLastCalledWith("school_exam_search",{p_own:false,p_filters:{office_code:"Z",school_code:"001",subject}});
});
