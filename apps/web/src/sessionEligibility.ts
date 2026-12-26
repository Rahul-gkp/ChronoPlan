import type {Master} from './api';
import type {Batch,Teacher,Session} from '../../../packages/shared-types';
import {isoDay,weekday,overlaps} from './studioUtils';

/** These directory checks are advisory until the authoritative save transaction.
 * No teacher, subject, branch or batch association is inferred or silently added. */
export type EligibilityIssue={code:string;message:string};
const name=(records:{id:string;name:string}[],id:string)=>records.find(x=>x.id===id)?.name??'Unavailable record';
const subjectName=(m:Master,e:Session)=>e.subjectId?name(m.subjects,e.subjectId):'the selected subject';
function dayOf(m:Master,e:Session){try{return weekday(isoDay(e.start,m.timezone))}catch{return 0}}

export function batchReasons(m:Master,e:Session,b:Batch):string[]{
 const reasons:string[]=[];
 if(!b.active)reasons.push('Archived batch');
 if(b.branchId!==e.branchId)reasons.push('Different branch');
 const day=dayOf(m,e);
 if(day&&!b.operatingDays.includes(day as never))reasons.push('Not an operating day');
 if(e.subjectId&&!b.subjectIds.includes(e.subjectId))reasons.push('Subject not assigned: '+subjectName(m,e));
 return reasons;
}

export function teacherReasons(m:Master,e:Session,t:Teacher):string[]{
 const reasons:string[]=[];
 if(!t.active)reasons.push('Archived teacher');
 if(!t.branchIds.includes(e.branchId))reasons.push('Branch not assigned');
 if(e.subjectId&&!t.subjectIds.includes(e.subjectId))reasons.push('Subject not eligible: '+subjectName(m,e));
 const missing=e.batchIds.filter(id=>!t.batchIds.includes(id));
 if(missing.length)reasons.push('Batch eligibility missing: '+missing.map(id=>name(m.batches,id)).join(', '));
 const day=dayOf(m,e);
 if(day&&t.weeklyOffs.includes(day as never))reasons.push('Weekly off');
 if(m.availability.some(a=>a.teacherId===t.id&&(!a.branchId||a.branchId===e.branchId)&&['unavailable','approved_leave','reserved'].includes(a.state)&&overlaps(a,e)))reasons.push('Unavailable / approved leave / reserved at this time');
 return reasons;
}

/** Only explicitly selected active same-branch batches with missing subject
 * links may be reviewed for manager confirmation. */
export function missingSubjectLinks(m:Master,e:Session):Batch[]{
 if(e.status==='cancelled'||!e.subjectId||!m.subjects.some(s=>s.id===e.subjectId&&s.active)||!m.branches.some(b=>b.id===e.branchId&&b.active))return [];
 return [...new Set(e.batchIds)].flatMap(id=>{
  const b=m.batches.find(b=>b.id===id&&b.active&&b.branchId===e.branchId);
  return b&&!b.subjectIds.includes(e.subjectId!)?[b]:[];
 });
}

export function eligibilityIssues(m:Master,e:Session):EligibilityIssue[]{
 if(e.status==='cancelled')return [];
 const issues:EligibilityIssue[]=[];
 const add=(code:string,message:string)=>issues.push({code,message});
 const type=m.sessionTypes.find(t=>t.id===e.typeId);
 if(!m.branches.some(b=>b.id===e.branchId&&b.active))add('BRANCH','Choose an active branch.');
 if(e.subjectId&&!m.subjects.some(s=>s.id===e.subjectId&&s.active))add('INVALID_SUBJECT','Choose an active subject or None.');
 if(!type)add('SESSION_TYPE','Choose a session type.');
 if(type?.batchRequired&&!e.batchIds.length)add('BATCH_REQUIRED','Select at least one batch.');
 if(type?.teacherRequired&&!e.teacherIds.length)add('TEACHER_REQUIRED','Select an eligible teacher.');
 if((type?.roomRequired||(m.roomsRequired&&type?.blocksResources))&&!e.roomIds.length)add('ROOM_REQUIRED','Select a classroom; configure a verified classroom first if none are available.');
 for(const id of e.batchIds){
  const b=m.batches.find(x=>x.id===id);
  if(!b){add('BATCH_ELIGIBILITY','Remove unavailable batch selection.');continue}
  for(const reason of batchReasons(m,e,b))add(reason.startsWith('Subject not assigned:')?'BATCH_SUBJECT':'BATCH_ELIGIBILITY',b.name+': '+reason+'.');
 }
 for(const id of e.teacherIds){
  const t=m.teachers.find(x=>x.id===id);
  if(!t){add('TEACHER_ELIGIBILITY','Remove unavailable teacher selection.');continue}
  for(const reason of teacherReasons(m,e,t))add(reason.startsWith('Subject not eligible:')?'TEACHER_SUBJECT':reason.startsWith('Batch eligibility missing:')?'TEACHER_BATCH':'TEACHER_ELIGIBILITY',t.name+': '+reason+'.');
 }
 const selectedRooms=e.roomIds.map(id=>m.rooms.find(r=>r.id===id));
 for(const r of selectedRooms)if(!r||!r.active||r.branchId!==e.branchId)add('ROOM_ELIGIBILITY',(r?.name??'Unavailable room')+': remove archived or different-branch classroom.');
 if(selectedRooms.length&&selectedRooms.every(r=>!!r&&r.active&&r.branchId===e.branchId)){
  const seats=selectedRooms.reduce((n,r)=>n+(r?.capacity??0),0);
  const strength=e.batchIds.reduce((n,id)=>n+(m.batches.find(b=>b.id===id)?.strength??0),0);
  if(seats<strength)add('ROOM_CAPACITY','Combined batch strength '+strength+' exceeds selected classroom capacity '+seats+'.');
 }
 return issues;
}

export function sessionErrorMessage(error:unknown){
 const raw=error instanceof Error?error.message:String(error);
 if(raw.includes('BATCH_SUBJECT')||/subject is not assigned to (this )?batch|subject not assigned to batch/i.test(raw))return 'A selected batch does not have this subject assigned. Check every batch (including combined groups), confirm the subject link below as a manager, or ask your manager to update Master data → Batches → Subjects. Reload master data if you recently made changes.';
 if(raw.includes('TEACHER_SUBJECT'))return 'A selected teacher is not eligible for this subject. Choose an eligible teacher or ask your manager to verify Master data → Teachers → Eligible subjects.';
 if(raw.includes('TEACHER_BATCH'))return 'A selected teacher is not assigned to every selected batch. Choose an eligible teacher or have your manager verify Master data → Teachers → Eligible batches.';
 return raw;
}
