import {describe,it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import V9TestLab from './V9TestLab';
import {starterLab,generateLab,validateLabConfig,validateLabSessions,labWeeks,labCoverage,timeMinutes,dayOfWeek,type LabSession} from './v9TestLab';
const week={start:'2027-01-04',end:'2027-01-10'};
describe('V9 fictional local timetable lab',()=>{
 it('renders the local-only starter rule editor and test action controls',()=>{
  const html=renderToStaticMarkup(createElement(V9TestLab));expect(html).toContain('TEST ONLY');expect(html).toContain('Generate Test Timetable');expect(html).toContain('Weekly lecture targets');expect(html).toContain('never writes to your database');expect(html).toContain('Download TEST CSV');
 });
 it('generates complete, conflict-checked fictional draft with reproducible randomized seed',()=>{
  const config=starterLab(),one=generateLab(config,week,13),two=generateLab(config,week,13),three=generateLab(config,week,21);
  expect(one.issues).toEqual([]);expect(one.sessions.length).toBe(60);expect(one.target).toBe(60);expect(one.missing).toEqual([]);
  expect(one).toEqual(two);expect(one.sessions).not.toEqual(three.sessions);expect(three.issues).toEqual([]);
  expect(one.sessions.every(x=>x.id.startsWith('demo-session-')&&x.teacherId.startsWith('demo-teacher-'))).toBe(true);
 });
 it('honors capacity, branch, teacher availability and working-day rules',()=>{
  const c=starterLab();c.rooms=c.rooms.map(r=>({...r,capacity:20}));const result=generateLab(c,week,1);
  expect(result.sessions).toHaveLength(0);expect(result.missing.reduce((sum,m)=>sum+m.missing,0)).toBe(60);expect(result.issues).toEqual([]);
  const c2=starterLab();const s=generateLab(c2,week,1).sessions[0];const r=c2.requirements.find(x=>x.id===s.requirementId)!;const batch=c2.batches.find(x=>x.id===r.batchId)!;
  const badRoom=c2.rooms.find(x=>x.branchId!==batch.branchId)!;
  expect(validateLabSessions(c2,week,[{...s,roomId:badRoom.id}]).join(' ')).toContain('Room campus or capacity');
  const teacher=c2.teachers.find(x=>x.id===s.teacherId)!;teacher.offDays=[dayOfWeek(s.date)];
  expect(validateLabSessions(c2,week,[s]).join(' ')).toContain('Teacher is off');
 });
 it('rejects overlapping teacher, batch, room and out-of-range manual edits',()=>{
  const c=starterLab(),s=generateLab(c,week,42).sessions[0];
  const issues=validateLabSessions(c,week,[s,{...s,id:'demo-session-duplicate'}]).join(' ');
  expect(issues).toContain('Teacher overlaps');expect(issues).toContain('Batch overlaps');expect(issues).toContain('Room overlaps');
  expect(validateLabSessions(c,week,[{...s,date:'2027-01-11'}]).join(' ')).toContain('Date is outside');
  expect(validateLabSessions(c,week,[{...s,id:'production-session'}]).join(' ')).toContain('Only fictional');
 });
 it('reports a partial solution for impossible workload and does not relax limits',()=>{
  const c=starterLab();c.teachers.forEach(t=>{t.maxDaily=1;t.maxWeekly=1});
  const result=generateLab(c,week,4);expect(result.sessions.length).toBeLessThan(result.target);expect(result.issues).toEqual([]);
  expect(new Set(result.sessions.map(x=>x.teacherId)).size).toEqual(result.sessions.length);
 });
 it('checks weekly limits and actual campus travel even on non-overlapping manual sessions',()=>{
  const c=starterLab(),teacher=c.teachers[0],batchA=c.batches[0],batchB=c.batches[3],rA=c.requirements.find(r=>r.batchId===batchA.id&&r.subjectId===teacher.subjectIds[0])!,rB=c.requirements.find(r=>r.batchId===batchB.id&&r.subjectId===teacher.subjectIds[0])!;
  const a:LabSession={id:'demo-session-x',date:week.start,requirementId:rA.id,start:'09:00',teacherId:teacher.id,roomId:c.rooms.find(r=>r.branchId===batchA.branchId)!.id};
  const b:LabSession={id:'demo-session-y',date:week.start,requirementId:rB.id,start:'10:00',teacherId:teacher.id,roomId:c.rooms.find(r=>r.branchId===batchB.branchId)!.id};
  expect(validateLabSessions(c,week,[a,b]).join(' ')).toContain('Insufficient teacher campus travel');
  expect(validateLabSessions(c,week,[a,{...b,start:'10:30'}])).toEqual([]);
  teacher.maxWeekly=1;expect(validateLabSessions(c,week,[a,{...b,start:'10:30'}]).join(' ')).toContain('weekly limit');
 });
 it('supports ranges crossing weeks, rejects invalid settings, and reports exact deficits',()=>{
  const c=starterLab(),range={start:'2027-01-03',end:'2027-01-10'};expect(labWeeks(range).length).toBe(2);
  const result=generateLab(c,range,2);expect(result.target).toBe(120);expect(result.issues).toEqual([]);
  expect(labCoverage(c,range,result.sessions).reduce((n,x)=>n+x.missing,0)).toBe(result.target-result.sessions.length);
  expect(generateLab(c,{start:'2027-02-30',end:'2027-03-02'},1).issues[0]).toMatch(/valid date range/);
  c.branches[0].slotStep=0;expect(validateLabConfig(c,week).join(' ')).toContain('slot spacing');
 });
 it('never puts an assigned lecture outside opening hours or teacher eligibility',()=>{
  const c=starterLab(),result=generateLab(c,{start:'2027-01-04',end:'2027-01-17'},999);
  expect(result.issues).toEqual([]);for(const s of result.sessions){
   const r=c.requirements.find(x=>x.id===s.requirementId)!,batch=c.batches.find(x=>x.id===r.batchId)!,branch=c.branches.find(x=>x.id===batch.branchId)!,t=c.teachers.find(x=>x.id===s.teacherId)!;
   expect(t.subjectIds).toContain(r.subjectId);expect(t.batchIds).toContain(batch.id);expect(timeMinutes(s.start)).toBeGreaterThanOrEqual(timeMinutes(branch.open));expect(timeMinutes(s.start)+r.duration).toBeLessThanOrEqual(timeMinutes(branch.close));
  }
 });
});
