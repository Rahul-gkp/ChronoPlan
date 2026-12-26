import {describe,expect,it} from 'vitest';
import type {Master} from './api';
import type {Session} from '../../../packages/shared-types';
import {batchReasons,teacherReasons,missingSubjectLinks,eligibilityIssues,sessionErrorMessage} from './sessionEligibility';

const m={timezone:'Asia/Kolkata',branches:[{id:'ho',active:true,name:'Head Office'},{id:'k',active:true,name:'Annex'}],subjects:[{id:'s',name:'Physics',active:true},{id:'old',name:'Old',active:false}],
 batches:[{id:'a',name:'Batch A',active:true,branchId:'ho',strength:25,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7]},{id:'b',name:'Batch B',active:true,branchId:'ho',strength:30,subjectIds:[],operatingDays:[1,2,3,4,5,6,7]},{id:'other',name:'Annex batch',active:true,branchId:'k',strength:25,subjectIds:[],operatingDays:[1,2,3,4,5,6,7]},{id:'archive',name:'Archived batch',active:false,branchId:'ho',subjectIds:[],operatingDays:[1,2,3,4,5,6,7]}],
 teachers:[{id:'t',name:'Teacher A',active:true,subjectIds:['s'],batchIds:['a','b'],branchIds:['ho'],weeklyOffs:[]},{id:'bad',name:'Teacher B',active:true,subjectIds:[],batchIds:['a'],branchIds:['k'],weeklyOffs:[1]}],
 rooms:[{id:'r',name:'Room 1',capacity:40,active:true,branchId:'ho'}],availability:[],roomsRequired:false,sessionTypes:[{id:'regular',teacherRequired:true,batchRequired:true,roomRequired:false,blocksResources:true}]} as unknown as Master;
const e={id:'e',branchId:'ho',subjectId:'s',typeId:'regular',batchIds:['a','b'],teacherIds:['t'],roomIds:[],title:'Combined Physics',start:'2027-01-04T09:00:00+05:30',end:'2027-01-04T10:00:00+05:30',status:'scheduled',locked:false} as Session;

describe('manual session eligibility guidance',()=>{
 it('identifies missing subject for every selected batch without inventing any mapping',()=>{
  expect(missingSubjectLinks(m,e).map(x=>x.id)).toEqual(['b']);
  expect(eligibilityIssues(m,e)).toEqual([{code:'BATCH_SUBJECT',message:'Batch B: Subject not assigned: Physics.'}]);
  expect(m.batches[1].subjectIds).toEqual([]);
  expect(missingSubjectLinks(m,{...e,batchIds:['b','other','archive','b']}).map(x=>x.id)).toEqual(['b']);
  expect(missingSubjectLinks(m,{...e,subjectId:'old'})).toEqual([]);
  expect(missingSubjectLinks(m,{...e,subjectId:null})).toEqual([]);
 });
 it('explains incompatible branch, archived or unavailable batch, subject and combined teacher eligibility',()=>{
  expect(batchReasons(m,e,m.batches[2])).toContain('Different branch');
  expect(batchReasons(m,e,m.batches[3])).toContain('Archived batch');
  expect(teacherReasons(m,e,m.teachers[0])).toEqual([]);
  expect(teacherReasons(m,e,m.teachers[1])).toEqual(['Branch not assigned','Subject not eligible: Physics','Batch eligibility missing: Batch B','Weekly off']);
  expect(eligibilityIssues(m,{...e,teacherIds:['bad']}).map(x=>x.code)).toContain('TEACHER_BATCH');
  expect(eligibilityIssues(m,{...e,teacherIds:['unknown'],batchIds:['unknown']}).map(x=>x.code)).toContain('TEACHER_ELIGIBILITY');
 });
 it('does not require a room when allocation is optional; linked combined subject enables valid save, server still controls conflicts',()=>{
  const updated={...m,batches:m.batches.map(b=>b.id==='b'?{...b,subjectIds:['s']}:b)};
  expect(eligibilityIssues(updated,e)).toEqual([]);
  expect(eligibilityIssues({...updated,roomsRequired:true},e).map(x=>x.code)).toContain('ROOM_REQUIRED');
  expect(eligibilityIssues(updated,{...e,roomIds:['r']}).map(x=>x.code)).toContain('ROOM_CAPACITY');
  expect(eligibilityIssues(m,{...e,status:'cancelled',teacherIds:[]})).toEqual([]);
  expect(teacherReasons({...m,availability:[{id:'leave',teacherId:'t',state:'approved_leave',start:e.start,end:e.end}]},e,m.teachers[0])).toContain('Unavailable / approved leave / reserved at this time');
 });
 it('translates server validation codes into actionable repair guidance',()=>{
  expect(sessionErrorMessage(Error('BATCH_SUBJECT: Subject is not assigned to this batch'))).toContain('every batch');
  expect(sessionErrorMessage('TEACHER_BATCH')).toContain('Eligible batches');
  expect(sessionErrorMessage(Error('Draft changed'))).toBe('Draft changed');
 });
});
