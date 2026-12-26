import {describe,it,expect} from 'vitest';
import {masterEntries,masterNames,masterWeek} from './masterScheduleUtils';
import type {PublishedEntry} from './PublishedSchedule';
const base={id:'a',title:'Lecture',start:'2027-01-04T05:00:00Z',end:'2027-01-04T06:00:00Z',teacherNames:['Teacher'],subject:'Physics',roomNames:[],batchNames:['A','B'],branch:'Main',status:'scheduled',type:'Lecture'} satisfies PublishedEntry;
const entries=[{...base,id:'b',branch:'Annex',batchNames:['A'],start:'2027-01-05T02:00:00Z'},base,{...base,id:'c',batchNames:['C'],status:'cancelled',start:'2027-01-03T20:00:00Z'}];
describe('public master schedule grouping',()=>{
 it('filters by branch and combined batch membership without duplicating sessions',()=>{
  expect(masterEntries(entries,'Main','A').map(x=>x.id)).toEqual(['a']);
  expect(masterEntries(entries,'','A').map(x=>x.id)).toEqual(['a','b']);
  expect(masterNames(entries.flatMap(e=>e.batchNames))).toEqual(['A','B','C']);
 });
 it('uses the organisation local date and retains cancellations',()=>{
  const days=masterWeek(entries,'2027-01-04','Asia/Kolkata');
  expect(days.length).toBe(7);
  expect(days[0].entries.map(e=>e.id)).toEqual(['c','a']);
  expect(days[1].entries.map(e=>e.id)).toEqual(['b']);
  expect(days[0].entries[0].status).toBe('cancelled');
 });
});
