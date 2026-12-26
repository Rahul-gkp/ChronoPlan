import {roomDisplay} from './roomDirectory';
import type {Session,ScheduleVersion,Teacher,Interval} from '../../../packages/shared-types';
import type {Master} from './api';
export const TZ='Asia/Kolkata';
const parts=(d:Date,zone=TZ)=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));
export function localTime(s:string,zone=TZ){if(!Number.isFinite(Date.parse(s)))return '';const p=parts(new Date(s),zone);return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;}
export const isoDay=(s:string,zone=TZ)=>localTime(s,zone).slice(0,10);
export function utcFromLocal(s:string,zone=TZ){if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s))return '';const target=Date.parse(s+':00Z');if(!Number.isFinite(target))return '';let estimate=target;for(let i=0;i<4;i++){const local=localTime(new Date(estimate).toISOString(),zone);const delta=target-Date.parse(local+':00Z');if(delta===0)return new Date(estimate).toISOString();estimate+=delta;}return localTime(new Date(estimate).toISOString(),zone)===s?new Date(estimate).toISOString():'';}
export function addDay(day:string,n:number){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function monday(zone=TZ,now=new Date()){const day=isoDay(now.toISOString(),zone);return addDay(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));}
export const formatTime=(s:string,zone=TZ)=>new Intl.DateTimeFormat('en-IN',{timeZone:zone,hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(s));
export const mins=(s:Interval)=>Math.max(0,(Date.parse(s.end)-Date.parse(s.start))/60000);
export const overlaps=(a:Interval,b:Interval)=>Date.parse(a.start)<Date.parse(b.end)&&Date.parse(b.start)<Date.parse(a.end);
export const names=(xs:{id:string;name:string}[],ids:string[])=>ids.map(id=>xs.find(x=>x.id===id)?.name??'Unknown').join(', ');
export const label=(xs:{id:string;name:string}[],id:string|null|undefined)=>id?(xs.find(x=>x.id===id)?.name??'Unknown'):'—';
export const weekday=(day:string)=>new Date(day+'T00:00:00Z').getUTCDay()||7;
export function moveEntry(s:Session,day:string,at?:string,zone=TZ):Session|null{const time=at??localTime(s.start,zone).slice(11,16);const start=utcFromLocal(day+'T'+time,zone);if(!start)return null;return {...s,start,end:new Date(Date.parse(start)+mins(s)*60000).toISOString()};}
export function currentVersion(vs:ScheduleVersion[],id:string){return vs.find(v=>v.id===id)??[...vs].sort((a,b)=>b.weekStart.localeCompare(a.weekStart)||b.revision-a.revision)[0];}
export function teachersFor(s:Session,m:Master,v:ScheduleVersion):{teacher:Teacher;score:number;why:string[]}[]{
 const day=isoDay(s.start,m.timezone),dayNum=weekday(day);const others=v.entries.filter(e=>e.id!==s.id&&e.status!=='cancelled');
 const blocking=(e:Session)=>m.sessionTypes.find(t=>t.id===e.typeId)?.blocksResources??true;
 return m.teachers.filter(t=>t.active&&t.substituteEligible&&!s.teacherIds.includes(t.id)&&t.branchIds.includes(s.branchId)&&(!s.subjectId||t.subjectIds.includes(s.subjectId))&&s.batchIds.every(b=>t.batchIds.includes(b))&&!t.weeklyOffs.includes(dayNum as never)).map(t=>{
  const assignments=others.filter(e=>e.teacherIds.includes(t.id));const workload=assignments.filter(e=>m.sessionTypes.find(x=>x.id===e.typeId)?.countsWorkload??true);const today=workload.filter(e=>isoDay(e.start,m.timezone)===day);const allToday=assignments.filter(e=>isoDay(e.start,m.timezone)===day&&blocking(e));
  if(allToday.some(e=>overlaps(e,s)))return null;
  if(today.length+1>t.maxDailyLectures||workload.length+1>t.maxWeeklyLectures||today.reduce((n,e)=>n+mins(e),mins(s))>t.maxDailyMinutes)return null;
  const availability=m.availability.filter(a=>a.teacherId===t.id&&(!a.branchId||a.branchId===s.branchId));
  if(availability.some(a=>['unavailable','approved_leave','reserved'].includes(a.state)&&overlaps(a,s)))return null;
  const positive=availability.filter(a=>a.state==='available'&&isoDay(a.start,m.timezone)===day);
  if(positive.length&&!positive.some(a=>Date.parse(a.start)<=Date.parse(s.start)&&Date.parse(a.end)>=Date.parse(s.end)))return null;
  for(const e of allToday){const before=Date.parse(e.end)<=Date.parse(s.start);const after=Date.parse(s.end)<=Date.parse(e.start);if(!before&&!after)return null;const from=before?e.branchId:s.branchId,to=before?s.branchId:e.branchId;
    const required=from===to?0:m.travel.find(x=>x.fromBranchId===from&&x.toBranchId===to)?.minutes;
    if(required===undefined)return null;
    const gap=(before?Date.parse(s.start)-Date.parse(e.end):Date.parse(e.start)-Date.parse(s.end))/60000;if(gap<Math.max(required,t.minBreakMinutes))return null;
  }
  const preferred=availability.some(a=>a.state==='preferred'&&Date.parse(a.start)<=Date.parse(s.start)&&Date.parse(a.end)>=Date.parse(s.end));
  const branchToday=allToday.some(e=>e.branchId===s.branchId);
  const score=Math.max(0,100-Math.round(35*workload.length/Math.max(1,t.maxWeeklyLectures))-(preferred?0:10)-(branchToday?0:8));
  return {teacher:t,score,why:['Subject, batch and branch eligible','No overlapping class or recorded leave',`${today.length+1}/${t.maxDailyLectures} daily lectures`,preferred?'Preferred time':'No preferred-time match',branchToday?'Already at this branch today':'No other session at this branch today']};
 }).filter((x):x is NonNullable<typeof x>=>x!==null).sort((a,b)=>b.score-a.score||a.teacher.name.localeCompare(b.teacher.name));
}
export function teacherRows(m:Master,entries:Session[]){return m.teachers.map(t=>{
 const all=entries.filter(e=>e.teacherIds.includes(t.id)&&(m.sessionTypes.find(x=>x.id===e.typeId)?.countsWorkload??true));
 const active=all.filter(e=>e.status!=='cancelled'),completed=active.filter(e=>e.actualStatus==='confirmed_completed'||(!e.actualStatus&&e.status==='confirmed_completed'));
 return {id:t.id,name:t.name,code:t.code,scheduled:active.length,completed:completed.length,cancelled:all.length-active.length,minutes:active.reduce((n,e)=>n+mins(e),0),actualMinutes:completed.reduce((n,e)=>n+mins(e),0),max:t.maxWeeklyLectures};
});}
const minutesOfDay=(v:string)=>{const [h,m]=v.split(':').map(Number);return h*60+m;};
export function roomRows(m:Master,entries:Session[],days:number){return m.rooms.map(r=>{
 const active=entries.filter(e=>e.status!=='cancelled'&&e.roomIds.includes(r.id)&&(m.sessionTypes.find(x=>x.id===e.typeId)?.blocksResources??true));
 const branch=m.branches.find(b=>b.id===r.branchId);const available=branch&&r.active?days*Math.max(0,minutesOfDay(branch.close)-minutesOfDay(branch.open)):0;
 // Merge occupied intervals to avoid double counting overlaps in an invalid draft.
 const intervals=active.map(e=>[Date.parse(e.start),Date.parse(e.end)] as [number,number]).sort((a,b)=>a[0]-b[0]);
 let occupied=0;let last:[number,number]|null=null;for(const i of intervals){if(last&&i[0]<=last[1])last[1]=Math.max(last[1],i[1]);else{if(last)occupied+=(last[1]-last[0])/60000;last=[...i];}}if(last)occupied+=(last[1]-last[0])/60000;
 return {id:r.id,name:roomDisplay(r),branch:branch?.name??'Unknown',sessions:active.length,occupied,available,utilization:available?Math.round(100*occupied/available):null};
});}
export function makeRequest(m:Master,v:ScheduleVersion):import('../../../packages/shared-types').GenerationRequest{return {blockedEvents:m.blockedEvents,weekStart:v.weekStart,timezone:m.timezone,branches:m.branches,subjects:m.subjects,teachers:m.teachers,batches:m.batches,rooms:m.rooms,slots:m.slots,availability:m.availability,travel:m.travel,requirements:m.requirements,sessionTypes:m.sessionTypes,existing:v.entries,roomsRequired:m.roomsRequired,timeLimitSeconds:20,revision:v.revision};}
