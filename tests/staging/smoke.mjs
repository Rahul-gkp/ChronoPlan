import {randomUUID, randomBytes} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {stagingConfig,verifyTestOrganizations,verifyServerMarker,SMOKE_SLUG} from './config.mjs';
import {SupabaseSession} from './http.mjs';

const argv=process.argv.slice(2);
const print=x=>console.log(x);
let checks=0;
function demand(ok,label){if(!ok)throw new Error('Assertion failed: '+label);checks++;print('PASS '+label)}
function denied(result,label,statuses=[400,401,403,404,409,422]){
 demand(!result.ok&&statuses.includes(result.status),label+' (HTTP '+result.status+')');
}
function asArray(value,label){if(!Array.isArray(value))throw new Error('Unexpected '+label+' response');return value}
function nextMondayIST(){
 const local=new Date(Date.now()+330*60000);
 const midnight=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()));
 midnight.setUTCDate(midnight.getUTCDate()+(8-midnight.getUTCDay())%7+(midnight.getUTCDay()===1?7:0));
 return midnight.toISOString().slice(0,10);
}
const uid=randomUUID;
const localTime=(week,hhmm)=>week+'T'+hhmm+':00+05:30';
const named=(id,name,code)=>({id,name,code,active:true});
const dbNamed=(record,o)=>({...record,organization_id:o});

export function fixture(o,w){
 const ids=Object.fromEntries(['branch','subject','teacherA','teacherB','batchA','batchB','room','regular','hidden','slot','req','avail'].map(k=>[k,uid()]));
 const branch={...named(ids.branch,'Fictional branch','SM'),open:'08:00',close:'17:00'};
 const subject=named(ids.subject,'Fictional Physics','SM-P');
 const teacherCommon={branchIds:[ids.branch],subjectIds:[ids.subject],weeklyOffs:[7],maxDailyLectures:4,maxWeeklyLectures:20,maxDailyMinutes:360,maxConsecutive:3,minBreakMinutes:10,substituteEligible:true,aliases:[]};
 const teachers=[
  {...named(ids.teacherA,'Fictional Combined Teacher','SM-T1'),...teacherCommon,batchIds:[ids.batchA,ids.batchB]},
  {...named(ids.teacherB,'Fictional Other Teacher','SM-T2'),...teacherCommon,batchIds:[ids.batchA]}
 ];
 const batchCommon={branchId:ids.branch,courseId:null,subjectIds:[ids.subject],operatingDays:[1,2,3,4,5],maxDailyClasses:4};
 const batches=[
  {...named(ids.batchA,'Fictional Batch A','SM-A'),...batchCommon,strength:20},
  {...named(ids.batchB,'Fictional Batch B','SM-B'),...batchCommon,strength:15}
 ];
 const room={...named(ids.room,'Fictional Room','SM-R'),branchId:ids.branch,capacity:45,equipment:[]};
 const type={id:ids.regular,name:'Regular lecture',code:'regular',color:'#4F46E5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true};
 const hidden={...type,id:ids.hidden,name:'Internal-only session type',code:'internal-hidden',studentVisible:false};
 const availability={id:ids.avail,teacherId:ids.teacherA,branchId:ids.branch,state:'available',start:localTime(w,'09:00'),end:localTime(w,'10:00')};
 const requirement={id:ids.req,batchIds:[ids.batchA,ids.batchB],subjectId:ids.subject,branchId:ids.branch,count:1,durationMinutes:60,priority:1};
 const slot={id:ids.slot,branchId:ids.branch,label:'One generated slot',startTime:'09:00',endTime:'10:00',days:[1]};
 const payload={weekStart:w,timezone:'Asia/Kolkata',branches:[branch],subjects:[subject],teachers,batches,rooms:[room],slots:[slot],sessionTypes:[type,hidden],availability:[availability],requirements:[requirement],existing:[],travel:[],roomsRequired:true,timeLimitSeconds:15,revision:0,blockedEvents:[]};
 const entry=(start,end,{teacher=ids.teacherB,batchIds=[ids.batchA],typeId=ids.regular,title='PRIVATE-FIXTURE-NOTE',requirementId}={})=>({
  id:uid(),branchId:ids.branch,subjectId:ids.subject,batchIds,teacherIds:[teacher],roomIds:[ids.room],typeId,title,start:localTime(w,start),end:localTime(w,end),locked:false,status:'scheduled',...(requirementId?{requirementId}:{})
 });
 const seed=async(client)=>{
  await client.insert('branches',[dbNamed(branch,o)]);
  await client.insert('subjects',[dbNamed(subject,o)]);
  await client.insert('teachers',teachers.map(t=>({organization_id:o,id:t.id,name:t.name,code:t.code,active:true,email:'private-fixture@invalid.test',mobile:'0000000000',weekly_offs:t.weeklyOffs,max_daily_lectures:t.maxDailyLectures,max_weekly_lectures:t.maxWeeklyLectures,max_daily_minutes:t.maxDailyMinutes,max_consecutive:t.maxConsecutive,min_break_minutes:t.minBreakMinutes,substitute_eligible:t.substituteEligible})));
  await client.insert('batches',batches.map(b=>({organization_id:o,id:b.id,name:b.name,code:b.code,branch_id:b.branchId,strength:b.strength,operating_days:b.operatingDays,max_daily_classes:b.maxDailyClasses,active:true})));
  await client.insert('classrooms',[{organization_id:o,id:room.id,name:room.name,code:room.code,branch_id:room.branchId,capacity:room.capacity,active:true}]);
  await client.insert('teacher_subjects',teachers.map(t=>({organization_id:o,teacher_id:t.id,subject_id:ids.subject})));
  await client.insert('teacher_branches',teachers.map(t=>({organization_id:o,teacher_id:t.id,branch_id:ids.branch})));
  await client.insert('teacher_batches',teachers.flatMap(t=>t.batchIds.map(b=>({organization_id:o,teacher_id:t.id,batch_id:b}))));
  await client.insert('batch_subjects',batches.map(b=>({organization_id:o,batch_id:b.id,subject_id:ids.subject})));
  await client.insert('session_types',[type,hidden].map(t=>({organization_id:o,id:t.id,name:t.name,code:t.code,color:t.color,teacher_required:t.teacherRequired,room_required:t.roomRequired,batch_required:t.batchRequired,blocks_resources:t.blocksResources,counts_workload:t.countsWorkload,student_visible:t.studentVisible})));
  await client.insert('time_slots',[{organization_id:o,id:slot.id,branch_id:slot.branchId,label:slot.label,start_time:slot.startTime,end_time:slot.endTime,days:slot.days}]);
  await client.insert('teacher_availability',[{organization_id:o,id:availability.id,teacher_id:availability.teacherId,branch_id:availability.branchId,state:availability.state,starts_at:availability.start,ends_at:availability.end}]);
  const n=await client.rpc('cp_import_requirements',{o,records:[{id:requirement.id,branch_id:requirement.branchId,subject_id:requirement.subjectId,batch_ids:requirement.batchIds,count:requirement.count,duration_minutes:requirement.durationMinutes,priority:requirement.priority}]});
  if(n!==1)throw new Error('Requirement import did not return exactly one row');
 };
 return {ids,payload,entry,seed};
}
async function poll(client,o,job){
 if(!job?.id)throw new Error('Scheduler job has no ID');
 const deadline=Date.now()+150000;
 while(['queued','running'].includes(job.status)){
  if(Date.now()>deadline)throw new Error('Scheduler job deadline exceeded; no result applied');
  await wait(2000);job=await client.edge(o,'status',undefined,job.id);
 }
 if(!['optimal','feasible'].includes(job.status)||!job.result)throw new Error('Scheduler returned non-success terminal status');
 return job.result;
}
async function liveSmoke(cfg){
 const a=new SupabaseSession(cfg),b=new SupabaseSession(cfg),anon=new SupabaseSession(cfg);
 const run=randomBytes(8).toString('hex'),slugA='cp-smoke-'+run+'-a',slugB='cp-smoke-'+run+'-b',week=nextMondayIST();
 let oa,ob,v,f,opened=false;
 try{
  const userA=await a.signin(cfg.users[0]),userB=await b.signin(cfg.users[1]);
  demand(userA!==userB,'two distinct authenticated Supabase users');
  await verifyServerMarker(a,cfg.ref);await verifyServerMarker(b,cfg.ref);
  demand(true,'server-side stage-only marker permits both fictional accounts and this exact project reference');
  // Strict preflight: dedicated logins may have prior smoke orgs, never real or unknown orgs.
  // Page only slug metadata; respect a server-side row cap and fail closed on too many prior runs.
  for(const client of [a,b]){
   let offset=0;
   for(;;){
    const r=client.expect(await client.request('/rest/v1/organizations?select=slug&order=id.asc&limit=100&offset='+offset),'Read own organization names');
    verifyTestOrganizations(r);
    if(!r.length)break;offset+=r.length;
    if(offset>=1000)throw new Error('Too many existing test organizations; use fresh staging test accounts');
   }
  }
  print('Run namespace: '+run+' | fixture week: '+week);
  oa=await a.rpc('cp_create_organization',{n:'ChronoPlan Smoke '+run+' A',s:slugA});
  ob=await b.rpc('cp_create_organization',{n:'ChronoPlan Smoke '+run+' B',s:slugB});
  demand(!!oa&&!!ob&&oa!==ob,'two independent organizations created');
  demand(await a.rpc('cp_member_role',{o:oa})==='owner'&&await b.rpc('cp_member_role',{o:ob})==='owner','owner role recorded in each separate tenant');
  f=fixture(oa,week);
  await f.seed(a);
  const otherBranch=uid();
  await b.insert('branches',[{organization_id:ob,id:otherBranch,name:'Fictional Other Organization Branch',code:'OTHER',active:true}]);
  demand((await a.select('branches',{organization_id:oa})).length===1&&(await b.select('branches',{organization_id:ob})).length===1,'ordinary owner PostgREST reads own tenant fixtures');
  demand((await a.select('branches',{organization_id:ob})).length===0&&(await b.select('teachers',{organization_id:oa})).length===0,'RLS denies cross-tenant master reads');
  denied(await b.request('/rest/v1/branches',{method:'POST',body:[{organization_id:oa,name:'Forbidden fixture',code:'NO',active:true}],prefer:'return=minimal'}),'RLS denies cross-tenant insertion');
  const patch=await b.patchRaw('branches',{organization_id:oa,id:f.ids.branch},{name:'Forbidden fixture'});
  if(patch.ok)demand(Array.isArray(patch.data)&&patch.data.length===0,'RLS filters cross-tenant update to no rows');
  else denied(patch,'RLS denies cross-tenant update');
  demand((await a.select('branches',{organization_id:oa}))[0].name==='Fictional branch','cross-tenant attempt did not mutate target row');
  denied(await b.rpcRaw('cp_create_draft',{o:oa,w:week}),'outsider cannot create a draft in tenant A');
  v=await a.rpc('cp_create_draft',{o:oa,w:week});
  const entryX=f.entry('11:00','12:00'),entryY=f.entry('13:00','14:00');
  // Two independent HTTP requests with the same expected revision must not both commit.
  const contenders=await Promise.all([a.rpcRaw('cp_save_entry',{o:oa,v,expected:0,e:entryX}),a.rpcRaw('cp_save_entry',{o:oa,v,expected:0,e:entryY})]);
  demand(contenders.filter(r=>r.ok).length===1&&contenders.filter(r=>!r.ok&&[400,409].includes(r.status)).length===1,'concurrent draft edits accept exactly one stale-revision winner');
  let manual=contenders[0].ok?entryX:entryY;
  let revision=(await a.select('schedule_versions',{organization_id:oa,id:v}))[0]?.revision;
  demand(revision===1&&(await a.select('schedule_entries',{organization_id:oa,version_id:v})).length===1,'concurrent writes leave one session and one revision');
  const independent=await a.rpc('cp_create_draft',{o:oa,w:week});
  demand(await a.rpc('cp_save_entry',{o:oa,v:independent,expected:0,e:{...manual,id:uid()}})===1,'separate draft versions permit independent reservation scopes');
  denied(await b.rpcRaw('cp_save_entry',{o:oa,v,expected:1,e:{...manual,title:'FORBIDDEN'}}),'outsider cannot edit timetable RPC');
  let generated;
  let payload={...f.payload,existing:[manual],draftId:v,revision};
  if(cfg.mode==='full'){
   denied(await b.edgeRaw(oa,'generate',payload),'Edge gateway denies outsider generation in tenant A',[401,403]);
   const job=await a.edge(oa,'generate',payload);
   demand(!!job?.id,'authenticated Edge generation starts a real scheduler job');
   denied(await b.edgeRaw(ob,'status',undefined,job.id),'scheduler rejects foreign-tenant job read',[401,403,404]);
   const first=await poll(a,oa,job);
   demand(first.revision===revision&&Array.isArray(first.unmet)&&!first.unmet.length,'live solver meets combined lecture target');
   // Change the current draft after generation; the original result must no longer apply.
   manual={...manual,title:'PRIVATE-FIXTURE-NOTE-EDITED'};
   revision=await a.rpc('cp_save_entry',{o:oa,v,expected:revision,e:manual});
   denied(await a.rpcRaw('cp_apply_generated',{o:oa,v,expected:first.revision,entries:first.entries}),'stale scheduler result rejected after real edit');
   payload={...payload,existing:[manual],revision};
   const result=await poll(a,oa,await a.edge(oa,'generate',payload));
   demand(result.revision===revision&&result.unmet.length===0&&result.entries.some(e=>e.requirementId===f.ids.req),'fresh live generation returns current revision and combined requirement');
   const independentValidation=await a.edge(oa,'validate',{...payload,existing:result.entries});
   demand(Array.isArray(independentValidation.conflicts)&&independentValidation.conflicts.length===0,'live scheduler independently validates its result');
   generated=result.entries.find(e=>e.requirementId===f.ids.req);
   revision=await a.rpc('cp_apply_generated',{o:oa,v,expected:revision,entries:result.entries});
  }else{
   print('SKIP deployed scheduler and Edge gateway (explicit db-only mode; not full live certification)');
   generated=f.entry('09:00','10:00',{teacher:f.ids.teacherA,batchIds:[f.ids.batchA,f.ids.batchB],requirementId:f.ids.req,title:'Regular lecture'});
   manual={...manual,title:'PRIVATE-FIXTURE-NOTE-EDITED'};
   revision=await a.rpc('cp_save_entry',{o:oa,v,expected:revision,e:manual});
   denied(await a.rpcRaw('cp_apply_generated',{o:oa,v,expected:revision-1,entries:[generated]}),'stale bulk fixture rejected after edit');
   revision=await a.rpc('cp_apply_generated',{o:oa,v,expected:revision,entries:[manual,generated]});
  }
  demand(generated?.teacherIds?.includes(f.ids.teacherA)&&generated.batchIds.includes(f.ids.batchA)&&generated.batchIds.includes(f.ids.batchB),'combined session retains explicit eligible teacher and both batches');
  demand((await a.select('schedule_entries',{organization_id:oa,version_id:v})).length===2,'atomic application preserves manual session and appends combined one');
  const gres=await a.select('resource_reservations',{organization_id:oa,version_id:v,entry_id:generated.id});
  demand(gres.length===4&&gres.filter(x=>x.kind==='batch').length===2,'combined session reserves teacher, each batch, and room exactly once');
  denied(await a.rpcRaw('cp_save_entry',{o:oa,v,expected:revision,e:{...generated,id:uid()}}),'server rejects duplicate overlapping generated session');
  const hidden=f.entry('15:00','16:00',{typeId:f.ids.hidden,title:'PRIVATE-HIDDEN-FIXTURE'});
  revision=await a.rpc('cp_save_entry',{o:oa,v,expected:revision,e:hidden});
  demand(asArray(await a.rpc('cp_validate_version',{o:oa,v}),'validation').length===0,'authoritative PostgreSQL validation reports zero hard conflicts');
  // Turn tenant B's owner into an explicitly linked teacher *only* in tenant A.
  await a.rpc('cp_set_member',{o:oa,u:userB,r:'teacher'});
  await a.rpc('cp_teacher_link',{o:oa,u:userB,t:f.ids.teacherA});
  demand(await b.rpc('cp_member_role',{o:oa})==='teacher'&&await b.rpc('cp_member_role',{o:ob})==='owner','same user has scoped teacher and owner roles in separate tenants');
  demand((await b.select('teachers',{organization_id:oa})).length===0&&(await b.select('schedule_entries',{organization_id:oa})).length===0,'linked teacher cannot read private master data or draft rows');
  denied(await b.rpcRaw('cp_approve',{o:oa,v,expected:revision}),'teacher cannot approve a draft');
  const pre=await b.rpc('cp_teacher_portal',{o:oa,w:week});demand(Array.isArray(pre.entries)&&pre.entries.length===0,'teacher portal does not expose unpublished draft');
  opened=true; // even an uncertain enable response is eligible for explicit, read-verified failure revocation
  const token=await a.rpc('cp_set_public_batch',{o:oa,b:f.ids.batchA,enabled:true});
  demand(typeof token==='string'&&token.length===64,'public link explicitly enabled for fixture batch');
  demand(await anon.rpc('cp_public_schedule',{slug:slugA,token,w:week})===null,'anonymous link cannot disclose unpublished schedule');
  await a.rpc('cp_review',{o:oa,v,expected:revision});
  revision=(await a.select('schedule_versions',{organization_id:oa,id:v}))[0].revision;
  revision=await a.rpc('cp_approve',{o:oa,v,expected:revision});
  revision=await a.rpc('cp_publish',{o:oa,v,expected:revision});
  demand((await a.select('schedule_versions',{organization_id:oa,id:v}))[0].state==='published','live review, approval and publication committed');
  denied(await a.rpcRaw('cp_save_entry',{o:oa,v,expected:revision,e:{...manual,title:'MUTATE'}}),'published version rejects edit');
  const pub=await anon.rpc('cp_public_schedule',{slug:slugA,token,w:week});
  demand(pub?.version===v&&pub.entries?.length===2,'anonymous published snapshot has only two student-visible sessions');
  demand(pub.entries.every(e=>e.batchNames?.length===1&&e.batchNames[0]==='Fictional Batch A'&&e.roomNames?.length===0),'public scope redacts other combined batch name and default room details');
  const serial=JSON.stringify(pub);
  demand(!serial.includes('PRIVATE-')&&!serial.includes('private-fixture@invalid.test')&&!serial.includes('0000000000')&&!serial.includes('Internal-only session type'),'public response excludes internal fields and hidden session');
  denied(await anon.selectRaw('published_entry_snapshots',{organization_id:oa}),'anonymous direct snapshot table access denied',[401,403,404]);
  demand(await anon.rpc('cp_public_schedule',{slug:slugB,token,w:week})===null,'public token cannot be reused in another tenant');
  const portal=await b.rpc('cp_teacher_portal',{o:oa,w:week});
  demand(portal.teacherId===f.ids.teacherA&&portal.entries?.length===1&&portal.entries[0].id===generated.id,'teacher portal shows only own assigned published class');
  denied(await a.rpcRaw('cp_teacher_portal',{o:oa,w:week}),'unlinked owner cannot impersonate teacher portal');
  // Change current master label, but published snapshot must remain unchanged.
  a.expect(await a.patchRaw('teachers',{organization_id:oa,id:f.ids.teacherA},{name:'Fictional Renamed After Publish'}),'Rename fictional published teacher master');
  const stable=await anon.rpc('cp_public_schedule',{slug:slugA,token,w:week});
  demand(stable.entries.some(e=>e.teacherNames?.includes('Fictional Combined Teacher'))&&JSON.stringify(stable)===serial,'public snapshot stays immutable after master rename');
  await a.rpc('cp_set_public_batch',{o:oa,b:f.ids.batchA,enabled:false});opened=false;
  demand(await anon.rpc('cp_public_schedule',{slug:slugA,token,w:week})===null,'revoked public token no longer serves fixture schedule');
  opened=true;const token2=await a.rpc('cp_set_public_batch',{o:oa,b:f.ids.batchA,enabled:true});
  demand(typeof token2==='string'&&token2!==token&&await anon.rpc('cp_public_schedule',{slug:slugA,token,w:week})===null,'re-enable rotates token; old token remains revoked');
  await a.rpc('cp_set_public_batch',{o:oa,b:f.ids.batchA,enabled:false});opened=false;
  demand(await anon.rpc('cp_public_schedule',{slug:slugA,token:token2,w:week})===null,'second token revoked');
  print('PASS '+checks+' live assertions | '+cfg.mode+' | namespace '+run);
  print('Fictional organizations retained for review. No account deletion, project reset or production-data cleanup performed.');
 }finally{
  // Do not delete organizations/users, touch an older run, or clear any tenant.
  // On interrupted/failing runs only, optionally revoke a link for this exact created fixture.
  if(opened&&cfg.cleanup&&oa&&f?.ids?.batchA&&SMOKE_SLUG.test(slugA)){
   try{
    const owned=await a.select('organizations',{id:oa,slug:slugA});
    if(owned.length!==1||await a.rpc('cp_member_role',{o:oa})!=='owner')throw new Error('Cannot re-verify exact fixture ownership');
    const active=asArray(await a.rpc('cp_list_public_batches',{o:oa}),'public link list').find(x=>x.batchId===f.ids.batchA&&x.enabled===true);
    if(active)await a.rpc('cp_set_public_batch',{o:oa,b:f.ids.batchA,enabled:false});
    print(active?'Failure cleanup: revoked only current-run fictional batch link.':'Failure cleanup: current-run fictional batch link already absent or disabled.');
   }catch{print('Failure cleanup could not verify/revoke current-run link. Review this run in the staging app; no other data touched.')}
  }
 }
}

if(argv.includes('--run')&&argv.length===1){
 try{const cfg=stagingConfig(process.env);await liveSmoke(cfg)}catch(e){console.error('STAGING SMOKE STOPPED: '+(e instanceof Error?e.message:'Unexpected failure'));process.exitCode=1}
}else if(argv.includes('--check-config')&&argv.length===1){
 try{const cfg=stagingConfig(process.env);print('Configuration interlock accepted for dedicated staging ('+cfg.mode+'). No network requests made.')}
 catch(e){console.error('STAGING INTERLOCK: '+e.message);process.exitCode=1}
}else if(process.argv[1]?.endsWith('smoke.mjs')){
 console.error('Explicit --run or --check-config required. No network requests made.');process.exitCode=1;
}
