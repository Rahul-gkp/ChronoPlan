import type {Master} from './api';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import {isoDay,overlaps,teachersFor,weekday} from './studioUtils';
export type CoverageIssue={teacherId:string;reason:string};
/** One row per affected assigned teacher. Do not infer absence from teacher codes or subject. */
export function affectedTeachers(session:Session,m:Master):CoverageIssue[]{
 if(session.status==='cancelled')return [];
 const day=isoDay(session.start,m.timezone),dow=weekday(day);
 return session.teacherIds.flatMap(teacherId=>{
  const t=m.teachers.find(t=>t.id===teacherId),a=m.availability.filter(a=>a.teacherId===teacherId&&(!a.branchId||a.branchId===session.branchId));
  const blocked=a.find(a=>['unavailable','approved_leave','reserved'].includes(a.state)&&overlaps(a,session));
  if(blocked)return [{teacherId,reason:blocked.state.replaceAll('_',' ')}];
  if(t?.weeklyOffs.includes(dow as never))return [{teacherId,reason:'Weekly off'}];
  const positive=a.filter(x=>x.state==='available'&&isoDay(x.start,m.timezone)===day);
  if(positive.length&&!positive.some(x=>Date.parse(x.start)<=Date.parse(session.start)&&Date.parse(x.end)>=Date.parse(session.end)))return [{teacherId,reason:'Outside recorded availability'}];
  return [];
 });
}
export function replacementCandidates(session:Session,m:Master,version:ScheduleVersion,oldTeacher:string){
 if(version.state!=='draft'||session.locked||session.status==='cancelled'||!session.teacherIds.includes(oldTeacher))return [];
 const allowed=m.requirements.find(r=>r.id===session.requirementId)?.eligibleTeacherIds;
 return teachersFor(session,m,version).filter(c=>!allowed?.length||allowed.includes(c.teacher.id));
}
