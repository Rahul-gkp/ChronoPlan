import {safeBranding,type Branding} from './branding';
import {createClient} from '@supabase/supabase-js';
import type {Branch,Subject,Course,Teacher,Batch,Room,Slot,Availability,Travel,Requirement,SessionType,Session,GenerationRequest,ScheduleVersion,AcademicEvent} from '../../../packages/shared-types';
function makeClient(){
 const url=String(import.meta.env.VITE_SUPABASE_URL??'').trim(),key=String(import.meta.env.VITE_SUPABASE_ANON_KEY??'').trim();
 if(!url||!key||url.includes('YOUR_PROJECT_REF')||key.includes('YOUR_PUBLIC'))return null;
 try{const target=new URL(url);if(!['https:','http:'].includes(target.protocol)||!target.hostname)return null;return createClient(url,key)}catch{return null}
}
export const db=makeClient();
export const configured=db!==null;
export type Row=Record<string,any>;
export type Org={id:string;name:string;slug:string};
export type Master={branches:Branch[];subjects:Subject[];courses:Course[];teachers:Teacher[];batches:Batch[];rooms:Room[];slots:Slot[];availability:Availability[];travel:Travel[];requirements:Requirement[];sessionTypes:SessionType[];roomsRequired:boolean;timezone:string;branding?:Branding;blockedEvents:AcademicEvent[]};
export async function rpc<T>(name:string,args:Row):Promise<T>{if(!db)throw Error('Configure Supabase');const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data as T}
export async function rows(table:string,o:string):Promise<Row[]>{if(!db)throw Error('Configure Supabase');const {data,error}=await db.from(table).select('*').eq('organization_id',o);if(error)throw Error(error.message);return data??[]}
export async function saveRow(table:string,o:string,row:Row){if(!db)throw Error('Configure Supabase');const {error}=await db.from(table).upsert({...row,organization_id:o});if(error)throw Error(error.message)}
export async function removeRow(table:string,o:string,id:string){if(!db)throw Error('Configure Supabase');const {error}=await db.from(table).delete().eq('organization_id',o).eq('id',id);if(error)throw Error(error.message)}
export async function orgs():Promise<Org[]>{if(!db)return [];const {data,error}=await db.from('organizations').select('id,name,slug');if(error)throw Error(error.message);return data??[]}
const refs=(rows:Row[],key:string,id:string,value:string)=>rows.filter(r=>r[key]===id).map(r=>r[value]);
export async function master(o:string):Promise<Master>{
 const [br,su,co,te,ba,ro,sl,av,tr,rq,ty,ts,tb,tbr,ta,bs,rb,se,ev]=await Promise.all(['branches','subjects','courses','teachers','batches','classrooms','time_slots','teacher_availability','branch_travel_times','batch_lecture_requirements','session_types','teacher_subjects','teacher_batches','teacher_branches','teacher_aliases','batch_subjects','requirement_batches','organization_settings','academic_events'].map(t=>rows(t,o)));
 const base=(r:Row)=>({id:r.id,name:r.name,code:r.code,active:r.active});
 return {branches:br.map(r=>({...base(r),open:r.open,close:r.close})),subjects:su.map(base),courses:co.map(base),
 teachers:te.map(r=>({...base(r),subjectIds:refs(ts,'teacher_id',r.id,'subject_id'),batchIds:refs(tb,'teacher_id',r.id,'batch_id'),branchIds:refs(tbr,'teacher_id',r.id,'branch_id'),aliases:refs(ta,'teacher_id',r.id,'alias'),email:r.email,mobile:r.mobile,weeklyOffs:r.weekly_offs,maxDailyLectures:r.max_daily_lectures,maxWeeklyLectures:r.max_weekly_lectures,maxDailyMinutes:r.max_daily_minutes,maxConsecutive:r.max_consecutive,minBreakMinutes:r.min_break_minutes,substituteEligible:r.substitute_eligible})),
 batches:ba.map(r=>({...base(r),branchId:r.branch_id,courseId:r.course_id,strength:r.strength,operatingDays:r.operating_days,maxDailyClasses:r.max_daily_classes,subjectIds:refs(bs,'batch_id',r.id,'subject_id')})),
 rooms:ro.map(r=>({...base(r),branchId:r.branch_id,capacity:r.capacity,equipment:r.equipment,buildingName:r.building_name??''})),slots:sl.map(r=>({id:r.id,branchId:r.branch_id,label:r.label,startTime:r.start_time,endTime:r.end_time,days:r.days})),
 availability:av.map(r=>({id:r.id,teacherId:r.teacher_id,branchId:r.branch_id,state:r.state,start:r.starts_at,end:r.ends_at})),travel:tr.map(r=>({fromBranchId:r.from_branch_id,toBranchId:r.to_branch_id,minutes:r.minutes})),
 requirements:rq.map(r=>({id:r.id,branchId:r.branch_id,subjectId:r.subject_id,count:r.count,durationMinutes:r.duration_minutes,priority:r.priority,batchIds:refs(rb,'requirement_id',r.id,'batch_id')})),
 sessionTypes:ty.map(r=>({...base(r),color:r.color,teacherRequired:r.teacher_required,roomRequired:r.room_required,batchRequired:r.batch_required,blocksResources:r.blocks_resources,countsWorkload:r.counts_workload,studentVisible:r.student_visible})),
 branding:safeBranding(se[0]?.branding),roomsRequired:se[0]?.rooms_required??false,timezone:se[0]?.timezone??'Asia/Kolkata',blockedEvents:ev.map(r=>({id:r.id,title:r.title,category:r.category,start:r.starts_at,end:r.ends_at,branchId:r.branch_id,teacherIds:r.teacher_id?[r.teacher_id]:[],batchIds:r.batch_id?[r.batch_id]:[],roomIds:r.room_id?[r.room_id]:[],blocksScheduling:r.blocks_scheduling}))};
}
export async function versions(o:string):Promise<ScheduleVersion[]>{const [vv,ee,bb,tt,rr,logs]=await Promise.all(['schedule_versions','schedule_entries','schedule_entry_batches','schedule_entry_teachers','schedule_entry_rooms','session_status_logs'].map(t=>rows(t,o)));
 return vv.map(v=>({id:v.id,weekStart:v.week_start,state:v.state,revision:v.revision,entries:ee.filter(e=>e.version_id===v.id).map(e=>({id:e.id,branchId:e.branch_id,subjectId:e.subject_id,typeId:e.type_id,requirementId:e.requirement_id??undefined,title:e.title,locked:e.locked,status:e.status,actualStatus:logs.filter(l=>l.entry_id===e.id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0]?.status,start:e.starts_at,end:e.ends_at,batchIds:refs(bb,'entry_id',e.id,'batch_id'),teacherIds:refs(tt,'entry_id',e.id,'teacher_id'),roomIds:refs(rr,'entry_id',e.id,'room_id')}))}));}
export async function relation(table:string,o:string,fields:Row){if(!db)throw Error('Configure Supabase');const {error}=await db.from(table).insert({...fields,organization_id:o});if(error)throw Error(error.message)}
export async function deleteRelation(table:string,o:string,fields:Row){if(!db)throw Error('Configure Supabase');let q=db.from(table).delete().eq('organization_id',o);Object.entries(fields).forEach(([k,v])=>{q=q.eq(k,v)});const {error}=await q;if(error)throw Error(error.message)}
export async function saveEntry(o:string,v:ScheduleVersion,e:Session){return rpc<number>('cp_save_entry',{o,v:v.id,expected:v.revision,e})}
export async function scheduler(o:string,action:string,payload?:GenerationRequest|{draftId?:string},id?:string){if(!db)throw Error('Configure Supabase');const {data,error}=await db.functions.invoke('scheduler-proxy',{body:{organizationId:o,action,payload,jobId:id}});if(error)throw Error(error.message);return data}
