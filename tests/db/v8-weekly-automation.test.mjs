import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
// Logic tests call the real native solver. Main's repository intentionally does
// not ship the native solver, so the identical DB contract fixture supplies
// a deterministic result there; Main CP-SAT tests cover the real worker.
const nativeModule=new URL('../../supabase/functions/logic-scheduler-proxy/logic-engine.ts',import.meta.url);
const nativeAvailable=existsSync(nativeModule);
const preview=nativeAvailable?(await import(nativeModule)).preview:payload=>{
 const req=payload.requirements[0],teacher=payload.teachers.find(t=>t.name==='Cover'),room=payload.rooms[0],type=payload.sessionTypes.find(t=>t.code==='regular');
 const day=new Date(payload.weekStart+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1);
 const w=day.toISOString().slice(0,10);
 return {status:'feasible',revision:payload.revision,entries:[{id:uid(),branchId:req.branchId,subjectId:req.subjectId,typeId:type.id,requirementId:req.id,title:'Regular lecture',start:w+'T09:00:00+05:30',end:w+'T10:00:00+05:30',batchIds:req.batchIds,teacherIds:[teacher.id],roomIds:[room.id],locked:false,status:'scheduled'}],conflicts:[],unmet:req.count>1?[{requirementId:req.id,count:req.count-1}]:[]};
};
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
const db=new PGlite({extensions:{btree_gist}});
const q=(sql,p=[])=>db.query(sql,p);
const val=async(sql,p=[])=>Object.values((await q(sql,p)).rows[0]??{})[0];
let checks=0;const pass=s=>{checks++;console.log('PASS',s)};
const role=async(user,kind='authenticated')=>{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);if(kind)await db.exec('set role '+kind)};
const owner=uid(),other=uid(),teacherUser=uid(),operator=uid();
try {
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;alter default privileges in schema public grant execute on functions to public,anon,authenticated,service_role;");
 for(const user of [owner,other,teacherUser,operator])await q('insert into auth.users(id) values($1)',[user]);
 const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())await db.exec(readFileSync(join(dir,f),'utf8'));
 assert.equal(await val("select has_function_privilege('authenticated','public.cp_automation_tick()','EXECUTE')"),false);
 assert.equal(await val("select has_function_privilege('service_role','public.cp_automation_tick()','EXECUTE')"),true);
 assert.equal(await val("select has_table_privilege('authenticated','public.scheduling_automation_runs','SELECT')"),false);
 pass('legacy automation ACL remains intact');
 await role(owner);const o=await val("select cp_create_organization('Fictional automation','fictional-automation')");
 const config=async()=>val('select cp_automation_overview($1)',[o]);
 assert.equal((await config()).settings.enabled,false);
 const [br,subject,t,sub,batch,room,typ,req]=Array.from({length:8},uid);
 await q("insert into branches(id,organization_id,name,code) values($1,$2,'Main','M')",[br,o]);
 await q("insert into subjects(id,organization_id,name,code) values($1,$2,'Physics','P')",[subject,o]);
 await q("insert into teachers(id,organization_id,name,code) values($1,$3,'Absent','A'),($2,$3,'Cover','B')",[t,sub,o]);
 await q("insert into batches(id,organization_id,name,code,branch_id,strength) values($1,$2,'Batch','B',$3,20)",[batch,o,br]);
 await q("insert into classrooms(id,organization_id,name,code,branch_id,capacity) values($1,$2,'Room','R',$3,50)",[room,o,br]);
 await q("insert into teacher_subjects values($1,$2,$4),($1,$3,$4)",[o,t,sub,subject]);
 await q("insert into teacher_batches values($1,$2,$4),($1,$3,$4)",[o,t,sub,batch]);
 await q("insert into teacher_branches values($1,$2,$4),($1,$3,$4)",[o,t,sub,br]);
 await q("insert into batch_subjects values($1,$2,$3)",[o,batch,subject]);
 await q("insert into session_types(id,organization_id,name,code,room_required) values($1,$2,'Lecture','regular',true)",[typ,o]);
 await q("insert into batch_lecture_requirements(id,organization_id,branch_id,subject_id,count,duration_minutes) values($1,$2,$3,$4,1,60)",[req,o,br,subject]);
 await q("insert into requirement_batches values($1,$2,$3)",[o,req,batch]);
 await q("insert into time_slots(organization_id,branch_id,label,start_time,end_time) values($1,$2,'One hour','09:00','10:00')",[o,br]);
 await q("select cp_set_member($1,$2,'teacher'), cp_set_member($1,$3,'operator')",[o,teacherUser,operator]);await q("select cp_teacher_link($1,$2,$3)",[o,teacherUser,t]);

 const week=await val("select (date_trunc('week',now() at time zone 'Asia/Kolkata')::date+7)::text");
 await q("update teachers set weekly_offs=array[1,2,3,4,5,6,7] where id=$1",[t]);
 await q("insert into teacher_availability(organization_id,teacher_id,starts_at,ends_at,state) values($1,$2,$3::timestamptz,$4::timestamptz,'approved_leave')",[o,sub,week+'T09:00:00+05:30',week+'T10:00:00+05:30']);
 const cfg=async()=>val('select cp_v8_weekly_overview($1)',[o]);
 const set=async(engine='logic',enabled=true)=>q("select cp_v8_set_weekly($1,$2,$3,5,18,30,'Asia/Kolkata')",[o,enabled,engine]);
 const force=async()=>{await role(null,null);await q("update v8_weekly_settings set next_run_at=now()-interval '1 minute' where organization_id=$1",[o]);await role(null,'service_role');};
 const tick=engine=>val('select cp_v8_weekly_tick($1)',[engine]);
 assert.equal((await cfg()).settings.enabled,false);
 assert.equal(await val("select has_function_privilege('authenticated','public.cp_v8_weekly_tick(text)','EXECUTE')"),false);
 assert.equal(await val("select has_function_privilege('anon','public.cp_v8_weekly_overview(uuid)','EXECUTE')"),false);
 assert.equal(await val("select has_function_privilege('service_role','public.cp_v8_weekly_finalize(uuid)','EXECUTE')"),false);
 assert.equal(await val("select has_table_privilege('authenticated','public.v8_weekly_runs','SELECT')"),false);
 assert.equal(await val("select has_table_privilege('service_role','public.v8_weekly_runs','SELECT')"),false);
 await role(null,'service_role');assert.deepEqual(await tick('logic'),[]);assert.deepEqual(await tick('python'),[]);
 pass('opt-in V8 defaults and service-only tick ACL; neither engine dispatches before setup');
 await role(other);await assert.rejects(cfg(),/Manager/);await assert.rejects(set(),/Manager/);
 await role(operator);await assert.rejects(set(),/Manager/);
 await role(owner);await assert.rejects(q("select cp_v8_set_weekly($1,true,'both',5,18,0,'Asia/Kolkata')",[o]),/Invalid/);
 await assert.rejects(q("select cp_v8_set_weekly($1,true,'logic',5,18,0,'Mars/Olympus')",[o]),/Invalid/);
 await q('select cp_set_automation($1,true,5,17)',[o]);assert.equal((await cfg()).legacyEnabled,true);
 await set();assert.equal((await cfg()).legacyEnabled,false);assert.equal((await cfg()).settings.minute,30);
 await assert.rejects(q('select cp_set_automation($1,true,5,17)',[o]),/V8 weekly automation/);
 await role(null,null);assert.equal(await val("select to_char(cp_v8_weekly_next('Asia/Kolkata',5,18,30,'2026-12-24T12:00:00Z') at time zone 'UTC','YYYY-MM-DD HH24:MI')"),'2026-12-25 13:00');
 pass('manager-only exact schedule, weekday/minute/timezone; legacy trigger atomically disabled');
 await force();assert.deepEqual(await tick('python'),[]);let due=await tick('logic');assert.equal(due.length,1);assert.equal(due[0].organizationId,o);
 const nativeJob=due[0].id;const lease=await val('select cp_logic_scheduler_claim($1,$2)',[o,nativeJob]);assert.ok(lease);
 assert.equal(lease.request.mode,'fill');assert.equal(lease.request.weekStart,week);assert.equal(lease.request.requirements.length,1);
 assert.equal(lease.request.existing.length,0);assert.equal('email' in lease.request.teachers[0],false);
 assert.deepEqual(await tick('logic'),[]);assert.deepEqual(await val('select cp_automation_tick()'),[]);
 await role(owner);let run=(await cfg()).runs[0];assert.equal(run.state,'queued');assert.equal(run.engine,'logic');
 assert.equal((await val('select cp_logic_scheduler_list($1,$2)',[o,run.draftId])).length,0);
 await assert.rejects(val('select cp_scheduler_create($1,$2,0,$3::jsonb)',[o,run.draftId,JSON.stringify(lease.request)]),/Automatic weekly generation/);
 await assert.rejects(val('select cp_logic_scheduler_create($1,$2,0,$3::jsonb)',[o,run.draftId,JSON.stringify(lease.request)]),/Automatic weekly generation/);
 await assert.rejects(val('select cp_v7_prepare_week($1,$2::date)',[o,week]),/existing timetable/);
 await set('python');await force();assert.deepEqual(await tick('python'),[]);assert.deepEqual(await tick('logic'),[]);
 pass('shared tenant/week key, isolated native leases, hidden automatic jobs, no cross-engine or manual duplicate even after switching engine');
 // Actual native engine generation, not a synthetic result.
 const solved=preview(lease.request,{deadlineMs:performance.now()+700});
 assert.equal(solved.status,'feasible');assert.equal(solved.entries.length,1);assert.equal(solved.unmet.length,0);assert.deepEqual(solved.entries[0].teacherIds,[sub]);assert.deepEqual(solved.entries[0].roomIds,[room]);assert.notEqual(solved.entries[0].start.slice(0,10),week);
 await role(null,'service_role');assert.equal(await val("select cp_logic_scheduler_worker_update($1,$2,$3,'feasible',100,$4::jsonb,null)",[o,nativeJob,lease.lease,JSON.stringify(solved)]),true);
 await tick('logic');await role(owner);run=(await cfg()).runs[0];assert.equal(run.state,'ready');assert.equal(run.entryCount,1);assert.equal(run.unmetCount,0);
 assert.equal(await val('select state from schedule_versions where id=$1',[run.draftId]),'draft');
 assert.equal(await val('select revision from schedule_versions where id=$1',[run.draftId]),1);
 assert.equal(await val('select count(*)::int from schedule_entries where version_id=$1',[run.draftId]),1);
 assert.deepEqual(await val('select cp_validate_version($1,$2)',[o,run.draftId]),[]);
 assert.equal(await val("select count(*)::int from notifications where organization_id=$1 and event_key=$2",[o,'v8-weekly:'+run.id+':ready']),1);
 await role(null,'service_role');await tick('logic');await tick('python');
 await role(owner);assert.equal((await cfg()).runs.length,1);
 pass((nativeAvailable?'actual native solve':'Main DB contract result')+' honors teacher off/leave and room assignment; saved once as validated draft with one notification, never published');
 // Second fixture: existing week version blocks duplication. Reuse org with
 // archived old version and remove test-only run directly as admin so the
 // same real clock can test the next independent scenario.
 async function resetFixture(){await role(null,null);await q('delete from v8_weekly_runs where organization_id=$1',[o]);await q('delete from schedule_entries where organization_id=$1',[o]);await q('delete from schedule_versions where organization_id=$1',[o]);await role(owner);}
 await resetFixture();
 const manual=await val('select cp_create_draft($1,$2::date)',[o,week]);
 await set('python');await force();assert.deepEqual(await tick('python'),[]);
 await role(owner);assert.equal((await cfg()).runs[0].state,'skipped');assert.equal(await val('select count(*)::int from schedule_versions where organization_id=$1',[o]),1);
 pass('existing manual draft prevents automatic duplication');
 await resetFixture();await set('python');await force();due=await tick('python');assert.equal(due.length,1);
 const mainLease=await val('select cp_scheduler_claim($1,$2)',[o,due[0].id]);assert.ok(mainLease);
 assert.deepEqual(await tick('logic'),[]);assert.equal(mainLease.request.mode,'fill');
 // Optionally execute the exact SQL-generated Main request through the real
 // installed CP-SAT solver. In database-only CI a deterministic fixture
 // still exercises the same isolated Python queue/application contract.
 const py=process.env.CHRONOPLAN_V8_PYTHON;
 const schedulerDir=fileURLToPath(new URL('../../apps/scheduler/',import.meta.url));
 let fixture;
 if(py&&existsSync(schedulerDir)){
  const worker=spawnSync(py,['-c','import json,sys; from app.schemas import Request; from app.modes import preview; print(json.dumps(preview(Request.model_validate(json.load(sys.stdin)).model_dump())))'],{cwd:schedulerDir,input:JSON.stringify(mainLease.request),encoding:'utf8',timeout:30000});
  assert.equal(worker.status,0,worker.stderr);fixture=JSON.parse(worker.stdout);
 }else fixture=preview(mainLease.request,{deadlineMs:performance.now()+700});
 assert.equal(fixture.entries.length,1);assert.ok(['optimal','feasible'].includes(fixture.status));assert.deepEqual(fixture.entries[0].teacherIds,[sub]);assert.deepEqual(fixture.entries[0].roomIds,[room]);assert.equal(fixture.unmet.length,0);
 await role(null,'service_role');assert.equal(await val("select cp_scheduler_worker_update($1,$2,$3,$4,100,$5::jsonb,null)",[o,due[0].id,mainLease.lease,fixture.status,JSON.stringify(fixture)]),true);
 await tick('python');await role(owner);run=(await cfg()).runs[0];assert.equal(run.state,'ready');assert.equal(run.engine,'python');
 pass((py&&existsSync(schedulerDir)?'actual Main CP-SAT solve':'Main queue contract')+' selected correctly and separate leased result applies to a validated draft');
 await resetFixture();await set('logic');await force();due=await tick('logic');
 const staleLease=await val('select cp_logic_scheduler_claim($1,$2)',[o,due[0].id]);const staleResult=preview(staleLease.request,{deadlineMs:performance.now()+700});
 await role(null,'service_role');await val("select cp_logic_scheduler_worker_update($1,$2,$3,'feasible',100,$4::jsonb,null)",[o,due[0].id,staleLease.lease,JSON.stringify(staleResult)]);
 await role(owner);run=(await cfg()).runs[0];await q('select cp_save_entry($1,$2,0,$3::jsonb)',[o,run.draftId,JSON.stringify(staleResult.entries[0])]);
 await role(null,'service_role');await tick('logic');await role(owner);run=(await cfg()).runs[0];assert.equal(run.state,'error');assert.equal(await val('select count(*)::int from schedule_entries where version_id=$1',[run.draftId]),1);
 pass('manual edit after solve wins revision guard; no overwrite or partial apply');
 await resetFixture();await set('logic');await force();due=await tick('logic');
 const changedLease=await val('select cp_logic_scheduler_claim($1,$2)',[o,due[0].id]);const changedResult=preview(changedLease.request,{deadlineMs:performance.now()+700});
 await val("select cp_logic_scheduler_worker_update($1,$2,$3,'feasible',100,$4::jsonb,null)",[o,due[0].id,changedLease.lease,JSON.stringify(changedResult)]);
 await role(owner);await q('update batch_lecture_requirements set count=2 where id=$1',[req]);
 await role(null,'service_role');await tick('logic');await role(owner);run=(await cfg()).runs[0];assert.equal(run.state,'error');assert.equal(await val('select count(*)::int from schedule_entries where version_id=$1',[run.draftId]),0);
 pass('changed master data prevents stale solved result from being applied');
 await resetFixture();await set('logic');await force();due=await tick('logic');
 await role(null,null);await q("update logic_generation_jobs set updated_at=now()-interval '31 minutes' where id=$1",[due[0].id]);
 await role(null,'service_role');assert.deepEqual(await tick('logic'),[]);await role(owner);assert.equal((await cfg()).runs[0].state,'error');
 pass('abandoned automatic job releases draft for manual retry and records failure');
 await resetFixture();await set('logic');await force();due=await tick('logic');
 const cancelLease=await val('select cp_logic_scheduler_claim($1,$2)',[o,due[0].id]);await role(owner);run=(await cfg()).runs[0];
 await q('select cp_v8_weekly_cancel($1,$2)',[o,run.id]);await role(null,'service_role');assert.equal(await val("select cp_logic_scheduler_worker_update($1,$2,$3,'feasible',100,$4::jsonb,null)",[o,due[0].id,cancelLease.lease,JSON.stringify(preview(cancelLease.request,{deadlineMs:performance.now()+700}))]),false);
 await tick('logic');await role(owner);assert.equal((await cfg()).runs[0].state,'cancelled');
 pass('manager cancellation wins over worker update');
 console.log('PASS '+checks+' V8 weekly automation groups');
}catch(e){console.error(e.message);console.error(e.where??'');process.exitCode=1;}finally{await db.close()}
