import type {GenerationResult,Requirement,Session,ScheduleVersion} from '../../../packages/shared-types';
import type {Master} from './api';
import {makeRequest} from './studioUtils';
export type Stage={branchId:string;requirementIds:string[];pass:number};
export type StageJob={id:string;draftId?:string;revision?:number;clientRequestId?:string;status:string;progress?:number;error?:string;result?:GenerationResult};
export const isActive=(j:StageJob)=>j.status==='queued'||j.status==='running';
/** Scarcer branches first, ordered by optimistic eligible options/target. Two
 * passes allow remaining targets to be reconsidered without dropping earlier
 * assignments. All resource and existing-session context is retained. */
export function stagePlan(m:Master,branchIds:string[],passes:number):Stage[]{
 const groups=m.branches.filter(b=>b.active&&branchIds.includes(b.id)).map(b=>{
  const req=m.requirements.filter(r=>r.branchId===b.id&&r.count>0);
  const scarcity=req.reduce((n,r)=>n+r.count/Math.max(1,m.teachers.filter(t=>t.active&&t.branchIds.includes(r.branchId)&&t.subjectIds.includes(r.subjectId)&&r.batchIds.every(id=>t.batchIds.includes(id))&&(!r.eligibleTeacherIds?.length||r.eligibleTeacherIds.includes(t.id))).length),0);
  return {branchId:b.id,requirementIds:req.map(r=>r.id),scarcity};
 }).filter(g=>g.requirementIds.length).sort((a,b)=>b.scarcity-a.scarcity||a.branchId.localeCompare(b.branchId));
 return Array.from({length:Math.max(1,Math.min(3,Math.floor(passes)))},(_,i)=>groups.map(({branchId,requirementIds})=>({branchId,requirementIds,pass:i+1}))).flat();
}
const stableIds=(a:string[])=>[...a].sort().join('|');
function fingerprint(s:Session){return JSON.stringify([s.id,s.branchId,s.subjectId??null,s.typeId,stableIds(s.batchIds),stableIds(s.teacherIds),stableIds(s.roomIds),s.title,Date.parse(s.start),Date.parse(s.end),s.locked,s.status,s.requirementId??null,s.actualStatus??null])}
export function newStageRequest(m:Master,v:ScheduleVersion,entries:Session[],stage:Stage,timeLimitSeconds:number){
 const req=makeRequest(m,v);
 return {...req,draftId:v.id,mode:'fill' as const,scopeBranchId:stage.branchId,timeLimitSeconds,existing:entries,requirements:req.requirements.filter(r=>stage.requirementIds.includes(r.id)&&r.branchId===stage.branchId)};
}
function exactMatch(s:Session,r:Requirement){return s.branchId===r.branchId&&s.subjectId===r.subjectId&&stableIds(s.batchIds)===stableIds(r.batchIds)&&(Date.parse(s.end)-Date.parse(s.start))===r.durationMinutes*60000&&(!r.eligibleTeacherIds?.length||s.teacherIds.every(t=>r.eligibleTeacherIds!.includes(t)))}
/** Coverage mirrors the bounded engine's regular-session semantics: linked
 * lecture requirements first, then matching manual lecture to one remaining target. */
export function remainingTargets(m:Master,entries:Session[],requirements=m.requirements){
 const regular=new Set(m.sessionTypes.filter(t=>['regular','lecture','regular lecture'].includes(t.code.toLowerCase())).map(t=>t.id));
 const byId=new Map(requirements.map(r=>[r.id,r])),allIds=new Set(m.requirements.map(r=>r.id)),done=new Map<string,number>();
 const bump=(r:Requirement)=>done.set(r.id,(done.get(r.id)??0)+1);
 const manual:Session[]=[];
 for(const s of entries){if(s.status==='cancelled'||!regular.has(s.typeId))continue;const r=s.requirementId?byId.get(s.requirementId):undefined;
  if(r){if(exactMatch(s,r))bump(r)}else if(!s.requirementId||!allIds.has(s.requirementId))manual.push(s);
 }
 const ordered=[...requirements].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
 for(const s of manual){const r=ordered.find(r=>(done.get(r.id)??0)<r.count&&exactMatch(s,r));if(r)bump(r)}
 return requirements.map(r=>({requirementId:r.id,branchId:r.branchId,count:Math.max(0,r.count-(done.get(r.id)??0))})).filter(r=>r.count>0);
}
/** Accept only additive, explicitly scoped and constraint-clean solver output.
 * The database separately validates the merged proposal against current data. */
export function mergeStage(old:Session[],result:GenerationResult,stage:Stage,revision:number):Session[]{
 if(result.revision!==revision||!['feasible','optimal'].includes(result.status)||result.conflicts?.some(c=>c.severity==='critical')||result.requiresManualReview)throw Error('The stage did not return a valid additive proposal.');
 if(!Array.isArray(result.entries)||result.entries.length>10000)throw Error('Invalid stage result size.');
 const incoming=new Map(result.entries.map(e=>[e.id,e]));
 if(incoming.size!==result.entries.length)throw Error('Duplicate session ID.');
 const prev=new Set(old.map(e=>e.id));
 if(old.some(e=>!incoming.has(e.id)||fingerprint(e)!==fingerprint(incoming.get(e.id)!)))throw Error('Stage changed or omitted an existing session; no result applied.');
 const added=result.entries.filter(e=>!prev.has(e.id));
 if(added.some(e=>e.branchId!==stage.branchId||!e.requirementId||!stage.requirementIds.includes(e.requirementId)||e.status!=='scheduled'||e.locked||e.actualStatus||!Number.isFinite(Date.parse(e.start))||Date.parse(e.end)<=Date.parse(e.start)))throw Error('Stage returned an out-of-scope or invalid new session.');
 return [...old,...added];
}
