import {describe,expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ScheduleVersion,Session,Teacher} from '../../../packages/shared-types';
import type {Master} from './api';
import {mapRows,timetableColumns,type Sheet} from './importCore';
import {extractMatrix,extractLayout,type PdfCell} from './pdfLayout';
import ImportSourceEvidence,{highlightRect,sourceColumns} from './ImportSourceEvidence';
import {quickAdjustments} from './mobileAdjustments';
import {affectedTeachers,replacementCandidates} from './coverage';
const sheet:Sheet={name:'Test sheet',rows:[['Date','TIME','B1','B2'],['28-12-2026','9:00 AM - 10:00 AM','Teacher A',''],['','10:00 AM - 11:00 AM','X','']],merges:[{top:1,left:2,bottom:1,right:3}],notes:[]};
const teacher=(id:string):Teacher=>({id,name:id,code:id,active:true,subjectIds:['subject'],batchIds:['batch'],branchIds:['branch'],weeklyOffs:[],maxDailyLectures:6,maxWeeklyLectures:30,maxDailyMinutes:540,maxConsecutive:4,minBreakMinutes:0,substituteEligible:true,aliases:[]});
const session:Session={id:'entry',branchId:'branch',subjectId:'subject',batchIds:['batch'],teacherIds:['a','b'],roomIds:[],typeId:'regular',title:'Test class',locked:false,status:'scheduled',start:'2026-12-28T09:00:00+05:30',end:'2026-12-28T10:00:00+05:30',requirementId:'req'};
const version:ScheduleVersion={id:'draft',weekStart:'2026-12-28',state:'draft',revision:1,entries:[session]};
const master:Master={timezone:'Asia/Kolkata',branches:[],subjects:[],courses:[],teachers:[teacher('a'),teacher('b'),teacher('c'),teacher('d')],batches:[],rooms:[],slots:[],availability:[],travel:[],requirements:[{id:'req',branchId:'branch',batchIds:['batch'],subjectId:'subject',durationMinutes:60,count:1,priority:1,eligibleTeacherIds:['c']}],sessionTypes:[],roomsRequired:false,blockedEvents:[]};
describe('V6 original source review',()=>{
 it('keeps normalized source row coordinates even across blank rows',()=>{
  const rows=mapRows(sheet,0,{date:'0'},timetableColumns);
  expect(rows[0].evidence).toEqual({kind:'sheet',row:1,header:0});
 });
 it('retains merged spreadsheet range and leaves extracted records unselected',()=>{
  const rows=extractMatrix(sheet,0).rows;
  expect(rows[0].evidence).toEqual({kind:'sheet',row:1,header:0,column:2,lastColumn:3});
  expect(rows.every(r=>!r.reviewed&&!r.included)).toBe(true);
  expect(rows.some(r=>r.notes.some(n=>n.includes('blocked/no-class')))).toBe(true);
  const html=renderToStaticMarkup(createElement(ImportSourceEvidence,{row:rows[0],file:null,sheet}));
  expect(html).toContain('source-highlight');expect(html).toContain('Teacher A');
 });
 it('provides page and native cell coordinates for PDF evidence without assigning missing metadata',()=>{
  const cell=(text:string,left:number,right:number,bottom:number,top:number):PdfCell=>({text,left,right,bottom,top,bounded:true,rotated:false});
  const cells=[cell('TIME',30,60,90,100),cell('B1',60,90,90,100),cell('28-12-2026',0,30,70,90),cell('9:00 AM - 10:00 AM',30,60,70,90),cell('T1',60,90,70,90)];
  const r=extractLayout(cells,2,100).rows[0];
  expect(r.evidence).toEqual({kind:'pdf',page:2,rect:[60,70,90,90]});
  expect(r.fields.subject).toBe('');expect(r.fields.branch).toBe('');expect(r.included).toBe(false);
 });
 it('constrains highlight to canvas bounds and handles rotated/reversed viewport rectangles',()=>{
  expect(highlightRect([50,40,-10,10],100,100)).toEqual({left:0,top:10,width:50,height:30});
  expect(highlightRect([200,200,300,300],100,100)).toBeNull();
  expect(sourceColumns(sheet,{kind:'sheet',row:1,header:0,column:2,lastColumn:3})).toEqual([0,1,2,3]);
 });
});
describe('V6 mobile reviewed adjustments',()=>{
 it('proposes one-tap time and duration changes without mutating the draft',()=>{
  const choices=quickAdjustments(session,version,master);
  const later=choices.find(x=>x.key==='later'),longer=choices.find(x=>x.key==='longer');
  expect(Date.parse(later!.entry.start)-Date.parse(session.start)).toBe(15*60000);
  expect(longer?.entry.requirementId).toBeUndefined();
  expect(session.requirementId).toBe('req');
  expect(choices.some(x=>x.key==='previous')).toBe(false);
 });
 it('does not offer changes to locked, canceled or published sessions',()=>{
  expect(quickAdjustments({...session,locked:true},version,master)).toEqual([]);
  expect(quickAdjustments({...session,status:'cancelled'},version,master)).toEqual([]);
  expect(quickAdjustments(session,{...version,state:'published'},master)).toEqual([]);
 });
});
describe('V6 teacher-specific quick coverage',()=>{
 it('identifies the absent co-teacher rather than defaulting to the first assigned teacher',()=>{
  const m:Master={...master,teachers:master.teachers.map(t=>t.id==='b'?{...t,weeklyOffs:[1]}:t)};
  expect(affectedTeachers(session,m)).toEqual([{teacherId:'b',reason:'Weekly off'}]);
  expect(affectedTeachers({...session,status:'cancelled'},m)).toEqual([]);
 });
 it('reports scoped leave and insufficient availability, ignoring other branches',()=>{
  const m:Master={...master,availability:[
   {id:'1',teacherId:'a',branchId:'other',state:'approved_leave',start:session.start,end:session.end},
   {id:'2',teacherId:'a',branchId:'branch',state:'available',start:session.start,end:'2026-12-28T09:30:00+05:30'},
   {id:'3',teacherId:'b',state:'approved_leave',start:session.start,end:session.end},
  ]};
  expect(affectedTeachers(session,m)).toEqual([{teacherId:'a',reason:'Outside recorded availability'},{teacherId:'b',reason:'approved leave'}]);
 });
 it('respects lecture-specific teacher allowlists and immutable published versions',()=>{
  expect(replacementCandidates(session,master,version,'b').map(c=>c.teacher.id)).toEqual(['c']);
  expect(replacementCandidates(session,master,version,'not assigned')).toEqual([]);
  expect(replacementCandidates(session,master,{...version,state:'published'},'b')).toEqual([]);
 });
});
