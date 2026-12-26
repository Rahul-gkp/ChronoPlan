import {roomDisplay} from './roomDirectory';
import type {Conflict,ScheduleVersion,Session} from '../../../packages/shared-types';
import type {Master} from './api';
import {rpc} from './api';
import {addDay,isoDay,label,localTime,mins,moveEntry,names,overlaps,teachersFor,weekday} from './studioUtils';

export type DraftPatch={upserts:Session[];delete_ids:string[]};
export type EditPreview={valid:boolean;conflicts:Conflict[];message?:string};
export type BulkOperation=
 |{kind:'shift_time';minutes:number}|{kind:'shift_day';days:number}
 |{kind:'teacher';id:string}|{kind:'room';id:string}|{kind:'type';id:string}|{kind:'delete'};
export const editArgs=(o:string,v:ScheduleVersion,patch:DraftPatch)=>({o,v:v.id,expected:v.revision,upserts:patch.upserts,delete_ids:patch.delete_ids});
export const previewDraft=(o:string,v:ScheduleVersion,p:DraftPatch)=>rpc<EditPreview>('cp_preview_draft_edit',editArgs(o,v,p));
export const commitDraft=(o:string,v:ScheduleVersion,p:DraftPatch)=>rpc<number>('cp_edit_draft',editArgs(o,v,p));
export function withinDraft(s:Session,v:ScheduleVersion,zone:string){
 const start=Date.parse(s.start),end=Date.parse(s.end);
 return Number.isFinite(start)&&Number.isFinite(end)&&end>start&&isoDay(s.start,zone)>=v.weekStart&&isoDay(new Date(end-1).toISOString(),zone)<=addDay(v.weekStart,6);
}
export function unmatchRequirement(s:Session,m:Master):Session{
 const r=m.requirements.find(x=>x.id===s.requirementId);
 return r&&(r.subjectId!==s.subjectId||r.branchId!==s.branchId||r.durationMinutes!==mins(s)||r.batchIds.length!==s.batchIds.length||!r.batchIds.every(b=>s.batchIds.includes(b)))?{...s,requirementId:undefined}:s;
}
export function shiftedTime(s:Session,minutes:number):Session{
 if(!Number.isInteger(minutes)||Math.abs(minutes)>10080)throw Error('Time shift must be whole minutes within ±7 days.');
 return {...s,start:new Date(Date.parse(s.start)+minutes*60000).toISOString(),end:new Date(Date.parse(s.end)+minutes*60000).toISOString()};
}
export function shiftedDay(s:Session,days:number,zone:string):Session{
 if(!Number.isInteger(days)||Math.abs(days)>6)throw Error('Day shift must be a whole number between −6 and +6.');
 const moved=moveEntry(s,addDay(isoDay(s.start,zone),days),undefined,zone);
 if(!moved)throw Error('The target local time does not exist.');
 return moved;
}
export function resized(s:Session,minutes:number,m:Master):Session{
 if(!Number.isInteger(minutes)||minutes<5||minutes>720)throw Error('Duration must be 5–720 whole minutes.');
 return unmatchRequirement({...s,end:new Date(Date.parse(s.start)+minutes*60000).toISOString()},m);
}
export function buildBulkPatch(v:ScheduleVersion,m:Master,ids:string[],op:BulkOperation):DraftPatch{
 if(v.state!=='draft')throw Error('Only editable draft versions support bulk changes.');
 const unique=[...new Set(ids)];
 if(!unique.length)throw Error('Select at least one session.');
 const selected=unique.map(id=>{const e=v.entries.find(s=>s.id===id);if(!e||e.locked)throw Error('Selection includes a missing or locked session. Select again.');return e;});
 if(op.kind==='delete')return {upserts:[],delete_ids:unique};
 if((op.kind==='shift_time'&&op.minutes===0)||(op.kind==='shift_day'&&op.days===0))throw Error('Enter a non-zero shift.');
 if(op.kind==='teacher'&&!m.teachers.some(t=>t.id===op.id&&t.active))throw Error('Choose an active teacher.');
 if(op.kind==='room'&&!m.rooms.some(r=>r.id===op.id&&r.active))throw Error('Choose an active room.');
 if(op.kind==='type'&&!m.sessionTypes.some(t=>t.id===op.id))throw Error('Choose an existing session type.');
 const upserts=selected.map(e=>{
  let next:Session;
  switch(op.kind){
   case 'shift_time':next=shiftedTime(e,op.minutes);break;
   case 'shift_day':next=shiftedDay(e,op.days,m.timezone);break;
   case 'teacher':next={...e,teacherIds:[op.id]};break;
   case 'room':next={...e,roomIds:[op.id]};break;
   case 'type':next={...e,typeId:op.id};break;
  }
  if(!withinDraft(next,v,m.timezone))throw Error('A changed session would leave the selected draft week. No changes applied.');
  return unmatchRequirement(next,m);
 }).filter((e,i)=>JSON.stringify(e)!==JSON.stringify(selected[i]));
 if(!upserts.length)throw Error('The selected operation does not change any sessions.');
 return {upserts,delete_ids:[]};
}
export function describeSession(e:Session,m:Master){
 return [localTime(e.start,m.timezone).replace('T',' '),localTime(e.end,m.timezone).slice(11,16),names(m.teachers,e.teacherIds)||'No teacher',names(m.rooms,e.roomIds)||'No room',label(m.sessionTypes,e.typeId)].join(' · ');
}
export type GestureMode='move'|'resize';
/** 5-minute snap per 14 vertical px; horizontal movement changes calendar days. */
export function gestureDelta(entry:Session,v:ScheduleVersion,m:Master,mode:GestureMode,dx:number,dy:number):Session|null{
 if(entry.locked||v.state!=='draft')return null;
 try{
  let p:Session;
  if(mode==='resize'){const delta=Math.round(dy/14)*5;if(!delta)return null;p=resized(entry,Math.round(mins(entry))+delta,m);}
  else if(Math.abs(dx)>Math.abs(dy)*1.25&&Math.abs(dx)>=36){const days=Math.round(dx/50);if(!days)return null;p=shiftedDay(entry,days,m.timezone);}
  else {const delta=Math.round(dy/14)*5;if(!delta)return null;p=shiftedTime(entry,delta);}
  return withinDraft(p,v,m.timezone)?p:null;
 }catch{return null;}
}
export type Alternative={id:string;kind:'teacher'|'room'|'time';label:string;why:string;entry:Session};
const intersects=(a:string[],b:string[])=>a.some(x=>b.includes(x));
const blocks=(e:Session,m:Master)=>e.status!=='cancelled'&&(m.sessionTypes.find(t=>t.id===e.typeId)?.blocksResources??true);
function eventConflict(s:Session,m:Master){return m.blockedEvents.some(e=>e.blocksScheduling&&overlaps(e,s)&&
 ((!e.branchId&&!e.teacherIds?.length&&!e.roomIds?.length&&!e.batchIds?.length)||e.branchId===s.branchId||intersects(s.teacherIds,e.teacherIds??[])||intersects(s.roomIds,e.roomIds??[])||intersects(s.batchIds,e.batchIds??[])));}
function timePass(s:Session,m:Master,v:ScheduleVersion){
 if(!withinDraft(s,v,m.timezone)||eventConflict(s,m))return false;
 const day=isoDay(s.start,m.timezone),dow=weekday(day),st=localTime(s.start,m.timezone).slice(11,16),en=localTime(s.end,m.timezone).slice(11,16),branch=m.branches.find(b=>b.id===s.branchId&&b.active);
 if(!branch||isoDay(s.end,m.timezone)!==day||st<branch.open.slice(0,5)||en>branch.close.slice(0,5))return false;
 if(s.batchIds.some(id=>!m.batches.find(b=>b.id===id&&b.active&&b.branchId===s.branchId&&b.operatingDays.includes(dow as never))))return false;
 const others=v.entries.filter(e=>e.id!==s.id&&blocks(e,m));
 if(others.some(e=>overlaps(e,s)&&(intersects(e.teacherIds,s.teacherIds)||intersects(e.roomIds,s.roomIds)||intersects(e.batchIds,s.batchIds))))return false;
 for(const id of s.teacherIds){
  const t=m.teachers.find(t=>t.id===id&&t.active);if(!t||!t.branchIds.includes(s.branchId)||(s.subjectId&&!t.subjectIds.includes(s.subjectId))||s.batchIds.some(b=>!t.batchIds.includes(b))||t.weeklyOffs.includes(dow as never))return false;
  const a=m.availability.filter(a=>a.teacherId===id&&(!a.branchId||a.branchId===s.branchId));
  if(a.some(a=>['unavailable','approved_leave','reserved'].includes(a.state)&&overlaps(a,s)))return false;
  const positive=a.filter(a=>a.state==='available'&&isoDay(a.start,m.timezone)===day);
  if(positive.length&&!positive.some(a=>Date.parse(a.start)<=Date.parse(s.start)&&Date.parse(a.end)>=Date.parse(s.end)))return false;
  for(const o of others.filter(e=>e.teacherIds.includes(id)&&isoDay(e.start,m.timezone)===day)){
   const before=Date.parse(o.end)<=Date.parse(s.start),from=before?o.branchId:s.branchId,to=before?s.branchId:o.branchId;
   const travel=from===to?0:m.travel.find(x=>x.fromBranchId===from&&x.toBranchId===to)?.minutes;
   if(travel===undefined)return false;
   const gap=(before?Date.parse(s.start)-Date.parse(o.end):Date.parse(o.start)-Date.parse(s.end))/60000;
   if(gap<Math.max(travel,t.minBreakMinutes))return false;
  }
 }
 return true;
}
export function conflictAlternatives(e:Session,m:Master,v:ScheduleVersion):Alternative[]{
 if(e.locked||v.state!=='draft'||e.status==='cancelled')return [];
 const result:Alternative[]=[];
 for(const old of (e.teacherIds.length?e.teacherIds:['']))for(const option of teachersFor(e,m,v).slice(0,4)){
  const teacher=option.teacher;
  const changed:Session={...e,teacherIds:old?e.teacherIds.map(id=>id===old?teacher.id:id):[teacher.id]};
  const required=m.requirements.find(r=>r.id===e.requirementId)?.eligibleTeacherIds;
  if(required?.length&&!required.includes(teacher.id))continue;
  if(timePass(changed,m,v))result.push({id:'teacher:'+old+':'+teacher.id,kind:'teacher',label:(old?'Replace '+label(m.teachers,old)+' with ':'Assign ')+teacher.name,why:option.why.join(' · '),entry:changed});
 }
 const strength=e.batchIds.reduce((n,id)=>n+(m.batches.find(b=>b.id===id)?.strength??0),0);
 for(const r of m.rooms.filter(r=>r.active&&r.branchId===e.branchId&&r.capacity>=strength&&!e.roomIds.includes(r.id))){
  const changed={...e,roomIds:[r.id]};if(timePass(changed,m,v))result.push({id:'room:'+r.id,kind:'room',label:'Use '+roomDisplay(r),why:'Active room in the same branch with capacity for '+strength+' students; locally screened for overlap.',entry:changed});
 }
 for(const day of Array.from({length:7},(_,i)=>addDay(v.weekStart,i)))for(const slot of m.slots.filter(s=>s.branchId===e.branchId&&s.days.includes(weekday(day) as never))){
  const move=moveEntry(e,day,slot.startTime.slice(0,5),m.timezone);
  if(!move||move.start===e.start||localTime(move.end,m.timezone).slice(11,16)>slot.endTime.slice(0,5)||!timePass(move,m,v))continue;
  result.push({id:'time:'+move.start,kind:'time',label:'Move to '+localTime(move.start,m.timezone).replace('T',' '),why:'Configured branch slot; locally screened for resource overlap, eligibility, recorded availability and travel.',entry:move});
 }
 // deterministic dedupe; cap each kind so one category cannot hide others.
 return [...new Map(result.map(r=>[r.id,r])).values()].filter((r,idx,all)=>all.slice(0,idx).filter(x=>x.kind===r.kind).length<5);
}

/** Convert a solver repair proposal into only explicitly reviewed mutations. */
export function repairPatch(version:ScheduleVersion,entries:Session[],removedIds:string[]):DraftPatch{
 if(version.state!=='draft')throw Error('Repair is only allowed in an editable draft.');
 const old=new Map(version.entries.map(e=>[e.id,e])),next=new Map(entries.map(e=>[e.id,e])),removed=new Set(removedIds);
 if(next.size!==entries.length)throw Error('Repair proposal contains duplicate session IDs.');
 for(const id of removed){const e=old.get(id);if(!e||e.locked||next.has(id))throw Error('Repair removal is not an unlocked existing session.');}
 const relevant=(s:Session)=>JSON.stringify([s.branchId,s.subjectId,s.typeId,s.title,Date.parse(s.start),Date.parse(s.end),[...s.batchIds].sort(),[...s.teacherIds].sort(),[...s.roomIds].sort(),s.locked,s.status,s.requirementId??null]);
 for(const e of version.entries){if(!next.has(e.id)&&!removed.has(e.id))throw Error('Repair proposal omits an existing session without explicit removal.');}
 const upserts:Session[]=[];
 for(const e of entries){const prior=old.get(e.id);if(!prior){if(e.locked)throw Error('Repair cannot create locked sessions.');upserts.push(e)}else if(relevant(prior)!==relevant(e)){if(prior.locked||e.locked)throw Error('Repair cannot change a locked session.');upserts.push(e)}}
 if(!upserts.length&&!removed.size)throw Error('The solver proposal does not change this draft.');
 return {upserts,delete_ids:[...removed]};
}
