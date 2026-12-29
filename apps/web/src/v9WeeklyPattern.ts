import type {Session} from '../../../packages/shared-types';
import {addDay,isoDay,localTime,mins,weekday} from './studioUtils';
import type {WeeklyContext} from './v8Weekly';

export type TemplateMeta={id:string;name:string;weekStart:string;revision:number;entryCount:number;createdAt:string;active:boolean};
export type PatternSource={id:string;name:string;weekStart:string;revision:number;timezone:string;entries:Session[]};
export type PatternItem={entry:Session;reason?:string};
export type PatternReview={source:PatternSource;eligible:Session[];excluded:PatternItem[];signature:string};
const regular=(code:string)=>['regular','lecture','regular lecture'].includes(code.toLowerCase().trim());
const same=(a:string[],b:string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
const clock=(x:string)=>Number(x.slice(0,2))*60+Number(x.slice(3,5));
const validDay=(s:unknown):s is string=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function regularSession(s:Session,types:{id:string;code:string;teacherRequired:boolean;batchRequired:boolean;blocksResources:boolean;countsWorkload:boolean}[]){
 const t=types.find(x=>x.id===s.typeId);
 return s.status!=='cancelled'&&s.subjectId!==null&&!!s.subjectId&&!!s.batchIds.length&&!!s.teacherIds.length&&!!t&&regular(t.code)&&t.teacherRequired&&t.batchRequired&&t.blocksResources&&t.countsWorkload;
}
/** Strictly verify the RPC projection before showing or selecting its content. */
export function checkPatternSource(source:unknown,id:string):PatternSource{
 if(!source||typeof source!=='object')throw Error('Template reference unavailable.');
 const s=source as PatternSource;
 if(s.id!==id||typeof s.name!=='string'||!s.name.trim()||!validDay(s.weekStart)||weekday(s.weekStart)!==1||typeof s.timezone!=='string'||!s.timezone||!Number.isSafeInteger(s.revision)||s.revision<0||!Array.isArray(s.entries)||s.entries.length>2000)throw Error('Invalid template reference. Reload before continuing.');
 const ids=new Set<string>();
 for(const e of s.entries){
  if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||typeof e.title!=='string'||typeof e.locked!=='boolean'||!['scheduled','confirmed_completed','cancelled'].includes(e.status)||typeof e.branchId!=='string'||typeof e.typeId!=='string'||(e.subjectId!==null&&typeof e.subjectId!=='string')||!['batchIds','teacherIds','roomIds'].every(k=>Array.isArray((e as unknown as Record<string,unknown>)[k])&&((e as unknown as Record<string,unknown>)[k] as unknown[]).every(x=>typeof x==='string'))||!Number.isFinite(Date.parse(e.start))||Date.parse(e.end)<=Date.parse(e.start)||!Number.isFinite(Date.parse(e.end)))throw Error('Malformed template session. No reference was selected.');
  ids.add(e.id);
 }
 return s;
}
export function previousPattern(c:WeeklyContext):PatternSource|null{
 const v=c.previous;return v?{id:v.id,name:'Previous published week',weekStart:v.weekStart,revision:v.revision,timezone:c.timezone,entries:v.entries}:null;
}
/** A reference is advice, never a proposed edit. Reject stale/ambiguous
 * historical inputs rather than guess their current scheduling assignments. */
export function reviewPattern(c:WeeklyContext,source:PatternSource):PatternReview{
 if(source.timezone!==c.timezone)throw Error('The reference timezone no longer matches your organisation.');
 const p=c.request,eligible:Session[]=[],excluded:PatternItem[]=[];
 for(const e of source.entries){
  let reason='';
  const type=p.sessionTypes.find(x=>x.id===e.typeId);
  const branch=p.branches.find(x=>x.id===e.branchId&&x.active);
  const subject=p.subjects.find(x=>x.id===e.subjectId&&x.active);
  const batches=e.batchIds.map(id=>p.batches.find(b=>b.id===id&&b.active&&b.branchId===e.branchId&&e.subjectId&&b.subjectIds.includes(e.subjectId)));
  const day=isoDay(e.start,c.timezone),last=isoDay(e.end,c.timezone),duration=mins(e),n=weekday(day);
  const start=localTime(e.start,c.timezone).slice(11),end=localTime(e.end,c.timezone).slice(11);
  const matches=p.requirements.filter(x=>x.count>0&&x.branchId===e.branchId&&x.subjectId===e.subjectId&&same(x.batchIds,e.batchIds)&&x.durationMinutes===duration);
  if(e.status==='cancelled')reason='Cancelled lesson';
  else if(!type||!regular(type.code))reason='Exam, special or non-regular session (never repeated automatically)';
  else if(!regularSession(e,p.sessionTypes))reason='Unverified regular type, teacher, subject or batch';
  else if(!day||day<source.weekStart||day>addDay(source.weekStart,6)||last!==day||duration<=0)reason='Invalid source date or duration';
  else if(!branch||!subject||batches.some(b=>!b)||new Set(e.batchIds).size!==e.batchIds.length)reason='Branch, subject or batch assignment is no longer verified';
  else if(matches.length!==1)reason=matches.length?'Ambiguous matching lecture targets':'No matching current weekly lecture target';
  else if(e.teacherIds.length!==1||!p.teachers.some(t=>t.id===e.teacherIds[0]&&t.active&&subject&&t.subjectIds.includes(subject.id)&&t.branchIds.includes(e.branchId)&&e.batchIds.every(id=>t.batchIds.includes(id))&&(!matches[0].eligibleTeacherIds?.length||matches[0].eligibleTeacherIds.includes(t.id))&&t.maxWeeklyLectures>0&&t.maxDailyLectures>0&&t.maxDailyMinutes>=duration))reason='Previous teacher is no longer an eligible verified assignment';
  else if(e.roomIds.some(id=>!p.rooms.some(r=>r.id===id&&r.active&&r.branchId===e.branchId&&r.capacity>0)))reason='Previous classroom assignment is unavailable or unverified';
  else if(!batches.every(b=>b!.operatingDays.includes(n as never))||p.teachers.find(t=>t.id===e.teacherIds[0])?.weeklyOffs.includes(n as never))reason='Previous day is no longer a valid operating/teaching day';
  else if(clock(start)<clock(branch.open)||clock(end)>clock(branch.close)||!p.slots.some(s=>s.branchId===e.branchId&&s.days.includes(n as never)&&clock(s.startTime)<=clock(start)&&clock(s.endTime)>=clock(end)))reason='Previous lesson no longer fits a current time slot';
  if(reason)excluded.push({entry:e,reason});
  else{
   // Remove source lock and completion markers; the worker only consumes soft
   // placement preference, not past identity, state or historical attendance.
   const {actualStatus,...rest}=e;
   eligible.push({...rest,requirementId:matches[0].id,locked:false,status:'scheduled'});
  }
 }
 // The immutable source plus exact accepted/excluded outcome must match at
 // confirmation and generation. Changed eligibility resets review even if
 // the source's own revision was unchanged.
 const signature=JSON.stringify([source.id,source.revision,source.weekStart,c.weekStart,c.timezone,source.entries,eligible,excluded.map(x=>[x.entry.id,x.reason])]);
 return {source,eligible,excluded,signature};
}
