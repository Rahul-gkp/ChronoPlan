import {describe,it,expect} from 'vitest';
import {dayInZone,preferredVersion,summarize} from './Dashboard';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
const base={id:'s',branchId:'a',subjectId:null,batchIds:['b'],teacherIds:['t'],roomIds:[],typeId:'regular',title:'Test',locked:false,status:'scheduled',start:'2026-12-21T10:00:00+05:30',end:'2026-12-21T11:00:00+05:30'} satisfies Session;
describe('dashboard calendar and statuses',()=>{
 it('uses India time for date rollover',()=>expect(dayInZone('2026-12-20T20:00:00Z')).toBe('2026-12-21'));
 it('prefers a published version covering the date instead of a newer draft',()=>{
  const vs:ScheduleVersion[]=[{id:'v2',weekStart:'2026-12-21',state:'draft',revision:7,entries:[]},{id:'v1',weekStart:'2026-12-21',state:'published',revision:1,entries:[]},{id:'other',weekStart:'2026-12-28',state:'published',revision:8,entries:[]}];
  expect(preferredVersion(vs,'2026-12-24')?.id).toBe('v1');expect(preferredVersion(vs,'2026-12-20')).toBeUndefined();
 });
 it('does not infer completion from elapsed scheduled time or draft status',()=>{
  const now=Date.parse('2026-12-21T12:00:00+05:30');
  const entries:Session[]=[base,{...base,id:'actual',actualStatus:'confirmed_completed'},{...base,id:'cancelled',status:'cancelled'},{...base,id:'running',start:'2026-12-21T11:30:00+05:30',end:'2026-12-21T12:30:00+05:30'},{...base,id:'future',start:'2026-12-21T14:00:00+05:30',end:'2026-12-21T15:00:00+05:30'}];
  expect(summarize(entries,now)).toEqual({planned:4,completed:1,cancelled:1,running:1,upcoming:1})
 });
});
