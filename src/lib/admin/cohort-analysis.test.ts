import {it,expect} from 'vitest';
import type {Fact} from './academic';
import {band,changes,goals,learners,mockAverage,study,weighted} from './cohort-analysis';

const today='2026-12-18';
const fact:Fact={sid:'student',date:today,kind:'모의고사',at:today,grade:1,examId:'2026-11',score:90};
const papers=['국어','영어','수학'].map(subject=>({...fact,paper:subject,subject}));
it('requires three comparable core grades in a single exam',()=>{
 expect(mockAverage(papers)).toBe(1);
 expect(mockAverage(papers.slice(0,2))).toBeUndefined();
 expect(mockAverage([...papers.slice(0,2),{...papers[2],examId:'different'}])).toBeUndefined();
 expect(mockAverage([...papers.slice(0,2),{...papers[2],worst:2}])).toBeUndefined();
});
it('chooses one attempt per student and counts incomplete recent exams separately',()=>{
 const retry={...papers[0],grade:4,score:60,at:'2026-12-18T17:00:00Z'};
 expect(learners([...papers,retry],'최근',today)[0].average).toBe(2);
 expect(learners([...papers,retry],'최고',today)[0].average).toBe(1);
 expect(learners([...papers,{...retry,examId:'new'}],'최근',today)[0].average).toBeUndefined();
});
it('deduplicates multiple departments for one university',()=>{
 const a=learners(['법학','영어','법학'].map(division=>({...fact,kind:'목표',division,university:'학교'})),'최근',today);
 expect(goals(a)[0].list.length).toBe(1);
 expect(goals(a,true).length).toBe(2);
});
it('weights valid grades by credits without pooling schemes or curricula',()=>{
 const a={...fact,credits:2,scheme:'rank5',curriculum:'2022'};
 expect(weighted([a,{...a,credits:1,grade:4}])).toBe(2);
 expect(weighted([a,{...a,scheme:'rank9'}])).toBeUndefined();
 expect(weighted([a,{...a,curriculum:'2015'}])).toBeUndefined();
 expect(weighted([{...a,credits:undefined}])).toBeUndefined();
});
it('unions overlapping time, respects dates and distinguishes absence from zero',()=>{
 const a={...fact,kind:'공부',start:0,end:10*3600000};
 expect(study([a,a],today)).toBe(a.end);
 expect(band(a.end)).toBe('10시간 이상 30시간 미만');
 expect(band(study([{...a,date:'2026-11-18'}],today))).toBe('미기록');
 expect(study([{...a,end:0}],today)).toBe(0);
 expect(band(150*3600000)).toBe('150시간 이상');
});
it('only pairs comparable attempts with both prior time windows',()=>{
 const prior=papers.map(p=>({...p,date:'2026-11-18',at:'2026-11-18',examId:'prior',paper:'old-'+p.paper,grade:3}));
 const work={...fact,kind:'공부',start:0,end:7200000,date:'2026-12-17'};
 const rows=[...papers,...prior,work];
 expect(changes(learners(rows,'최근',today))).toHaveLength(0);
 expect(changes(learners([...rows,{...work,date:'2026-11-17',end:3600000}],'최근',today))).toMatchObject([{grade:-2,hours:1}]);
});
