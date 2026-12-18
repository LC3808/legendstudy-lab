// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,it,expect,vi} from 'vitest';
import {AcademicDirectory} from './academic-directory';
const auth=vi.hoisted(()=>({client:{rpc:vi.fn()},user:{id:'operator'}}));
vi.mock('@/components/auth-context',()=>({useAuth:()=>auth}));
vi.mock('./admin-members-view',()=>({AdminMemberDetailPanel:({accountId}:{accountId:string})=><span>상세 {accountId}</span>}));
vi.mock('./cohort-analysis',()=>({CohortAnalysis:({rows}:{rows:unknown[]})=><span>통계 {rows.length}</span>}));
afterEach(()=>{cleanup();auth.client.rpc.mockReset()});
it('requests a page, preserves filters and uses the full cohort for statistics and CSV',async()=>{
 const rows=Array.from({length:11},(_,i)=>({kind:'목표',date:'2026-12-01',at:'2026-12-01',sid:'sid'+i}));
 auth.client.rpc.mockImplementation((_,{p})=>({data:{rows,total:11,students:[{account:'abc',name:'학생'+p.page,recent:rows[0].date}]}}));
 render(<AcademicDirectory filters={{school:'고등'}} kind="목표" back={()=>{}}/>);
 expect(await screen.findByText('학생1')).toBeInTheDocument();
 fireEvent.click(screen.getByText('다음'));
 fireEvent.click(await screen.findByText('학생2'));
 expect(screen.getByText('상세 abc')).toBeInTheDocument();
 fireEvent.click(screen.getByText('상세 닫기'));
 expect(screen.getByText('학생2')).toBeInTheDocument();
 expect(screen.getByText('통계 11')).toBeInTheDocument();
 expect(screen.getByText(/가명 CSV · 전체 11명/)).toBeInTheDocument();
 expect(auth.client.rpc).toHaveBeenLastCalledWith('admin_academic_cohort',{p:expect.objectContaining({page:2,school:'고등'})});
});
it('renders a real empty cohort',async()=>{
 auth.client.rpc.mockResolvedValue({data:{rows:[],total:0,students:[]}});
 render(<AcademicDirectory filters={{}} kind="내신" back={()=>{}}/>);
 expect(await screen.findByText('조건에 해당하는 학생이 없습니다.')).toBeInTheDocument();
 expect(screen.getByText(/가명 CSV/)).toBeDisabled();
});
