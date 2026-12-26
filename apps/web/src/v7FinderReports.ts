import {labeledRooms} from './roomDirectory';
import type {Interval,Session,ScheduleVersion,Teacher,Room,SessionType} from '../../../packages/shared-types';
import type {Master} from './api';
import {addDay,isoDay,label,mins,names,overlaps,utcFromLocal,weekday} from './studioUtils';
export type FindQuery={day:string;branchId:string;subjectId:string;batchIds:string[];teacherId:string;roomId:string;duration:number;startTime:string;typeId:string;seatCount:number};
export type FindSlot=Interval&{teachers:Teacher[];rooms:Room[];label:string;batchStrength:number};
export const allBlocking=(e:Session,m:Master)=>e.status!=='cancelled'&&(m.sessionTypes.find(t=>t.id===e.typeId)?.blocksResources??true);
const counted=(e:Session,m:Master)=>e.status!=='cancelled'&&(m.sessionTypes.find(t=>t.id===e.typeId)?.countsWorkload??true);
const unique=(a:string[])=>[...new Set(a)];
const intersects=(a:string[],b:string[])=>a.some(x=>b.includes(x));
const validDay=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
export function preciseClock(value:string,zone:string){const dt=new Date(value);if(!Number.isFinite(dt.getTime()))return '—';return new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',...(dt.getTime()%60000?{second:'2-digit'}:{}),hourCycle:'h23'}).format(dt);}
export const dayInWeek=(day:string,v:ScheduleVersion)=>validDay(day)&&day>=v.weekStart&&day<=addDay(v.weekStart,6);
export function defaultDay(v:ScheduleVersion,zone:string,now=new Date()){const today=isoDay(now.toISOString(),zone);return dayInWeek(today,v)?today:v.weekStart;}
function eventBlocks(x:Interval,m:Master,branchId:string,batchIds:string[],teacherIds:string[],roomIds:string[]){
 return m.blockedEvents.some(e=>e.blocksScheduling&&(!e.branchId||e.branchId===branchId)&&overlaps(e,x)&&(
  (!e.teacherIds?.length&&!e.batchIds?.length&&!e.roomIds?.length)||
  intersects(teacherIds,e.teacherIds??[])||intersects(batchIds,e.batchIds??[])||intersects(roomIds,e.roomIds??[])
 ));
}
type FinderContext={assigned:Map<string,Session[]>;dayEntries:Set<string>;midnight:string;next:string};
function teacherPass(t:Teacher,x:Interval,q:FindQuery,m:Master,typ:SessionType,ctx:FinderContext){
 if(!t.active||!t.branchIds.includes(q.branchId)||(q.teacherId&&q.teacherId!==t.id)||(q.subjectId&&!t.subjectIds.includes(q.subjectId))||q.batchIds.some(b=>!t.batchIds.includes(b))||t.weeklyOffs.includes(weekday(q.day) as never))return false;
 const a=m.availability.filter(a=>a.teacherId===t.id&&(!a.branchId||a.branchId===q.branchId));
 if(a.some(a=>['unavailable','approved_leave','reserved'].includes(a.state)&&overlaps(a,x)))return false;
 const positive=a.filter(a=>a.state==='available'&&overlaps(a,{start:ctx.midnight,end:ctx.next}));
 if(positive.length&&!positive.some(a=>Date.parse(a.start)<=Date.parse(x.start)&&Date.parse(a.end)>=Date.parse(x.end)))return false;
 const assigned=ctx.assigned.get(t.id)??[];
 // Finder always screens actual resource occupancy, even when a selected session type
 // does not count workload; selectable types below are resource-blocking.
 const blocking=assigned.filter(e=>allBlocking(e,m));
 if(blocking.some(e=>overlaps(e,x))||eventBlocks(x,m,q.branchId,q.batchIds,[t.id],[]))return false;
 for(const e of blocking.filter(e=>ctx.dayEntries.has(e.id))){
  const before=Date.parse(e.end)<=Date.parse(x.start);
  const from=before?e.branchId:q.branchId,to=before?q.branchId:e.branchId;
  const travel=from===to?0:m.travel.find(r=>r.fromBranchId===from&&r.toBranchId===to)?.minutes;
  const gap=(before?Date.parse(x.start)-Date.parse(e.end):Date.parse(e.start)-Date.parse(x.end))/60000;
  if(travel===undefined||gap<Math.max(t.minBreakMinutes,travel))return false;
 }
 if(typ.countsWorkload){
  const workloads=assigned.filter(e=>counted(e,m)),daily=workloads.filter(e=>ctx.dayEntries.has(e.id));
  if(workloads.length+1>t.maxWeeklyLectures||daily.length+1>t.maxDailyLectures||daily.reduce((n,e)=>n+mins(e),mins(x))>t.maxDailyMinutes)return false;
  const sequence=[...daily.filter(e=>allBlocking(e,m)),x].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  let prev=0,run=0;
  for(const item of sequence){run=Date.parse(item.start)<=prev?run+1:1;prev=Date.parse(item.end);if(run>t.maxConsecutive)return false;}
 }
 return true;
}
/** Screen candidate resource sets independently. No claim that a candidate is
 * safe to save until authoritative full-draft preview validates an exact pair. */
export function findSlots(m:Master,v:ScheduleVersion,q:FindQuery):FindSlot[]{
 if(!dayInWeek(q.day,v))throw Error('Choose a date inside the selected timetable week.');
 if(!Number.isInteger(q.duration)||q.duration<5||q.duration>720)throw Error('Duration must be 5–720 whole minutes.');
 if(!Number.isInteger(q.seatCount)||q.seatCount<0||q.seatCount>10000)throw Error('Seats must be a whole number between 0 and 10000.');
 const branch=m.branches.find(b=>b.id===q.branchId&&b.active),typ=m.sessionTypes.find(t=>t.id===q.typeId&&t.blocksResources);
 if(!branch||!typ)throw Error('Select an active branch and resource-blocking session type.');
 if(q.subjectId&&!m.subjects.some(s=>s.active&&s.id===q.subjectId))throw Error('Choose an active subject.');
 if(unique(q.batchIds).length!==q.batchIds.length)throw Error('Duplicate batch selection.');
 const batches=q.batchIds.map(id=>m.batches.find(b=>b.id===id&&b.active&&b.branchId===branch.id&&b.operatingDays.includes(weekday(q.day) as never)&&(!q.subjectId||b.subjectIds.includes(q.subjectId))));
 if(batches.some(b=>!b))throw Error('A selected batch is not eligible for this branch, weekday or subject.');
 const strength=Math.max(q.seatCount,batches.reduce((n,b)=>n+(b?.strength??0),0));
 const slots=q.startTime?[{label:'Custom time',startTime:q.startTime,endTime:branch.close}]:m.slots.filter(s=>s.branchId===branch.id&&s.days.includes(weekday(q.day) as never));
 if(q.startTime&&!/^\d{2}:\d{2}$/.test(q.startTime))throw Error('Choose a valid local start time.');
 const startAt=(t:string)=>{
  const match=/^(\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?$/.exec(t);
  if(!match||Number(match[2]??0)>=60)return '';
  const base=utcFromLocal(q.day+'T'+match[1],m.timezone);if(!base)return '';
  return new Date(Date.parse(base)+Number(match[2]??0)*1000+Math.floor(Number('0.'+(match[3]??0))*1000)).toISOString();
 };
 const opened=startAt(branch.open),closed=startAt(branch.close);
 if(!opened||!closed)throw Error('Branch hours are missing or invalid.');
 const occupied=v.entries.filter(e=>allBlocking(e,m));
 const ctx:FinderContext={assigned:new Map(),dayEntries:new Set(),midnight:startAt('00:00'),next:utcFromLocal(addDay(q.day,1)+'T00:00',m.timezone)};
 if(!ctx.midnight||!ctx.next)throw Error('No valid local day boundaries.');
 for(const e of v.entries){if(isoDay(e.start,m.timezone)===q.day)ctx.dayEntries.add(e.id);if(e.status==='cancelled')continue;for(const id of e.teacherIds){const a=ctx.assigned.get(id)??[];a.push(e);ctx.assigned.set(id,a);}}
 if(batches.some(b=>occupied.filter(e=>e.batchIds.includes(b!.id)&&ctx.dayEntries.has(e.id)).length>=b!.maxDailyClasses))return [];
 const result:FindSlot[]=[];
 for(const slot of slots){
  const start=startAt(slot.startTime),limit=startAt(slot.endTime);
  if(!start||!limit||Date.parse(start)<Date.parse(opened))continue;
  const end=new Date(Date.parse(start)+q.duration*60000).toISOString(),x={start,end};
  if(Date.parse(end)>Math.min(Date.parse(limit),Date.parse(closed))||isoDay(end,m.timezone)!==q.day)continue;
  if(result.some(r=>r.start===start&&r.end===end))continue;
  if(eventBlocks(x,m,q.branchId,q.batchIds,[],[])||occupied.some(e=>overlaps(e,x)&&intersects(e.batchIds,q.batchIds)))continue;
  const teachers=m.teachers.filter(t=>teacherPass(t,x,q,m,typ,ctx)).sort((a,b)=>a.name.localeCompare(b.name));
  const rooms=m.rooms.filter(r=>r.active&&r.branchId===q.branchId&&r.capacity>=strength&&(!q.roomId||r.id===q.roomId)&&!occupied.some(e=>e.roomIds.includes(r.id)&&overlaps(e,x))&&!eventBlocks(x,m,q.branchId,q.batchIds,[],[r.id])).sort((a,b)=>a.capacity-b.capacity||a.name.localeCompare(b.name));
  result.push({...x,teachers,rooms,label:slot.label,batchStrength:strength});
 }
 return result.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
}
export function exactFinderProposal(m:Master,v:ScheduleVersion,q:FindQuery,slot:FindSlot,teacherId:string,roomId:string,id:string):Session{
 if(v.state!=='draft')throw Error('Choose an editable draft for server verification.');
 const typ=m.sessionTypes.find(t=>t.id===q.typeId);
 if(!typ||!typ.blocksResources)throw Error('Select a valid blocking session type.');
 if((typ.teacherRequired&&!teacherId)||(teacherId&&!slot.teachers.some(t=>t.id===teacherId)))throw Error('Choose an eligible teacher from this result.');
 if(((typ.roomRequired||m.roomsRequired)&&!roomId)||(roomId&&!slot.rooms.some(r=>r.id===roomId)))throw Error('Choose an eligible classroom from this result.');
 if(typ.batchRequired&&!q.batchIds.length)throw Error('Choose the session’s batch before validating.');
 // Explicitly validate a teaching session with real subject and batch eligibility, not just an empty resource booking.
 if(!q.subjectId||!q.batchIds.length)throw Error('Select the subject and at least one batch before verifying a class.');
 return {id,branchId:q.branchId,subjectId:q.subjectId,batchIds:unique(q.batchIds),teacherIds:teacherId?[teacherId]:[],roomIds:roomId?[roomId]:[],typeId:q.typeId,title:typ.name,start:slot.start,end:slot.end,locked:false,status:'scheduled'};
}
export type ActualState='Scheduled cancellation'|'Confirmed completed'|'Reported cancellation'|'Timing change requested'|'Awaiting confirmation'|'In progress (unconfirmed)'|'Upcoming (unconfirmed)'|'Scheduled only';
export const actualStates:ActualState[]=['Confirmed completed','Scheduled cancellation','Reported cancellation','Timing change requested','Awaiting confirmation','In progress (unconfirmed)','Upcoming (unconfirmed)','Scheduled only'];
export function actualState(e:Session,now:number,showActual=true):ActualState{
 if(e.status==='cancelled')return 'Scheduled cancellation';
 if(showActual){
  if(e.actualStatus==='confirmed_completed'||(!e.actualStatus&&e.status==='confirmed_completed'))return 'Confirmed completed';
  if(e.actualStatus==='reported_cancelled')return 'Reported cancellation';
  if(e.actualStatus==='timing_change_requested')return 'Timing change requested';
  if(Date.parse(e.end)<=now)return 'Awaiting confirmation';
  if(Date.parse(e.start)<=now)return 'In progress (unconfirmed)';
  return 'Upcoming (unconfirmed)';
 }
 return 'Scheduled only';
}
export function dailyRows(m:Master,v:ScheduleVersion,day:string,branch:string,now:number,showActual:boolean){
 return v.entries.filter(e=>isoDay(e.start,m.timezone)===day&&(!branch||e.branchId===branch))
  .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id))
  .map(e=>({id:e.id,title:e.title||label(m.sessionTypes,e.typeId),branch:label(m.branches,e.branchId),subject:label(m.subjects,e.subjectId),type:label(m.sessionTypes,e.typeId),batches:names(m.batches,e.batchIds),teachers:names(m.teachers,e.teacherIds),rooms:names(labeledRooms(m.rooms),e.roomIds),from:preciseClock(e.start,m.timezone),to:preciseClock(e.end,m.timezone),state:actualState(e,now,showActual)}));
}
export const dailyCounts=(rows:{state:ActualState}[])=>Object.fromEntries(actualStates.map(s=>[s,rows.filter(r=>r.state===s).length])) as Record<ActualState,number>;
export const csvCell=(value:string|number)=>{const raw=String(value);const s=/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(raw)?"'"+raw:raw;return '"'+s.replaceAll('"','""')+'"';};
export const csvText=(rows:(string|number)[][])=>'\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
export function downloadCsv(file:string,rows:(string|number)[][]){const url=URL.createObjectURL(new Blob([csvText(rows)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
