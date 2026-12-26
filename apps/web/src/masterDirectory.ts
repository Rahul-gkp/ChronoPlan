import {db,type Master,type Row} from './api';

/** Academic identities are retained, including every historical foreign-key link. */
export const archivalTables=['teachers','batches','subjects','classrooms'] as const;
export type ArchivalTable=typeof archivalTables[number];
export function isArchivalTable(table:string):table is ArchivalTable{return archivalTables.some(t=>t===table)}
export type DirectoryStatus='active'|'archived'|'all';
export function statusMatches(row:Row,status:DirectoryStatus){return status==='all'||(status==='active'?row.active===true:row.active===false)}
export function directorySearch(row:Row,query:string,fields:string[],labels:string[]=[]){
 const text=[...fields.map(key=>row[key]),...labels].filter(v=>v!==null&&v!==undefined).join(' ').toLocaleLowerCase();
 return query.trim().toLocaleLowerCase().split(/\s+/).every(term=>text.includes(term));
}
export function archiveImpact(table:ArchivalTable,id:string,data:Master):string[]{
 if(table==='classrooms')return ['New assignments and generation cannot use this classroom while archived. Historical sessions and published room labels remain stored.','Review any upcoming sessions using this room before archiving it. Restore it only after verifying its current seating capacity.'];
 if(table==='teachers'){
  const person=data.teachers.find(t=>t.id===id);return [
   'New scheduling and substitution assignments for this teacher are blocked while archived. Existing sessions remain; review upcoming timetables and arrange replacements.',
   'The teacher portal requires an active teacher record. This is not a sign-in account revocation; manage account access in Members & roles.',
   ...(person?[`Loaded eligibility links retained: ${person.subjectIds.length} subjects, ${person.batchIds.length} batches, ${person.branchIds.length} branches.`]:[]),
  ];
 }
 if(table==='batches')return [
  'New scheduling for this batch is blocked. Existing draft and published snapshots remain stored, but this batch’s student timetable link becomes unavailable until restored. Review upcoming timetables before archiving.',
  `Loaded lecture requirements referencing this batch: ${data.requirements.filter(r=>r.batchIds.includes(id)).length}. Teacher and subject links are retained.`,
 ];
 return [
  'New sessions using this subject cannot pass schedule validation. Existing draft and published sessions remain; review upcoming timetables before archiving.',
  `Loaded links retained: ${data.teachers.filter(t=>t.subjectIds.includes(id)).length} teachers, ${data.batches.filter(b=>b.subjectIds.includes(id)).length} batches, ${data.requirements.filter(r=>r.subjectId===id).length} lecture requirements.`,
 ];
}
/** PATCH only the intended fields. Never upsert an existing identity or its status. */
export async function updateDirectoryRecord(table:ArchivalTable,organizationId:string,id:string,changes:Row){
 if(!db)throw Error('Configure Supabase');
 const {error}=await db.from(table).update(changes).eq('organization_id',organizationId).eq('id',id).select('id').single();
 if(error)throw Error(error.message);
}
/** Compare-and-update avoids flipping a record after another operator changed it. */
export async function setDirectoryActive(table:ArchivalTable,organizationId:string,id:string,active:boolean){
 if(!db)throw Error('Configure Supabase');
 const {error}=await db.from(table).update({active}).eq('organization_id',organizationId).eq('id',id).eq('active',!active).select('id,active').single();
 if(error)throw Error('Unable to change this record. Refresh the directory to confirm its current status and permissions.');
}
