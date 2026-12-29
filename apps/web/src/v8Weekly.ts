import type {Conflict,GenerationRequest,GenerationResult,Requirement,Room,ScheduleVersion,Session} from '../../../packages/shared-types';
import type {Master} from './api';
import {addDay,isoDay,localTime,mins,monday,weekday} from './studioUtils';
import {isActive,mergeStage,remainingTargets,stagePlan,type StageJob} from './v7Staged';
export type WeeklyRoom=Room&{buildingName?:string|null};
export type WeeklyRequest=GenerationRequest&{previousWeek?:Session[];rooms:WeeklyRoom[];objectiveWeights?:Record<string,number>};
export type WeeklyContext={weekStart:string;timezone:string;versions:Omit<ScheduleVersion,'entries'>[];current:ScheduleVersion|null;previous:ScheduleVersion|null;activeWork:number;request:WeeklyRequest};
export type TargetIssue={requirementId:string;reason:string};
export type Readiness={fatal:string[];issues:TargetIssue[];readyIds:string[];roomsRequired:boolean};
export type StageProgress={branchId:string;pass:number;status:string;added:number;unmet:number;message?:string};
export type RunControl={stop:boolean;job?:string;committing?:boolean};
const regular=(code:string)=>['regular','lecture','regular lecture'].includes(code.toLowerCase());
const uniq=(a:string[])=>JSON.stringify([...a].sort());
const clockMinutes=(v:string)=>Number(v.split(':')[0])*60+Number(v.split(':')[1]);
export const nextWeekMonday=(zone:string,now=new Date())=>addDay(monday(zone,now),7);
export const weekMissing=(c:WeeklyContext,entries=c.current?.entries??[])=>remainingTargets(contextMaster(c),entries,c.request.requirements);
/** The RPC intentionally excludes contacts and relations not required for scheduling. */
export function contextMaster(c:WeeklyContext):Master{
 const p=c.request;return {...p,teachers:p.teachers.map(t=>({...t,aliases:t.aliases??[]})),courses:[],blockedEvents:p.blockedEvents??[]};
}
export function contextChecked(c:WeeklyContext){
 if(!c||!/^\d{4}-\d\d-\d\d$/.test(c.weekStart)||weekday(c.weekStart)!==1||typeof c.timezone!=='string'||!Array.isArray(c.versions)||!Number.isSafeInteger(c.activeWork)||c.activeWork<0)throw Error('Invalid weekly planning response. Reload before continuing.');
 const p=c.request;if(!p||p.weekStart!==c.weekStart||p.timezone!==c.timezone||!Number.isSafeInteger(p.revision)||p.revision<0||typeof p.roomsRequired!=='boolean'||!['branches','teachers','batches','rooms','slots','subjects','requirements','sessionTypes','availability','travel','existing','blockedEvents','previousWeek'].every(k=>Array.isArray((p as unknown as Record<string,unknown>)[k])))throw Error('Invalid weekly scheduler snapshot.');
 if(c.versions.length===1){const v=c.current;if(!v||v.id!==c.versions[0].id||v.weekStart!==c.weekStart||v.state!==c.versions[0].state||v.revision!==c.versions[0].revision||p.draftId!==v.id||p.revision!==v.revision||!Array.isArray(v.entries)||JSON.stringify(v.entries)!==JSON.stringify(p.existing))throw Error('Selected weekly draft changed. Reload before continuing.');}
 else if(c.current!==null||p.existing.length)throw Error('Ambiguous weekly draft.');
 if(c.previous&&(c.previous.state!=='published'||c.previous.weekStart!==addDay(c.weekStart,-7)||!Array.isArray(c.previous.entries)||JSON.stringify(c.previous.entries)!==JSON.stringify(p.previousWeek)))throw Error('Invalid previous-week reference.');
 if(!c.previous&&p.previousWeek?.length)throw Error('Unexpected previous-week entries.');
 return c;
}
/** Initial readiness is a cheap structural check, never a claim of feasibility.
 * Missing assignments remain visible and are not guessed from names/codes. */
export function weeklyReadiness(c:WeeklyContext):Readiness{
 const p=c.request,kind=p.sessionTypes.find(x=>regular(x.code)),roomsRequired=p.roomsRequired||!!kind?.roomRequired;
 const fatal:string[]=[],issues:TargetIssue[]=[],readyIds:string[]=[];
 const missing=new Set(weekMissing(c).map(x=>x.requirementId));
 if(!p.requirements.some(r=>r.count>0))fatal.push('Configure subject-wise weekly lecture requirements for your batches.');
 if(!kind||!kind.teacherRequired||!kind.batchRequired||!kind.blocksResources||!kind.countsWorkload)fatal.push('Configure a regular lecture type that requires teacher and batch, blocks resources and counts workload.');
 for(const r of p.requirements.filter(r=>r.count>0&&missing.has(r.id))){
  const branch=p.branches.find(b=>b.id===r.branchId&&b.active),subject=p.subjects.find(s=>s.id===r.subjectId&&s.active);
  const batches=r.batchIds.map(id=>p.batches.find(b=>b.id===id&&b.active&&b.branchId===r.branchId&&b.subjectIds.includes(r.subjectId)));
  let reason='';
  if(!branch)reason='Select an active branch';
  else if(!subject||!batches.length||batches.some(b=>!b)||new Set(r.batchIds).size!==r.batchIds.length)reason='Verify active batch and subject assignments';
  else if(!Number.isSafeInteger(r.count)||r.count>1000||!Number.isSafeInteger(r.durationMinutes)||r.durationMinutes<1||r.durationMinutes>1440)reason='Enter a valid weekly count and duration';
  else if(!p.teachers.some(t=>t.active&&t.branchIds.includes(r.branchId)&&t.subjectIds.includes(r.subjectId)&&r.batchIds.every(id=>t.batchIds.includes(id))&&(!r.eligibleTeacherIds?.length||r.eligibleTeacherIds.includes(t.id))&&t.maxDailyMinutes>=r.durationMinutes&&t.maxWeeklyLectures>0))reason='No verified eligible teacher for this branch, subject and batch';
  else if(!p.slots.some(s=>s.branchId===r.branchId&&clockMinutes(s.startTime)>=clockMinutes(branch.open)&&clockMinutes(s.endTime)<=clockMinutes(branch.close)&&clockMinutes(s.endTime)-clockMinutes(s.startTime)>=r.durationMinutes&&s.days.some(day=>batches.every(b=>b!.operatingDays.includes(day)))))reason='No compatible time slot for the batch operating days and lecture duration';
  else if(roomsRequired&&(batches.some(b=>!Number.isSafeInteger(b!.strength)||b!.strength<=0)||!p.rooms.some(x=>x.active&&x.branchId===r.branchId&&x.capacity>0&&x.capacity>=batches.reduce((sum,b)=>sum+b!.strength,0))))reason='Verify batch strengths and provide an active classroom with sufficient seats in this branch';
  if(reason)issues.push({requirementId:r.id,reason});else readyIds.push(r.id);
 }
 if(missing.size>0&&!readyIds.length&&p.requirements.length)fatal.push('No missing target is ready for generation. Resolve the setup issues below.');
 return {fatal,issues,readyIds,roomsRequired};
}
export function targetLabel(m:Master,r:Requirement|undefined){if(!r)return 'Unknown requirement';return `${m.branches.find(b=>b.id===r.branchId)?.name??'Unknown branch'} · ${m.subjects.find(s=>s.id===r.subjectId)?.name??'Unknown subject'} · ${r.batchIds.map(id=>m.batches.find(b=>b.id===id)?.name??'Unknown batch').join(' + ')||'No batch'}`;}
export function roomLabel(r:WeeklyRoom){return [r.buildingName?.trim(),r.name].filter(Boolean).join(' / ');}
/** The Main worker deliberately receives only the redacted title of existing
 * rows. Reattach an original title by exact ID, only for the known sentinel;
 * all other fields still pass the existing strict additive fingerprint guard. */
export function restoreExistingTitles(old:Session[],r:GenerationResult):GenerationResult{
 const originals=new Map(old.map(e=>[e.id,e]));
 return {...r,entries:r.entries.map(e=>originals.has(e.id)&&e.title==='Existing session'?{...e,title:originals.get(e.id)!.title}:e)};
}
export function stageRequest(c:WeeklyContext,base:ScheduleVersion,entries:Session[],stage:{branchId:string;requirementIds:string[]},priorOverride?:readonly Session[]):WeeklyRequest{
 // Only soft prior-week preferences; never clone old exams, cancellations,
 // unavailable teachers or stale reservations into the new target week.
 const prior=(priorOverride??c.request.previousWeek??[]).filter(e=>e.status!=='cancelled'&&c.request.sessionTypes.some(t=>t.id===e.typeId&&regular(t.code)));
 return {...c.request,draftId:base.id,revision:base.revision,mode:'fill',scopeBranchId:stage.branchId,timeLimitSeconds:12,previousWeek:prior,
   objectiveWeights:{stability:20},existing:entries,requirements:c.request.requirements.filter(r=>r.branchId===stage.branchId&&stage.requirementIds.includes(r.id))};
}
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
type Call=(action:string,payload?:GenerationRequest|{draftId?:string},id?:string)=>Promise<unknown>;
export async function weeklyStages(c:WeeklyContext,base:ScheduleVersion,r:Readiness,call:Call,control:RunControl,emit:(line:StageProgress)=>void,status:(s:string)=>void,delay=sleep,uuid:()=>string=()=>crypto.randomUUID(),priorOverride?:readonly Session[]){
 const m=contextMaster(c),eligible=m.requirements.filter(q=>r.readyIds.includes(q.id)),plan=stagePlan({...m,requirements:eligible},m.branches.filter(b=>b.active).map(b=>b.id),2);
 let entries=[...base.entries];const reasons=new Map<string,string>();
 for(let i=0;i<plan.length&&!control.stop;i++){
  const s=plan[i],req=eligible.filter(q=>s.requirementIds.includes(q.id));
  if(!remainingTargets(m,entries,req).length)continue;
  status(`Generating branch ${i+1}/${plan.length}: ${m.branches.find(b=>b.id===s.branchId)?.name??s.branchId}, pass ${s.pass}`);
  const active=await call('list',{draftId:base.id}) as StageJob[];
  if(!Array.isArray(active)||active.some(isActive))throw Error('A scheduler job is already active for this draft. Resume or cancel it in Studio first.');
  if(control.stop)break;
  const token=uuid();let job=await call('generate',{...stageRequest(c,base,entries,s,priorOverride),clientRequestId:token}) as StageJob;
  if(!job?.id||job.clientRequestId!==token||job.draftId!==base.id||job.revision!==base.revision)throw Error('Another request owns that scheduling job. No proposal was saved.');
  control.job=job.id;
  const deadline=Date.now()+150000;
  while(isActive(job)&&!control.stop){
   if(Date.now()>deadline)throw Error('The durable job is still running. Resume or cancel it in Studio before restarting.');
   await delay(1500);if(control.stop)break;
   let updated:StageJob;try{updated=await call('status',undefined,job.id) as StageJob}catch{continue}
   if(!updated||updated.id!==control.job||updated.draftId!==base.id||updated.revision!==base.revision)throw Error('The scheduling job or draft changed; nothing was saved.');job=updated;
  }
  if(control.stop){await call('cancel',undefined,job.id).catch(()=>{});control.job=undefined;break;}
  control.job=undefined;
  if(!job.result||!['optimal','feasible'].includes(job.status)){
   const remaining=remainingTargets(m,entries,req);remaining.forEach(x=>reasons.set(x.requirementId,job.error||job.result?.unmet?.find(y=>y.requirementId===x.requirementId)?.reason||'Search did not produce a valid proposal'));
   emit({branchId:s.branchId,pass:s.pass,status:job.status,added:0,unmet:remaining.reduce((n,x)=>n+x.count,0),message:job.error});
   if(job.result?.conflicts?.some(x=>x.severity==='critical')||['error','cancelled','infeasible'].includes(job.status))throw Error(`Stage stopped: ${job.error||job.result?.conflicts?.[0]?.message||job.status}. Existing sessions are unchanged.`);
   continue;
  }
  const before=entries.length;entries=mergeStage(entries,restoreExistingTitles(entries,job.result),s,base.revision);
  const remaining=remainingTargets(m,entries,req);remaining.forEach(x=>reasons.set(x.requirementId,job.result?.unmet?.find(y=>y.requirementId===x.requirementId)?.reason||'No valid additional placement found within the search limits'));
  emit({branchId:s.branchId,pass:s.pass,status:job.status,added:entries.length-before,unmet:remaining.reduce((n,x)=>n+x.count,0)});
 }
 return {entries,reasons};
}
export function validPreview(r:{valid?:boolean;conflicts?:Conflict[]}){return r?.valid===true&&Array.isArray(r.conflicts)&&r.conflicts.length===0;}
/** Compare planned weekly pattern ignoring IDs, status counts, absolute dates,
 * completion records and titles. Use exact multisets; do not invent moves. */
export function compareWeeklyPattern(previous:Session[],current:Session[],zone:string){
 const key=(s:Session)=>JSON.stringify([s.branchId,s.subjectId,s.typeId,uniq(s.batchIds),weekday(isoDay(s.start,zone)),localTime(s.start,zone).slice(11),mins(s),uniq(s.teacherIds),uniq(s.roomIds)]);
 const left=new Map<string,number>();const a=previous.filter(s=>s.status!=='cancelled'),b=current.filter(s=>s.status!=='cancelled');for(const e of a)left.set(key(e),(left.get(key(e))??0)+1);
 let unchanged=0;for(const e of b){const k=key(e),n=left.get(k)??0;if(n>0){unchanged++;left.set(k,n-1)}}
 return {unchanged,newOrChanged:b.length-unchanged,notRepeated:a.length-unchanged};
}
