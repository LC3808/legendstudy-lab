import {it,expect} from 'vitest';
import {duration,selectAttempts,csv} from './academic';
const x={sid:'a',kind:'공부',at:'2026-01-01',date:'2026-01-01',start:1,end:9};
it('unions overlapping segments per learner',()=>expect(duration([x,{...x,start:3,end:11},{...x,sid:'b'}])).toBe(18));
it('separates retakes',()=>{
 const rows=[x,{...x,at:'2026-01-02',score:20},{...x,at:'2026-01-03',score:10}];
 expect(['최초','최고','최근'].map(k=>selectAttempts(rows,k)[0].score)).toEqual([undefined,20,10]);
});
it('excludes answers and quotes spreadsheet formulas',()=>{
 const c=csv([{...x,answers:'private',subject:' =cmd'}]);expect(c).not.toContain('private');expect(c).toContain("' =cmd");
});
it('combines variants while preserving different elective subjects',()=>{
 const rows=['기하 · 홀수형','기하 · 짝수형','미적분 · 공통'].map((variant,score)=>({...x,variant,score,paper:'math'}));
 expect(selectAttempts(rows,'최고').map(r=>r.score)).toEqual([1,2]);
});
