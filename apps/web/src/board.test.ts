import {describe,it,expect} from 'vitest';
import {boardGroups,teacherWeekSummary,type BoardEntry} from './boardUtils';
const e=(id:string,start:string,end:string,status='scheduled',type='Regular lecture'):BoardEntry=>({id,start,end,status,type,title:id,subject:id,teacherNames:[],roomNames:[],batchNames:[]});
const now=Date.parse('2026-12-25T03:00:00Z');
describe('published reception board',()=>{
 it('uses actual timestamps and excludes cancellations from scheduled current/upcoming',()=>{
  const entries=[e('active','2026-12-25T02:30Z','2026-12-25T03:30Z'),e('past','2026-12-25T01:00Z','2026-12-25T03:00Z'),e('next','2026-12-25T04:00Z','2026-12-25T05:00Z','scheduled','MRTS'),e('cancel','2026-12-25T05:00Z','2026-12-25T06:00Z','cancelled'),e('future','2026-12-26T02:30Z','2026-12-26T03:30Z'),e('invalid','bad','bad')];
  const g=boardGroups(entries,now);
  expect(g.current.map(x=>x.id)).toEqual(['active']);expect(g.upcoming.map(x=>x.id)).toEqual(['next']);expect(g.exams.map(x=>x.id)).toEqual(['next']);expect(g.cancelled.map(x=>x.id)).toEqual(['cancel']);
 });
 it('uses organisation local day at midnight',()=>{
  const g=boardGroups([e('early','2026-12-25T19:00Z','2026-12-25T20:00Z')],Date.parse('2026-12-25T18:31Z'),'Asia/Kolkata');
  expect(g.upcoming.map(x=>x.id)).toEqual(['early']);
 });
 it('distinguishes weekly scheduled classes and confirmed actual reports',()=>{
   const entries=[{start:'2026-12-25T02:30Z',status:'scheduled',actual:null},{start:'2026-12-25T03:30Z',status:'scheduled',actual:'confirmed_completed'},{start:'2026-12-26T03:30Z',status:'scheduled',actual:'reported_cancelled'},{start:'2026-12-25T04:30Z',status:'cancelled',actual:null}];
   expect(teacherWeekSummary(entries,now)).toEqual({today:2,weekly:3,confirmed:1,cancelled:1});
 });
});
