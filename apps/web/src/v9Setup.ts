import type {Master,Row} from './api';
import type {Requirement,ScheduleVersion,Session} from '../../../packages/shared-types';

const uniq=(xs:string[])=>[...new Set(xs)].sort();
const equalIds=(a:string[],b:string[])=>JSON.stringify(uniq(a))===JSON.stringify(uniq(b));
const active=<T extends {active:boolean}>(xs:T[])=>xs.filter(x=>x.active);
const regular=(code:string)=>['regular','lecture','regular lecture'].includes(code.trim().toLowerCase());
const clock=(s:string)=>Number(s?.split(':')[0])*60+Number(s?.split(':')[1]);
export const eligible=(m:Master,branchId:string,subjectId:string,batchIds:string[])=>{
 if(!batchIds.length || !m.branches.some(b=>b.id===branchId&&b.active)||!m.subjects.some(s=>s.id===subjectId&&s.active)||!batchIds.every(id=>m.batches.some(b=>b.id===id && b.active && b.branchId===branchId&&b.subjectIds.includes(subjectId))))return [];
 return active(m.teachers).filter(t=>t.branchIds.includes(branchId)&&t.subjectIds.includes(subjectId)&&batchIds.every(id=>t.batchIds.includes(id)));
};
export const targetKey=(r:Pick<Requirement,'branchId'|'subjectId'|'batchIds'>)=>JSON.stringify([r.branchId,r.subjectId,uniq(r.batchIds)]);
export function requirementLabel(m:Master,r:Pick<Requirement,'branchId'|'subjectId'|'batchIds'>){return [m.branches.find(b=>b.id===r.branchId)?.name??'Unknown branch',m.subjects.find(s=>s.id===r.subjectId)?.name??'Unknown subject',r.batchIds.map(id=>m.batches.find(b=>b.id===id)?.name??'Unknown batch').join(' + ')||'No batches'].join(' · ')}
export type SetupIssue={group:string;label:string;reason:string;id:string};
export function setupReadiness(m:Master){
 const issues:SetupIssue[]=[];
 const add=(group:string,label:string,reason:string,id:string)=>issues.push({group,label,reason,id});
 const branches=active(m.branches),teachers=active(m.teachers),batches=active(m.batches),subjects=active(m.subjects),rooms=active(m.rooms);
 const kind=m.sessionTypes.find(t=>regular(t.code));
 const requireRooms=m.roomsRequired||!!kind?.roomRequired;
 if(!branches.length)add('Workspace','Branches','Create at least one active branch','branches');
 if(!subjects.length)add('Workspace','Subjects','Create subjects using actual academic codes','subjects');
 if(!kind?.teacherRequired||!kind.batchRequired||!kind.blocksResources||!kind.countsWorkload)add('Workspace','Regular session type','Configure a regular lecture type with required teacher, batch, resource blocking and workload count','session_types');
 if(!teachers.length)add('Workspace','Teachers','Create active teaching staff','teachers');
 if(!batches.length)add('Workspace','Batches','Create active batches','batches');
 if(!m.requirements.length)add('Workspace','Lecture targets','Add a verified weekly lecture target before generation','requirements');
 for(const branch of branches){
  if(!m.slots.some(s=>s.branchId===branch.id&&clock(s.startTime)>=clock(branch.open)&&clock(s.endTime)<=clock(branch.close)&&clock(s.endTime)>clock(s.startTime)&&s.days.length))add('Branches',branch.name,'No valid automatic-generation slot in branch hours','branch:'+branch.id);
  if(requireRooms&&!rooms.some(r=>r.branchId===branch.id&&r.capacity>0))add('Branches',branch.name,'No active classroom with verified seating','room:'+branch.id);
 }
 for(const t of teachers){
  const gaps=[];if(!subjects.some(s=>t.subjectIds.includes(s.id)))gaps.push('active subject');if(!branches.some(b=>t.branchIds.includes(b.id)))gaps.push('active branch');if(!batches.some(b=>t.batchIds.includes(b.id)&&t.branchIds.includes(b.branchId)))gaps.push('active batch in assigned branch');
  if(gaps.length)add('Teachers',`${t.name} (${t.code})`,'Missing '+gaps.join(', '),t.id);
  if(!Number.isFinite(t.maxDailyLectures)||t.maxDailyLectures<1||!Number.isFinite(t.maxWeeklyLectures)||t.maxWeeklyLectures<1||!Number.isFinite(t.maxDailyMinutes)||t.maxDailyMinutes<1)add('Teachers',t.name,'Verify workload limits','workload:'+t.id);
 }
 for(const b of batches){
  const linked=subjects.filter(s=>b.subjectIds.includes(s.id));
  if(!branches.some(br=>br.id===b.branchId))add('Batches',b.name,'Branch is not active',b.id+':branch');
  if(!linked.length)add('Batches',b.name,'Missing active subject',b.id+':subjects');
  if(!b.operatingDays.length)add('Batches',b.name,'No operating days configured',b.id+':days');
  if(requireRooms&&(!Number.isFinite(b.strength)||b.strength<=0))add('Batches',b.name,'Verify student strength before classroom allocation',b.id+':strength');
  for(const s of linked){
   if(!eligible(m,b.branchId,s.id,[b.id]).length)add('Batch subjects',`${b.name} · ${s.name}`,'No teacher eligible for this branch, subject and batch',b.id+':'+s.id+':teacher');
   if(!m.requirements.some(r=>r.branchId===b.branchId&&r.subjectId===s.id&&r.batchIds.includes(b.id)&&r.count>0))add('Batch subjects',`${b.name} · ${s.name}`,'No weekly lecture target',b.id+':'+s.id+':target');
  }
 }
 for(const r of m.requirements){
  const branch=branches.find(b=>b.id===r.branchId),bs=r.batchIds.map(id=>batches.find(b=>b.id===id));
  let reason='';
  if(!branch||!subjects.some(s=>s.id===r.subjectId)||!r.batchIds.length||uniq(r.batchIds).length!==r.batchIds.length||bs.some(b=>!b||b.branchId!==r.branchId||!b.subjectIds.includes(r.subjectId)))reason='Verify active subject, branch, and every batch';
  else if(!Number.isSafeInteger(r.count)||r.count<1||r.count>1000||!Number.isSafeInteger(r.durationMinutes)||r.durationMinutes<1||r.durationMinutes>1440)reason='Invalid weekly count or duration';
  else if(!eligible(m,r.branchId,r.subjectId,r.batchIds).some(t=>t.maxDailyMinutes>=r.durationMinutes&&t.maxDailyLectures>0&&t.maxWeeklyLectures>0))reason='No eligible teacher with sufficient workload allowance';
  else if(!m.slots.some(s=>s.branchId===r.branchId&&clock(s.startTime)>=clock(branch.open)&&clock(s.endTime)<=clock(branch.close)&&clock(s.endTime)-clock(s.startTime)>=r.durationMinutes&&s.days.some(d=>bs.every(b=>b!.operatingDays.includes(d)))))reason='No compatible generation slot for lecture duration and batch operating days';
  else if(requireRooms&&(bs.some(b=>!Number.isInteger(b!.strength)||b!.strength<=0)||!rooms.some(rm=>rm.branchId===r.branchId&&rm.capacity>0&&rm.capacity>=bs.reduce((n,b)=>n+b!.strength,0))))reason='Verify combined batch size and provide sufficient seats in this branch';
  if(reason)add('Lecture targets',requirementLabel(m,r),reason,r.id);
 }
 const targetCount=m.requirements.reduce((n,r)=>n+Math.max(0,Number.isFinite(r.count)?r.count:0),0);
 return {issues,teachers:teachers.length,batches:batches.length,subjects:subjects.length,rooms:rooms.length,targets:m.requirements.length,targetCount,requireRooms};
}
export type Assignment = {teacherIds:string[];branchId:string;subjectIds:string[];batchIds:string[];assignBatchSubjects:boolean};
export type LinkRow={table:'teacher_subjects'|'teacher_batches'|'teacher_branches'|'batch_subjects';fields:Row;label:string};
export type AssignmentPlan={links:LinkRow[];newEligibility:Array<{teacherId:string;branchId:string;subjectId:string;batchId:string;outsideSelection:boolean}>};
/** The existing V8 schema models three independent teacher scopes, not exact tuples.
 * Calculate all combinations made eligible by additive links, including batch-subject
 * additions that may affect teachers outside the selected teacher set. */
export function assignmentPlan(m:Master,a:Assignment):AssignmentPlan{
 const ts=uniq(a.teacherIds),ss=uniq(a.subjectIds),bs=uniq(a.batchIds);
 if(!ts.length||!ss.length||!bs.length||!a.branchId||ts.length>100||ss.length>100||bs.length>100)throw Error('Select a branch and 1–100 active teachers, subjects and batches.');
 const branch=active(m.branches).find(b=>b.id===a.branchId),teachers=active(m.teachers),subjects=active(m.subjects),batches=active(m.batches);
 if(!branch||ts.some(id=>!teachers.some(t=>t.id===id))||ss.some(id=>!subjects.some(s=>s.id===id))||bs.some(id=>!batches.some(b=>b.id===id&&b.branchId===branch.id)))throw Error('One or more selections are inactive, unavailable or at a different branch.');
 const links:LinkRow[]=[]; const link=(table:LinkRow['table'],fields:Row,label:string)=>links.push({table,fields,label});
 for(const bid of bs)for(const sid of ss){const b=batches.find(b=>b.id===bid)!,s=subjects.find(s=>s.id===sid)!;if(!b.subjectIds.includes(sid)){
  if(!a.assignBatchSubjects)throw Error(`Assign ${s.name} to ${b.name} in Master Data, or explicitly allow missing batch–subject links.`);
  link('batch_subjects',{batch_id:bid,subject_id:sid},`${b.name} → ${s.name}`);
 }}
 for(const tid of ts){const t=teachers.find(t=>t.id===tid)!;if(!t.branchIds.includes(branch.id))link('teacher_branches',{teacher_id:tid,branch_id:branch.id},`${t.name} → ${branch.name}`);for(const sid of ss)if(!t.subjectIds.includes(sid))link('teacher_subjects',{teacher_id:tid,subject_id:sid},`${t.name} → ${subjects.find(s=>s.id===sid)!.name}`);for(const bid of bs)if(!t.batchIds.includes(bid))link('teacher_batches',{teacher_id:tid,batch_id:bid},`${t.name} → ${batches.find(b=>b.id===bid)!.name}`)}
 if(links.length>1000)throw Error('Review up to 1,000 links at once. Narrow this selection.');
 const newEligibility:AssignmentPlan['newEligibility']=[];
 for(const t of teachers){
  const chosen=ts.includes(t.id);const branchesAfter=chosen?uniq([...t.branchIds,branch.id]):t.branchIds;
  const subjectsAfter=chosen?uniq([...t.subjectIds,...ss]):t.subjectIds;
  const batchesAfter=chosen?uniq([...t.batchIds,...bs]):t.batchIds;
  for(const b of batches.filter(b=>batchesAfter.includes(b.id)&&branchesAfter.includes(b.branchId)&&m.branches.some(br=>br.id===b.branchId&&br.active))){
   const newBatchSubjects=a.assignBatchSubjects&&bs.includes(b.id)?uniq([...b.subjectIds,...ss]):b.subjectIds;
   for(const sid of subjectsAfter.filter(s=>subjects.some(x=>x.id===s)&&newBatchSubjects.includes(s))){
    const previous=t.branchIds.includes(b.branchId)&&t.batchIds.includes(b.id)&&t.subjectIds.includes(sid)&&b.subjectIds.includes(sid);
    if(!previous)newEligibility.push({teacherId:t.id,branchId:b.branchId,subjectId:sid,batchId:b.id,outsideSelection:!chosen||!bs.includes(b.id)||!ss.includes(sid)||b.branchId!==branch.id});
   }
  }
 }
 return {links,newEligibility};
}
export function assignmentFingerprint(p:AssignmentPlan){return JSON.stringify([p.links.map(l=>JSON.stringify([l.table,l.fields,l.label])).sort(),p.newEligibility.map(x=>JSON.stringify(x)).sort()])}
export type HistoricalTarget={branchId:string;subjectId:string;batchIds:string[];count:number;durations:number[];sourceIds:string[];existingId?:string;ambiguous:boolean};
export type UnmappedHistorical={id:string;label:string;reason:string};
export function historicalSuggestions(m:Master,versions:ScheduleVersion[]){
 const published=versions.filter(v=>v.state==='published').sort((a,b)=>b.weekStart.localeCompare(a.weekStart)||b.revision-a.revision||a.id.localeCompare(b.id));
 const latest=published[0];const ambiguity=!!latest&&published.some(v=>v.id!==latest.id&&v.weekStart===latest.weekStart);
 const skipped:UnmappedHistorical[]=[];const grouped=new Map<string,HistoricalTarget>();
 if(ambiguity)return {weekStart:latest.weekStart,targets:[],skipped:[],ambiguity:true};
 const kinds=m.sessionTypes.filter(t=>regular(t.code)&&t.teacherRequired&&t.batchRequired&&t.blocksResources&&t.countsWorkload);
 const addSkip=(e:Session,reason:string)=>skipped.push({id:e.id,label:[e.title||'Regular lecture',e.batchIds.map(id=>m.batches.find(b=>b.id===id)?.name??id).join(' + '),e.teacherIds.map(id=>m.teachers.find(t=>t.id===id)?.name??id).join(', '),e.start].filter(Boolean).join(' · '),reason});
 for(const e of latest?.entries??[]){
  if(e.status==='cancelled'||!kinds.some(k=>k.id===e.typeId))continue;
  if(!e.subjectId){addSkip(e,'No verified subject in the published session. Manager must select the correct subject; teacher code is not evidence.');continue;}
  const bs=uniq(e.batchIds);const duration=(Date.parse(e.end)-Date.parse(e.start))/60000;
  if(!bs.length||bs.length!==e.batchIds.length||!Number.isInteger(duration)||duration<1||duration>1440){addSkip(e,'Missing batch or invalid/ambiguous duration');continue;}
  const valid=eligible(m,e.branchId,e.subjectId,bs);
  if(!valid.length||!e.teacherIds.length||!e.teacherIds.every(id=>valid.some(t=>t.id===id))){addSkip(e,'Verify the active branch, batch-subject and teacher eligibility links before using this pattern');continue;}
  const k=targetKey({branchId:e.branchId,subjectId:e.subjectId,batchIds:bs});
  let v=grouped.get(k);if(!v){const matches=m.requirements.filter(r=>targetKey(r)===k);v={branchId:e.branchId,subjectId:e.subjectId,batchIds:bs,count:0,durations:[],sourceIds:[],existingId:matches.length===1?matches[0].id:undefined,ambiguous:matches.length>1};grouped.set(k,v)}
  v.count++;v.sourceIds.push(e.id);if(!v.durations.includes(duration))v.durations.push(duration);
 }
 return {weekStart:latest?.weekStart??null,targets:[...grouped.values()].sort((a,b)=>requirementLabel(m,a).localeCompare(requirementLabel(m,b))),skipped,ambiguity:false};
}
export type TargetForm={existingId?:string;branchId:string;subjectId:string;batchIds:string[];count:string;duration:string;priority:string};
export function buildTarget(m:Master,f:TargetForm){
 const count=Number(f.count),durationMinutes=Number(f.duration),priority=Number(f.priority),batchIds=uniq(f.batchIds);
 if(!f.count.trim()||!f.duration.trim()||!f.priority.trim()||!Number.isSafeInteger(count)||count<1||count>1000||!Number.isSafeInteger(durationMinutes)||durationMinutes<1||durationMinutes>1440||!Number.isSafeInteger(priority)||priority<1||priority>1000)throw Error('Enter weekly count 1–1000, duration 1–1440 minutes and priority 1–1000.');
 if(!m.branches.some(b=>b.active&&b.id===f.branchId)||!m.subjects.some(s=>s.active&&s.id===f.subjectId)||!batchIds.length||batchIds.length>100||batchIds.length!==f.batchIds.length||batchIds.some(id=>!m.batches.some(b=>b.id===id&&b.active&&b.branchId===f.branchId&&b.subjectIds.includes(f.subjectId))))throw Error('Select an active branch, subject, and 1–100 active batches with that verified subject at this branch.');
 const target={branchId:f.branchId,subjectId:f.subjectId,batchIds,count,durationMinutes,priority};
 const matching=m.requirements.filter(r=>targetKey(r)===targetKey(target));
 if(f.existingId){const existing=m.requirements.find(r=>r.id===f.existingId);if(!existing||targetKey(existing)!==targetKey(target)||!equalIds(existing.batchIds,batchIds))throw Error('Existing target identity changed. Reload; change batch/subject links in Master Data.');if(matching.length!==1)throw Error('Multiple matching requirements exist. Resolve duplicates in Master Data.');return {target,existing};}
 if(matching.length)throw Error('A matching weekly target already exists. Select it to edit instead.');
 return {target,existing:undefined};
}
