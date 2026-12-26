import {describe,it,expect} from 'vitest';
import type {Session,ScheduleVersion} from '../../../packages/shared-types';
import {assertRestorable,compareVersions,decodeArchive,isMonday} from './v7BackupHistory';
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const entry=(n:number,extra:Partial<Session>={}):Session=>({id:id(n),branchId:id(10),subjectId:id(11),typeId:id(12),batchIds:[id(13),id(14)],teacherIds:[id(15)],roomIds:[id(16)],title:'Class',start:'2027-01-04T09:00:00+05:30',end:'2027-01-04T10:00:00+05:30',locked:false,status:'scheduled',...extra});
const version=(entries:Session[]):ScheduleVersion=>({id:id(20),weekStart:'2027-01-04',state:'published',revision:3,entries});
const archive=(v:ScheduleVersion=version([entry(1)]))=>({format:'chronoplan-academic-backup',schemaVersion:1,createdAt:'2026-12-26T12:00:00Z',organizationId:id(100),organizationName:'Fictional',timezone:'Asia/Kolkata',master:{teachers:[]},versions:[v]});
describe('V7 compare immutable timetable plans',()=>{
 it('normalises association order, timestamp offset and fresh cloned identifiers',()=>{
  const a=entry(1),b=entry(2,{batchIds:[id(14),id(13)],start:'2027-01-04T03:30:00Z',end:'2027-01-04T04:30:00.000000Z'});
  expect(compareVersions([a],[b])).toEqual({unchanged:1,added:0,removed:0,modified:0,changes:[]});
 });
 it('matches stable IDs and highlights real teacher, room, timing, status and title edits',()=>{
  const a=entry(1),b=entry(1,{teacherIds:[id(17)],roomIds:[id(18)],start:'2027-01-04T11:00:00+05:30',end:'2027-01-04T12:00:00+05:30',locked:true,status:'cancelled',title:'New'});
  const diff=compareVersions([a],[b],(k,id)=>k+':'+id);
  expect(diff.modified).toBe(1);expect(diff.changes[0].fields.map(x=>x.field)).toEqual(expect.arrayContaining(['Teacher'+'s','Classrooms','Starts','Ends','Plan status','Title','Locked']));
  expect(diff.changes[0].fields.find(x=>x.field==='Teachers')?.after).toBe('teacherIds:'+id(17));
 });
 it('matches one unambiguous same academic class after a clone and reschedule',()=>{
  const diff=compareVersions([entry(1)],[entry(2,{start:'2027-01-04T11:00:00+05:30',end:'2027-01-04T12:00:00+05:30'})]);
  expect(diff.modified).toBe(1);expect(diff.added+diff.removed).toBe(0);
 });
 it('never guesses among recurring duplicate classes with no definitive matching keys',()=>{
  const a=[entry(1),entry(2,{start:'2027-01-05T09:00:00+05:30',end:'2027-01-05T10:00:00+05:30'})];
  const b=[entry(3,{start:'2027-01-06T09:00:00+05:30',end:'2027-01-06T10:00:00+05:30'}),entry(4,{start:'2027-01-07T09:00:00+05:30',end:'2027-01-07T10:00:00+05:30'})];
  const d=compareVersions(a,b);expect(d.modified).toBe(0);expect(d.added).toBe(2);expect(d.removed).toBe(2);
 });
 it('accounts for exact duplicate multiplicity',()=>{
  const d=compareVersions([entry(1),entry(2)],[entry(3)]);expect(d.unchanged).toBe(1);expect(d.removed).toBe(1);
 });
});
describe('V7 archive input boundaries',()=>{
 it('accepts valid same-organisation archive and drops unexpected session attributes',()=>{
  const raw=archive(version([{...entry(1),actualStatus:'confirmed_completed'}]));
  const decoded=decodeArchive(JSON.stringify(raw),id(100));expect(decoded.versions[0].entries[0].actualStatus).toBeUndefined();expect(decoded.versions[0].entries[0].teacherIds).toEqual([id(15)]);expect(()=>assertRestorable(decoded.versions[0])).not.toThrow();
 });
 it('rejects foreign tenant, unsupported archive, duplicates and malformed date or offsets',()=>{
  const raw=archive();expect(()=>decodeArchive(JSON.stringify(raw),id(101))).toThrow(/different organisation/);
  expect(()=>decodeArchive(JSON.stringify({...raw,schemaVersion:2}),id(100))).toThrow(/Unsupported/);
  expect(()=>decodeArchive(JSON.stringify(archive(version([entry(1),entry(1)]))),id(100))).toThrow(/Duplicate/);
  expect(()=>decodeArchive(JSON.stringify(archive(version([entry(1,{start:'2027-01-04T09:00:00'})]))),id(100))).toThrow(/invalid session/);
  expect(()=>decodeArchive(JSON.stringify(archive(version([entry(1,{teacherIds:[id(15),id(15)]})]))),id(100))).toThrow(/invalid session/);
  expect(isMonday('2027-02-31')).toBe(false);expect(isMonday('2027-01-05')).toBe(false);expect(isMonday('2027-01-04')).toBe(true);
 });
 it('bounds restore independently of archive size',()=>{expect(()=>assertRestorable(version(Array.from({length:2001},(_,n)=>entry(n))))).toThrow(/2,000/)});
});
