// @vitest-environment jsdom
import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
import {CohortAnalysis} from './cohort-analysis';

const goal={date:'2026-01-01',at:'2026-01-01',kind:'목표',university:'가상대',sid:'1'};
it('uses every learner once and routes university selection',()=>{
 const onUniversity=vi.fn();
 const rows=Array.from({length:13},(_,i)=>({...goal,sid:String(i)}));
 render(<CohortAnalysis rows={[...rows,goal]} kind="목표" mode="최근" onUniversity={onUniversity}/>);
 expect(screen.getByText('전체 13명 · 교차 기록')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'가상대'}));
 expect(onUniversity).toHaveBeenCalledWith('가상대');
});
it('protects small-sample means but shows that records exist',()=>{
 const rows=['국어','영어','수학'].map(subject=>({...goal,kind:'모의고사',subject,grade:2,examId:'1',paper:subject,score:84,max:100}));
 const {container}=render(<CohortAnalysis rows={rows} kind="모의고사" mode="최근" onUniversity={vi.fn()}/>);
 expect(container.textContent).toContain('1명 · 자료 부족');
 expect(container.textContent).not.toContain('84.00');
 expect(container.textContent).not.toContain('2.00');
});
it('renders no artificial statistics for empty grades',()=>{
 render(<CohortAnalysis rows={[]} kind="내신" mode="최근" onUniversity={vi.fn()}/>);
 expect(screen.getByText('현재 조건에 해당하는 학생이 없습니다.')).toBeVisible();
});
