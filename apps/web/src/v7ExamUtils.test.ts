import {describe,it,expect} from 'vitest';
import type {Master} from './api';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import {buildExamEntry,capacitySummary,draftCanEditExam,examEntries,examInvigilatorEligible,examRow,examStatus,examTranslate,examTypeOptions,examinationHeaders,invigilationHeaders,invigilationRow,invigilationRows,openExamForm,safeExamCsv} from './v7ExamUtils';
const teacher=(id:string)=>({id,name:id,code:id,active:true,subjectIds:['s'],batchIds:['b1','b2'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:5,maxWeeklyLectures:20,maxDailyMinutes:400,maxConsecutive:4,minBreakMinutes:0,substituteEligible:true,aliases:[]});
const typ={id:'exam',name:'MRTS',code:'MRTS',color:'#4f46e5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true};
const m:Master={timezone:'Asia/Kolkata',branches:[{id:'br',name:'Branch',code:'BR',active:true,open:'08:00',close:'18:00'},{id:'other',name:'Other',code:'O',active:true,open:'08:00',close:'18:00'}],
 subjects:[{id:'s',name:'Physics',code:'P',active:true}],courses:[],teachers:[teacher('t1'),teacher('t2'),{...teacher('limited'),batchIds:['b1']}],
 batches:['b1','b2'].map(id=>({id,name:id,code:id,active:true,branchId:'br',courseId:null,strength:30,subjectIds:['s'],operatingDays:[1,2,3,4,5],maxDailyClasses:5})),
 rooms:['r1','r2'].map(id=>({id,name:id,code:id,active:true,branchId:'br',capacity:35,equipment:[]})),
 slots:[],availability:[],travel:[],requirements:[],sessionTypes:[typ,{...typ,id:'bad',name:'Mock examination',code:'MOCK',blocksResources:false},{...typ,id:'reg',name:'Regular lecture',code:'L'},{...typ,id:'training',name:'Olympiad session',code:'OLY'}],roomsRequired:true,blockedEvents:[]};
const draft:ScheduleVersion={id:'v',state:'draft',weekStart:'2027-01-04',revision:1,entries:[]};
const f={...openExamForm(m,draft),title:'Physics Major test 04',typeId:'exam',branchId:'br',subjectId:'s',day:'2027-01-04',start:'09:00',end:'10:20',batchIds:['b1','b2'],teacherIds:['t1','t2'],roomIds:['r1','r2']};
describe('V7 examination planner domain',()=>{
 it('uses only explicit resource-blocking examination types',()=>expect(examTypeOptions(m).map(t=>t.id)).toEqual(['exam']));
 it('creates a single normalized combined examination with actual UTC timestamps and distinct resource IDs',()=>{
  const e=buildExamEntry(m,draft,{...f,batchIds:['b1','b2','b1']},'new',undefined,'operator');
  expect(e).toEqual({id:'new',title:f.title,typeId:'exam',branchId:'br',subjectId:'s',batchIds:['b1','b2'],teacherIds:['t1','t2'],roomIds:['r1','r2'],start:'2027-01-04T03:30:00.000Z',end:'2027-01-04T04:50:00.000Z',locked:false,status:'scheduled'});
  expect(capacitySummary(m,e.batchIds,e.roomIds)).toEqual({students:60,seats:70,shortfall:0});
 });
 it('rejects invalid capacity, resource-free and non-blocking examination types',()=>{
  expect(()=>buildExamEntry(m,draft,{...f,roomIds:['r1']},'new')).toThrow(/capacity/i);
  expect(()=>buildExamEntry(m,draft,{...f,roomIds:[]},'new')).toThrow(/Classroom/);
  expect(()=>buildExamEntry(m,draft,{...f,teacherIds:[]},'new')).toThrow(/invigilator/);
  expect(()=>buildExamEntry(m,draft,{...f,batchIds:[]},'new')).toThrow(/batch/);
  expect(()=>buildExamEntry(m,draft,{...f,typeId:'bad'},'new')).toThrow(/resource blocking/);
 });
 it('rejects branch, day, time and invigilator eligibility mismatches',()=>{
  expect(()=>buildExamEntry(m,draft,{...f,branchId:'other'},'new')).toThrow(/batch/);
  expect(()=>buildExamEntry(m,draft,{...f,day:'2027-01-11'},'new')).toThrow(/draft week/);
  expect(()=>buildExamEntry(m,draft,{...f,day:'2027-01-09'},'new')).toThrow(/operating day/);
  expect(()=>buildExamEntry(m,draft,{...f,start:'07:00'},'new')).toThrow(/operating hours/);
  expect(()=>buildExamEntry(m,draft,{...f,end:'08:30'},'new')).toThrow(/interval/);
  expect(()=>buildExamEntry(m,draft,{...f,teacherIds:['limited']},'new')).toThrow(/invigilator/);
  expect(examInvigilatorEligible(m.teachers[2],f)).toBe(false);
 });
 it('protects published versions, locked, reported and completed classes',()=>{
  const e=buildExamEntry(m,draft,f,'old');
  expect(draftCanEditExam({...draft,state:'published'},e,'owner')).toBe(false);
  expect(draftCanEditExam(draft,{...e,locked:true},'owner')).toBe(false);
  expect(draftCanEditExam(draft,{...e,actualStatus:'timing_change_requested'},'owner')).toBe(false);
  expect(draftCanEditExam(draft,{...e,status:'confirmed_completed'},'owner')).toBe(false);
  expect(draftCanEditExam(draft,e,'teacher')).toBe(false);
  expect(()=>buildExamEntry(m,{...draft,state:'published'},f,'new')).toThrow(/draft/);
 });
 it('retains edit identity and explicitly cancels only an existing draft exam',()=>{
  const e=buildExamEntry(m,draft,f,'old'),v={...draft,entries:[e]};
  const edit=openExamForm(m,v,e);
  expect(edit.batchIds).toEqual(e.batchIds);
  expect(edit.start).toBe('09:00');
  expect(buildExamEntry(m,v,{...edit,status:'cancelled'},e.id,e).status).toBe('cancelled');
  expect(()=>buildExamEntry(m,draft,{...f,status:'cancelled'},'new')).toThrow(/scheduled examination/);
 });
 it('filters schedule by branch/date; duty lists count each teacher once and mark unassigned',()=>{
  const e=buildExamEntry(m,draft,f,'old');
  const cancelled={...e,id:'cancel',status:'cancelled' as const,teacherIds:[]};
  const other:Session={...e,id:'other',branchId:'other'};
  const regular={...e,id:'regular',typeId:'reg'};
  const v={...draft,entries:[other,e,regular,cancelled]};
  const visible=examEntries(m,v,'br','2027-01-04');
  expect(visible.map(r=>r.id)).toEqual(['cancel','old']);
  const duties=invigilationRows(m,visible);
  expect(duties.map(d=>d.teacher).sort()).toEqual(['Unassigned','t1','t2'].sort());
  expect(examStatus(cancelled)).toBe('Cancelled');
  expect(invigilation_dummy()).toBe(true);
  expect(examRow(m,e)).toHaveLength(examinationHeaders.length);
  expect(invigilationRow(m,duties[0])).toHaveLength(invigilationHeaders.length);
  function invigilation_dummy(){return duties.some(d=>d.teacherId==='t1'&&d.exam.roomIds.length===2)}
 });
 it('localises fixed labels without changing teacher or examination names',()=>{expect(examTranslate('hi','Examination planner')).toBe('परीक्षा योजना');expect(examTranslate('hi','MRTS 04')).toBe('MRTS 04');expect(examTranslate('en','Examination planner')).toBe('Examination planner')});
 it('quotes commas/quotes and defuses spreadsheet formulas',()=>{
  const s=safeExamCsv([['=HYPERLINK("evil")','\t@evil','Notes, Room A','normal']]);
  expect(s).toContain('"\'=HYPERLINK(""evil"")"');
  expect(s).toContain('"\'\t@evil"');
  expect(s).toContain('"Notes, Room A"');
 });
});
