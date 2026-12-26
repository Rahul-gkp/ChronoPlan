import type {ScheduleVersion,Session} from '../../../packages/shared-types';

export type HistoryMeta=Omit<ScheduleVersion,'entries'>&{entryCount:number;createdAt:string;publishedAt:string|null};
export type AcademicArchive={format:'chronoplan-academic-backup';schemaVersion:1;createdAt:string;organizationId:string;organizationName:string;timezone:string;master:Record<string,unknown>;versions:ScheduleVersion[]};
export type FieldChange={field:string;before:string;after:string};
export type HistoryChange={kind:'added'|'removed'|'modified';before?:Session;after?:Session;fields:FieldChange[]};
export type HistoryDiff={unchanged:number;added:number;removed:number;modified:number;changes:HistoryChange[]};
export const ARCHIVE_MAX_BYTES=20_000_000;
export const RESTORE_MAX_BYTES=5_000_000;
export const RESTORE_MAX_ENTRIES=2000;
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isoTime=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;
const date=/^\d{4}-\d{2}-\d{2}$/;
const states=new Set(['draft','under_review','approved','published','archived']);
const statuses=new Set(['scheduled','confirmed_completed','cancelled']);
const isObject=(v:unknown):v is Record<string,unknown>=> !!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const time=(v:unknown):v is string=>typeof v==='string'&&isoTime.test(v)&&Number.isFinite(Date.parse(v));
export function isMonday(v:unknown):v is string{
 if(typeof v!=='string'||!date.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v&&d.getUTCDay()===1;
}
function validIds(v:unknown):v is string[]{return Array.isArray(v)&&v.length<=1000&&v.every(id)&&new Set(v.map(v=>v.toLowerCase())).size===v.length}
function decodeEntry(x:unknown):Session{
 if(!isObject(x)||!id(x.id)||!id(x.branchId)||!id(x.typeId)||(x.subjectId!==null&&!id(x.subjectId))||
   (x.requirementId!=null&&!id(x.requirementId))||typeof x.title!=='string'||x.title.length>2000||
   typeof x.locked!=='boolean'||typeof x.status!=='string'||!statuses.has(x.status)||!time(x.start)||!time(x.end)||
   Date.parse(x.start)>=Date.parse(x.end)||!validIds(x.teacherIds)||!validIds(x.roomIds)||!validIds(x.batchIds))
  throw Error('Archive contains an invalid session. Nothing has been changed.');
 // No imported keys beyond the known plan schema are passed along.
 return {id:x.id,branchId:x.branchId,typeId:x.typeId,subjectId:x.subjectId as string|null,requirementId:x.requirementId as string|undefined??undefined,title:x.title,locked:x.locked,status:x.status as Session['status'],start:x.start,end:x.end,batchIds:x.batchIds,teacherIds:x.teacherIds,roomIds:x.roomIds};
}
export function decodeArchive(text:string,organizationId:string):AcademicArchive{
 if(new TextEncoder().encode(text).length>ARCHIVE_MAX_BYTES)throw Error('Archive exceeds the 20 MB limit.');
 let x:unknown;try{x=JSON.parse(text)}catch{throw Error('Invalid JSON archive.')}
 if(!isObject(x)||x.format!=='chronoplan-academic-backup'||x.schemaVersion!==1)throw Error('Unsupported ChronoPlan academic archive.');
 if(!id(x.organizationId)||x.organizationId.toLowerCase()!==organizationId.toLowerCase())throw Error('Archive belongs to a different organisation; no records were changed.');
 if(!time(x.createdAt)||typeof x.organizationName!=='string'||typeof x.timezone!=='string'||!isObject(x.master)||!Array.isArray(x.versions))throw Error('Malformed academic archive.');
 const seen=new Set<string>(),versions:ScheduleVersion[]=x.versions.map(v=>{
  if(!isObject(v)||!id(v.id)||seen.has(v.id.toLowerCase())||!isMonday(v.weekStart)||typeof v.state!=='string'||!states.has(v.state)||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||!Array.isArray(v.entries))throw Error('Malformed schedule version in archive.');
  seen.add(v.id.toLowerCase());const entries=v.entries.map(decodeEntry);
  if(new Set(entries.map(e=>e.id.toLowerCase())).size!==entries.length)throw Error('Duplicate archived session identifier.');
  return {id:v.id,weekStart:v.weekStart,state:v.state as ScheduleVersion['state'],revision:v.revision,entries};
 });
 return {format:'chronoplan-academic-backup',schemaVersion:1,createdAt:x.createdAt,organizationId:x.organizationId,organizationName:x.organizationName,timezone:x.timezone,master:x.master,versions};
}
export function assertRestorable(v:ScheduleVersion){
 if(v.entries.length>RESTORE_MAX_ENTRIES||new TextEncoder().encode(JSON.stringify(v.entries)).length>RESTORE_MAX_BYTES)throw Error('Selected version exceeds the 2,000-session or 5 MB restore limit. Use project recovery.');
}
export type ResourceLabel=(kind:string,id:string)=>string;
const canonicalTime=(s:string)=>Number.isFinite(Date.parse(s))?new Date(s).toISOString():s;
const sorted=(xs:string[])=>[...xs].sort();
const norm=(e:Session)=>({branchId:e.branchId,subjectId:e.subjectId??null,typeId:e.typeId,requirementId:e.requirementId??null,title:e.title,locked:e.locked,status:e.status,start:canonicalTime(e.start),end:canonicalTime(e.end),batchIds:sorted(e.batchIds),teacherIds:sorted(e.teacherIds),roomIds:sorted(e.roomIds)});
const exact=(e:Session)=>JSON.stringify(norm(e));
const baseKey=(e:Session)=>JSON.stringify([e.branchId,e.subjectId,e.typeId,e.requirementId??null,sorted(e.batchIds)]);
const timedKey=(e:Session)=>JSON.stringify([canonicalTime(e.start),canonicalTime(e.end),sorted(e.batchIds),e.typeId]);
const fields:Record<keyof ReturnType<typeof norm>,string>={branchId:'Branch',subjectId:'Subject',typeId:'Session type',requirementId:'Lecture requirement',title:'Title',locked:'Locked',status:'Plan status',start:'Starts',end:'Ends',batchIds:'Batches',teacherIds:'Teachers',roomIds:'Classrooms'};
export function compareVersions(before:Session[],after:Session[],label:ResourceLabel=(_kind,id)=>id):HistoryDiff{
 const left=new Set(before),right=new Set(after),changes:HistoryChange[]=[];
 let unchanged=0;
 const display=(k:string,v:unknown)=>Array.isArray(v)?(v.length?v.map(x=>label(k,x)).join(', '):'None'):v===null||v===''?'—':k.endsWith('Id')?label(k,String(v)):typeof v==='boolean'?(v?'Yes':'No'):String(v);
 function pair(a:Session,b:Session){
  left.delete(a);right.delete(b);
  const x=norm(a),y=norm(b),diff:FieldChange[]=[];
  for(const k of Object.keys(fields) as (keyof typeof fields)[])if(JSON.stringify(x[k])!==JSON.stringify(y[k]))diff.push({field:fields[k],before:display(k,x[k]),after:display(k,y[k])});
  if(diff.length)changes.push({kind:'modified',before:a,after:b,fields:diff});else unchanged++;
 }
 function match(key:(e:Session)=>string,unique:boolean){
  const groups=(set:Set<Session>)=>{const m=new Map<string,Session[]>();for(const e of set){const k=key(e);m.set(k,[...(m.get(k)??[]),e]);}return m};
  const a=groups(left),b=groups(right);
  for(const [k,x] of a){const y=b.get(k);if(!y)continue;if(unique&&(x.length!==1||y.length!==1))continue;
   for(let i=0;i<Math.min(x.length,y.length);i++)pair(x[i],y[i]);}
 }
 // Stable IDs are definitive. Cloned versions have fresh IDs, so match exact
 // multisets next, then only one-to-one unambiguous academic/slot identities.
 match(e=>e.id,true);match(exact,false);match(baseKey,true);match(timedKey,true);
 for(const e of left)changes.push({kind:'removed',before:e,fields:[]});
 for(const e of right)changes.push({kind:'added',after:e,fields:[]});
 changes.sort((a,b)=>Date.parse((a.after??a.before)!.start)-Date.parse((b.after??b.before)!.start)||a.kind.localeCompare(b.kind));
 return {unchanged,added:right.size,removed:left.size,modified:changes.filter(x=>x.kind==='modified').length,changes};
}
export function downloadArchive(data:AcademicArchive){
 const text=JSON.stringify(data);
 if(new TextEncoder().encode(text).length>ARCHIVE_MAX_BYTES)throw Error('Archive exceeds the 20 MB download limit.');
 const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='ChronoPlan-Academic-Backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
