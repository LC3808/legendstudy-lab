// @vitest-environment jsdom
import {fireEvent,screen,render,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {SchoolPapers} from "./school-papers";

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
