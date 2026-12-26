import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const modules=process.env.CHRONOPLAN_PGLITE_ROOT;
const {PGlite}=await import(modules?join(modules,'dist/index.js'):'@electric-sql/pglite');
const {btree_gist}=await import(modules?join(modules,'dist/contrib/btree_gist.js'):'@electric-sql/pglite/contrib/btree_gist');
const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
const db=new PGlite({extensions:{btree_gist}});
const uid=randomUUID, id={owner:uid(),outsider:uid(),teacher:uid(),operator:uid()};
let passed=0;
const ok=(name)=>{console.log('PASS',name);passed++};
const q=async(sql,p=[])=>db.query(sql,p);
const val=async(sql,p=[])=>Object.values((await q(sql,p)).rows[0]??{})[0];
const role=async(user=null)=>{
 await db.exec('reset role');
 if(user)await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
 else await db.exec("select set_config('request.jwt.claim.sub','',false)");
 await db.exec(user?'set role authenticated':'set role anon');
};
async function fail(name,sql,p,rx){await assert.rejects(q(sql,p),rx);ok(name)}
try{
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;");
 for(const n of Object.keys(id))await q('insert into auth.users(id) values($1)',[id[n]]);
 const hosted=process.env.CP_SIMULATE_HOSTED_ACL==='1';
 let previousExclusion;
 if(hosted){
  await db.exec("create schema extensions;alter default privileges in schema public grant all on tables to public,anon,authenticated;alter default privileges in schema public grant execute on functions to anon,authenticated;create table public.unrelated_fixture(id int);create function public.rls_auto_enable() returns boolean language sql as 'select true'");
  // Simulate the hosted project's residual default table/function ACLs,
  // including PUBLIC grants. Do not touch unrelated objects in 015.
 }
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
  if(hosted&&f.startsWith('015_')){
   previousExclusion=await val("select oid::text from pg_constraint where conrelid='public.resource_reservations'::regclass and contype='x'");
   assert.ok(previousExclusion);
   assert.equal(await val("select has_table_privilege('anon','public.teachers','SELECT')"),true);
   assert.equal(await val("select has_table_privilege('authenticated','public.teachers','TRUNCATE')"),true);
   assert.equal(await val("select has_function_privilege('anon','public.cp_member(uuid)','EXECUTE')"),true);
   assert.equal(await val("select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='btree_gist'"),'public');
   ok('simulated hosted default ACLs reproduce anonymous, truncate and function exposure before 015');
  }
  await db.exec(readFileSync(join(dir,f),'utf8'));ok('migration '+f);
 if(hosted&&f.startsWith('015_')){
  const version=Number(await val("select current_setting('server_version_num')"));
  const dangerous=['TRUNCATE','REFERENCES','TRIGGER',...(version>=170000?['MAINTAIN']:[])];
  const tablePrivileges=['SELECT','INSERT','UPDATE','DELETE',...dangerous];
  const rows=(await q("select c.relname,c.oid::text oid,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname<>'unrelated_fixture' order by c.relname")).rows;
  assert.equal(rows.length,35);
  const privateTables=new Set(['published_entry_snapshots','published_batch_snapshots','public_schedule_links']);
  const editableTables=new Set(['branches','subjects','courses','teachers','batches','classrooms','teacher_subjects','teacher_batches','teacher_branches','teacher_aliases','batch_subjects','teacher_availability','time_slots','session_types','branch_travel_times','batch_lecture_requirements','requirement_batches','academic_events']);
  for(const row of rows){
   assert.equal(row.relrowsecurity,true);
   for(const priv of tablePrivileges)assert.equal(await val("select has_table_privilege('anon',$1::oid,$2)",[row.oid,priv]),false,row.relname+' anon '+priv);
   for(const priv of tablePrivileges){
    const wanted=priv==='SELECT'?!privateTables.has(row.relname):['INSERT','UPDATE','DELETE'].includes(priv)&&(editableTables.has(row.relname)||(row.relname==='organization_settings'&&priv!=='DELETE'));
    assert.equal(await val("select has_table_privilege('authenticated',$1::oid,$2)",[row.oid,priv]),wanted,row.relname+' auth '+priv);
   }
  }
  ok('all 35 RLS tables have exact authenticated CRUD and no anonymous, truncate, references, trigger or maintain privileges');
  const exposed=new Set(['cp_member','cp_manager','cp_editor','cp_owner','cp_create_organization','cp_create_draft','cp_save_entry','cp_delete_entry','cp_review','cp_apply_generated','cp_validate_version','cp_set_entry_lock','cp_approve','cp_reopen','cp_publish','cp_clone_draft','cp_member_role','cp_set_public_batch','cp_list_public_batches','cp_import_requirements','cp_notification_read','cp_set_member','cp_remove_member','cp_teacher_link','cp_teacher_portal','cp_request_leave','cp_decide_leave','cp_confirm_session','cp_public_schedule']);
  const functions=(await q("select p.proname,p.oid::text oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'cp_%' order by p.proname")).rows;
  assert.equal(functions.length,46);
  for(const fn of functions){
   assert.equal(await val("select has_function_privilege('anon',$1::oid,'EXECUTE')",[fn.oid]),fn.proname==='cp_public_schedule',fn.proname+' anon');
   assert.equal(await val("select has_function_privilege('authenticated',$1::oid,'EXECUTE')",[fn.oid]),exposed.has(fn.proname),fn.proname+' auth');
  }
  ok('46 app function ACLs follow explicit allowed API/role helper versus private/trigger split');
  assert.equal(await val("select has_table_privilege('anon','public.unrelated_fixture','SELECT')"),true);
  assert.equal(await val("select has_function_privilege('anon','public.rls_auto_enable()','EXECUTE')"),true);
  ok('unrelated public table and platform-named function untouched');
  assert.equal(await val("select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='btree_gist'"),'extensions');
  assert.equal(await val("select oid::text from pg_constraint where conrelid='public.resource_reservations'::regclass and contype='x'"),previousExclusion);
  ok('btree_gist relocated to existing extensions schema and exclusion constraint OID unchanged');
 }
 }
 await role(id.owner);
 id.org=await val('select cp_create_organization($1,$2)',['Fictional Academy','fictional-academy']);
 for(const k of ['br1','br2','s','t','b1','b2','r1','r2','typ','hidden','t2','b3'])id[k]=uid();
 await q("insert into branches(id,organization_id,name,code) values($1,$3,'Test Main','M'),($2,$3,'Test Annex','A')",[id.br1,id.br2,id.org]);
 await q("insert into subjects(id,organization_id,name,code) values($1,$2,'Physics','P')",[id.s,id.org]);
 await q("insert into teachers(id,organization_id,name,code,email,mobile,weekly_offs,max_consecutive,min_break_minutes) values($1,$3,'Teacher Fixture','T','fixture@private.test','0000000000','{7}',2,0),($2,$3,'Other Fixture','T2',null,null,'{}',4,0)",[id.t,id.t2,id.org]);
 await q("insert into batches(id,organization_id,name,code,branch_id,strength) values($1,$4,'Batch A','A',$5,20),($2,$4,'Batch B','B',$5,30),($3,$4,'Annex Batch','C',$6,10)",[id.b1,id.b2,id.b3,id.org,id.br1,id.br2]);
 await q("insert into classrooms(id,organization_id,name,code,branch_id,capacity) values($1,$3,'Room Main','R',$4,60),($2,$3,'Room Annex','R',$5,30)",[id.r1,id.r2,id.org,id.br1,id.br2]);
 await q("insert into teacher_subjects values($1,$2,$3),($1,$4,$3)",[id.org,id.t,id.s,id.t2]);
 await q("insert into teacher_batches values($1,$2,$3),($1,$2,$4),($1,$2,$5),($1,$6,$3)",[id.org,id.t,id.b1,id.b2,id.b3,id.t2]);
 await q("insert into teacher_branches values($1,$2,$3),($1,$2,$4),($1,$5,$3)",[id.org,id.t,id.br1,id.br2,id.t2]);
 await q("insert into batch_subjects values($1,$2,$3),($1,$4,$3),($1,$5,$3)",[id.org,id.b1,id.s,id.b2,id.b3]);
 await q("insert into session_types(id,organization_id,name,code,room_required) values($1,$2,'Lecture','L',true)",[id.typ,id.org]);
 await q("insert into session_types(id,organization_id,name,code,room_required,student_visible) values($1,$2,'Internal Session','I',true,false)",[id.hidden,id.org]);
 await q("insert into branch_travel_times values($1,$2,$3,30),($1,$3,$2,30)",[id.org,id.br1,id.br2]);
 await q("select cp_set_member($1,$2,'teacher'),cp_set_member($1,$3,'operator')",[id.org,id.teacher,id.operator]);
 await q("select cp_teacher_link($1,$2,$3)",[id.org,id.teacher,id.t]);
 ok('independent owner organization and normalized resources');
 await fail('required organization settings cannot be removed','delete from organization_settings where organization_id=$1',[id.org],/permission denied/i);
 await fail('invalid timezone rejected',"update organization_settings set timezone='Invalid/Zone' where organization_id=$1",[id.org],/Invalid organization timezone/);
 await fail('invalid weekly off rejected',"update teachers set weekly_offs='{8}' where id=$1",[id.t],/cp_weekly_off_iso/);
 // Positive availability check over local day; negative approved leave dominates.
 await q("insert into teacher_availability(organization_id,teacher_id,starts_at,ends_at,state) values($1,$2,'2027-01-04T09:00:00+05:30','2027-01-04T17:00:00+05:30','available')",[id.org,id.t]);
 id.draft=await val("select cp_create_draft($1,'2027-01-04')",[id.org]);
 const make=(start,end,extra={})=>({id:uid(),branchId:id.br1,subjectId:id.s,typeId:id.typ,title:'private session note',batchIds:[id.b1,id.b2],teacherIds:[id.t],roomIds:[id.r1],start:'2027-01-04T'+start+':00+05:30',end:'2027-01-04T'+end+':00+05:30',status:'scheduled',locked:false,...extra});
 const save=(v,expected,e)=>val('select cp_save_entry($1,$2,$3,$4::jsonb)',[id.org,v,expected,JSON.stringify(e)]);
 const saveParams=(v,expected,e)=>[id.org,v,expected,JSON.stringify(e)];
 const a=make('09:00','10:00');id.entry=a.id;
 assert.equal(await save(id.draft,0,a),1);ok('combined batch one session saves');
 assert.equal(await val("select count(*)::int from resource_reservations where version_id=$1",[id.draft]),4);ok('one teacher + two batches + one room reservation');
 await fail('stale version revision rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,0,make('12:00','13:00')),/Draft changed/);
 await fail('overlap rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,1,make('09:30','10:30')),/OVERLAP/);
 await fail('positive availability enforced','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,1,make('08:00','09:00')),/TEACHER_HOURS/);
 await fail('missing room rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,1,make('11:00','12:00',{roomIds:[]})),/ROOM_REQUIRED/);
 await fail('missing teacherIds array rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,1,{...make('11:00','12:00'),teacherIds:undefined}),/teacherIds must be an array/);
 await fail('duplicate generated entry IDs rejected','select cp_apply_generated($1,$2,$3,$4::jsonb)',[id.org,id.draft,1,JSON.stringify([a,a])],/Duplicate session IDs/);
 await fail('duplicate batch IDs rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,1,make('11:00','12:00',{batchIds:[id.b1,id.b1]})),/duplicate/);
 await fail('travel gap rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,1,make('10:00','11:00',{branchId:id.br2,batchIds:[id.b3],roomIds:[id.r2]})),/TRAVEL_BREAK/);
 const b=make('10:00','11:00');assert.equal(await save(id.draft,1,b),2);
 await fail('consecutive limit rejected','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,2,make('11:00','12:00')),/CONSECUTIVE_WORKLOAD/);
 const hidden=make('11:15','12:00',{typeId:id.hidden});assert.equal(await save(id.draft,2,hidden),3);
 assert.equal(await val("select cp_set_entry_lock($1,$2,3,$3,true)",[id.org,id.draft,id.entry]),4);
 await fail('locked session edit blocked','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,4,{...a,title:'Edit'}),/locked/i);
 await role(id.operator);
 await fail('operator cannot unlock',"select cp_set_entry_lock($1,$2,4,$3,false)",[id.org,id.draft,id.entry],/Only managers/);
 await role(id.owner);
 assert.equal(await val("select cp_set_entry_lock($1,$2,4,$3,false)",[id.org,id.draft,id.entry]),5);ok('manager lock and unlock audited');
 id.alt=await val("select cp_create_draft($1,'2027-01-04')",[id.org]);assert.equal(await save(id.alt,0,{...a,id:uid()}),1);ok('independent draft reservation scope');
 await fail('same entry ID cannot overwrite another version','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.alt,1,a),/another version/i);
 await q("update classrooms set capacity=40 where organization_id=$1 and id=$2",[id.org,id.r1]);
 let errors=await val('select cp_validate_version($1,$2)',[id.org,id.draft]);
 assert.ok(errors.some(e=>e.code==='ROOM_CAPACITY'));ok('current master changes appear in validation');
 await fail('review blocked on changed room capacity','select cp_review($1,$2,5)',[id.org,id.draft],/ROOM_CAPACITY/);
 await q("update classrooms set capacity=60 where organization_id=$1 and id=$2",[id.org,id.r1]);
 const linked=await val('select cp_set_public_batch($1,$2,true)',[id.org,id.b1]);assert.equal(linked.length,64);
 assert.equal((await val('select cp_list_public_batches($1)',[id.org]))[0].token,linked);ok('explicit public token creation');
 await role(null);
 assert.equal(await val("select cp_public_schedule('fictional-academy',$1,'2027-01-04')",[linked]),null);ok('unpublished schedule not disclosed');
 await role(id.owner);
 await q('select cp_review($1,$2,5)',[id.org,id.draft]);
 assert.equal(await val('select cp_approve($1,$2,6)',[id.org,id.draft]),7);
 // Master change after approval must block publication.
 const leave=await val("insert into teacher_availability(organization_id,teacher_id,starts_at,ends_at,state) values($1,$2,'2027-01-04T09:30:00+05:30','2027-01-04T10:00:00+05:30','approved_leave') returning id",[id.org,id.t]);
 await fail('publication revalidates changed teacher leave','select cp_publish($1,$2,7)',[id.org,id.draft],/TEACHER_UNAVAILABLE/);
 await q('delete from teacher_availability where organization_id=$1 and id=$2',[id.org,leave]);
 assert.equal(await val('select cp_publish($1,$2,7)',[id.org,id.draft]),8);ok('review, approval and transactional publication');
 await fail('published edits blocked','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,8,a),/not editable/);
 await q("update teachers set name='Changed after publish' where organization_id=$1 and id=$2",[id.org,id.t]);
 await role(null);
 let pub=await val("select cp_public_schedule('fictional-academy',$1,'2027-01-04')",[linked]);
 assert.equal(pub.entries.length,2);assert.equal(pub.entries[0].teacherNames[0],'Teacher Fixture');assert.equal(pub.entries[0].title,'Lecture');assert.deepEqual(pub.entries[0].roomNames,[]);assert.deepEqual(pub.entries[0].batchNames,['Batch A']);
 assert.ok(!JSON.stringify(pub).includes('private session note')&&!JSON.stringify(pub).includes('0000000000')&&!JSON.stringify(pub).includes('fixture@private.test'));ok('public immutable, safe allowlisted snapshot incl hidden-session exclusion');
 await fail('anon cannot read raw snapshot table','select * from published_entry_snapshots',[],/permission denied/i);
 await fail('anon cannot invoke private calendar validation helper','select cp_check_event_entry($1,$2)',[id.org,id.entry],/permission denied/i);
 await role(id.teacher);
 const own=await val("select cp_teacher_portal($1,'2027-01-04')",[id.org]);assert.equal(own.entries.length,3);ok('teacher account scoped published timetable');
 assert.equal(await val('select count(*)::int from teachers'),0);ok('teacher cannot read private master records');
 await role(id.outsider);
 id.other=await val('select cp_create_organization($1,$2)',['Other Fictional','other-fictional']);
 assert.equal(await val('select count(*)::int from teachers where organization_id=$1',[id.org]),0);ok('cross-tenant master read blocked');
 await fail('cross-tenant schedule write blocked','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.draft,8,a),/Forbidden/);
 await fail('cross-tenant public link mutation blocked','select cp_set_public_batch($1,$2,false)',[id.org,id.b1],/Forbidden/);
 await fail('wrong-org teacher portal blocked',"select cp_teacher_portal($1,'2027-01-04')",[id.org],/not linked/);
 await role(id.owner);
 const clone=await val("select cp_clone_draft($1,$2,'2027-01-11',8)",[id.org,id.draft]);
 assert.equal(await val("select count(*)::int from schedule_entries where organization_id=$1 and version_id=$2",[id.org,clone]),3);ok('clone week with fresh IDs and revalidation');
 // Bulk requirement import is atomic, validates explicit relationships.
 const req={branch_id:id.br1,subject_id:id.s,batch_ids:[id.b1,id.b2],count:3,duration_minutes:60,priority:1};
 assert.equal(await val('select cp_import_requirements($1,$2::jsonb)',[id.org,JSON.stringify([req])]),1);
 await fail('duplicate requirement blocked','select cp_import_requirements($1,$2::jsonb)',[id.org,JSON.stringify([{...req,batch_ids:[id.b2,id.b1]}])],/already exists/);
 await fail('invalid second import row rolls back first','select cp_import_requirements($1,$2::jsonb)',[id.org,JSON.stringify([{...req,batch_ids:[id.b1]},{...req,batch_ids:[id.b3]}])],/Every batch/);
 assert.equal(await val('select count(*)::int from batch_lecture_requirements where organization_id=$1',[id.org]),1);ok('atomic bulk requirements');
 const rid=await val('select id from batch_lecture_requirements where organization_id=$1',[id.org]);
 await fail('linked requirement cannot misrepresent batch or duration','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.alt,1,make('12:00','12:30',{requirementId:rid})),/REQUIREMENT_MISMATCH/);
 // Calendar constraints are detected after a manager changes master data,
 // including at review, not just at publication.
 const event=await val("insert into academic_events(organization_id,title,category,starts_at,ends_at,branch_id,teacher_id) values($1,'Fictional closure','holiday','2027-01-04T09:00:00+05:30','2027-01-04T10:00:00+05:30',$2,$3) returning id",[id.org,id.br1,id.t]);
 const calendarErrors=await val('select cp_validate_version($1,$2)',[id.org,id.alt]);assert.ok(calendarErrors.some(e=>e.code==='ACADEMIC_EVENT'));ok('calendar conflicts appear in authoritative diagnostics');
 await fail('review refuses a calendar-blocked draft','select cp_review($1,$2,1)',[id.org,id.alt],/ACADEMIC_EVENT/);
 await q('delete from academic_events where organization_id=$1 and id=$2',[id.org,event]);
 // A blocking event preceding a new save must also reject it.
 const event2=await val("insert into academic_events(organization_id,title,starts_at,ends_at,batch_id) values($1,'Fictional event','2027-01-04T12:00:00+05:30','2027-01-04T13:00:00+05:30',$2) returning id",[id.org,id.b1]);
 await fail('entry save refuses selected batch event','select cp_save_entry($1,$2,$3,$4::jsonb)',saveParams(id.alt,1,make('12:00','13:00')),/ACADEMIC_EVENT|calendar event/);
 await q('delete from academic_events where organization_id=$1 and id=$2',[id.org,event2]);

 // Publish replacement week version, old publication preserved.
 await q('select cp_review($1,$2,1)',[id.org,id.alt]);
 assert.equal(await val('select cp_approve($1,$2,2)',[id.org,id.alt]),3);
 assert.equal(await val('select cp_publish($1,$2,3)',[id.org,id.alt]),4);
 assert.equal(await val('select state from schedule_versions where id=$1',[id.draft]),'archived');
 assert.equal(await val("select count(*)::int from schedule_versions where organization_id=$1 and week_start='2027-01-04' and state='published'",[id.org]),1);ok('new full-week publication supersedes archived snapshot');
 const newer=await val("select cp_public_schedule('fictional-academy',$1,'2027-01-04')",[linked]);assert.equal(newer.version,id.alt);assert.equal(newer.entries.length,1);ok('latest published batch snapshot served');
 // Teacher leave approval does not modify/cancel existing published classes.
 await role(id.teacher);
 const supported=await val("select cp_teacher_portal($1,'2027-01-04')",[id.org]);const ownEntry=supported.entries[0].id;
 const request=await val("select cp_request_leave($1,'2027-01-04T09:00:00+05:30','2027-01-04T10:00:00+05:30','Fictional leave')",[id.org]);
 await role(id.owner);
 assert.equal(await val('select cp_decide_leave($1,$2,true)',[id.org,request]),1);ok('approved leave reports affected published session without cancelling it');
 assert.equal(await val('select status from schedule_entries where id=$1',[ownEntry]),'scheduled');
 await role(id.teacher);
 let mine=await val("select cp_teacher_portal($1,'2027-01-04')",[id.org]);assert.ok(mine.leaves.some(x=>x.id===request&&x.state==='approved'));assert.equal(mine.entries[0].status,'scheduled');ok('teacher sees approved leave and unchanged published schedule');
 const notif=await val("select id from notifications where organization_id=$1 and event_key=$2",[id.org,'leave-decision:'+request]);assert.ok(notif);
 await q('select cp_notification_read($1,$2)',[id.org,notif]);assert.ok(await val('select read_at from notifications where id=$1',[notif]));ok('teacher receives and marks own notification read');
 await fail('not assigned class cannot be confirmed',"select cp_confirm_session($1,$2,'confirmed_completed','')",[id.org,uid()],/not assigned/i);
 await role(id.outsider);
 assert.equal(await val('select count(*)::int from notifications where organization_id=$1',[id.org]),0);ok('cross-tenant notification read blocked');
 await role(id.owner);

 await q('select cp_set_public_batch($1,$2,false)',[id.org,id.b1]);
 await role(null);
 assert.equal(await val("select cp_public_schedule('fictional-academy',$1,'2027-01-04')",[linked]),null);ok('revoked link does not disclose timetable');
 await role(id.owner);
 const newToken=await val('select cp_set_public_batch($1,$2,true)',[id.org,id.b1]);assert.notEqual(newToken,linked);ok('re-enabled link rotates token');
 // Confirm direct immutable row protection in privileged fixture context.
 await db.exec('reset role');
 await fail('privileged direct archived row update rejected',"update schedule_entries set title='bad' where id=$1",[id.entry],/immutable/);
 console.log('TOTAL',passed,'checks passed');
}finally{await db.close()}
