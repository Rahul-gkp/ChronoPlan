/** Explicit academic manager workflow: exact subject links only, no automatic
 * assignment, same authoritative session validation, RLS and tenant isolation. */
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=process.env.CHRONOPLAN_PGLITE_ROOT;
const {PGlite}=await import(root?join(root,'dist/index.js'):'@electric-sql/pglite');
const {btree_gist}=await import(root?join(root,'dist/contrib/btree_gist.js'):'@electric-sql/pglite/contrib/btree_gist');
const db=new PGlite({extensions:{btree_gist}}),dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
const q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=>Object.values((await q(s,p)).rows[0]??{})[0];
const owner=uid(),manager=uid(),operator=uid(),other=uid(),br=uid(),annex=uid(),b1=uid(),b2=uid(),b3=uid(),subject=uid(),oldSubject=uid(),teacher=uid(),type=uid(),week='2027-01-04';
const role=async(id,kind=id?'authenticated':'anon')=>{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);if(kind)await db.exec('set role '+kind)};
try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,aud text,role text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;create schema extensions;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;alter default privileges in schema public grant execute on functions to public,anon,authenticated,service_role;");
 for(const id of [owner,manager,operator,other])await q('insert into auth.users(id) values($1)',[id]);
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')&&f<'037_').sort())await db.exec(readFileSync(join(dir,f),'utf8'));
 await db.exec(readFileSync(join(dir,'039_v8_session_eligibility.sql'),'utf8'));
 await role(owner);
 const o=await val('select cp_create_organization($1,$2)',['Fictional institute','v8-eligibility']);
 await role(null,null);await q("insert into organization_members(organization_id,user_id,role) values($1,$2,'academic_manager'),($1,$3,'operator')",[o,manager,operator]);
 await role(owner);
 await q("insert into branches(id,organization_id,name,code) values($1,$3,'Head Office','HO'),($2,$3,'Annex','A')",[br,annex,o]);
 await q("insert into subjects(id,organization_id,name,code,active) values($1,$3,'Physics','P',true),($2,$3,'Old subject','OLD',false)",[subject,oldSubject,o]);
 await q("insert into batches(id,organization_id,name,code,branch_id,strength) values($1,$4,'Combined A','CA',$5,20),($2,$4,'Combined B','CB',$5,20),($3,$4,'Annex B','AB',$6,20)",[b1,b2,b3,o,br,annex]);
 await q("insert into teachers(id,organization_id,name,code) values($1,$2,'Fictional teacher','T')",[teacher,o]);
 await q("insert into teacher_subjects values($1,$2,$3)",[o,teacher,subject]);
 await q("insert into teacher_branches values($1,$2,$3)",[o,teacher,br]);await q("insert into teacher_batches values($1,$2,$3)",[o,teacher,b1]);
 await q("insert into session_types(id,organization_id,name,code,room_required) values($1,$2,'Lecture','LEC',false)",[type,o]);
 const v=await val('select cp_create_draft($1,$2)',[o,week]);
 const e={id:uid(),branchId:br,subjectId:subject,typeId:type,title:'Fictional combined lecture',batchIds:[b1,b2],teacherIds:[teacher],roomIds:[],status:'scheduled',locked:false,start:week+'T09:00:00+05:30',end:week+'T10:20:00+05:30'};
 const save=()=>val('select cp_save_entry($1,$2,0,$3)',[o,v,JSON.stringify(e)]);
 const link=(ids=[b1,b2],s=subject,branch=br)=>val('select cp_v8_assign_batch_subject($1,$2,$3,$4)',[o,branch,s,ids]);
 await assert.rejects(save(),/BATCH_SUBJECT|subject not assigned/i);assert.equal(await val('select count(*)::int from batch_subjects where organization_id=$1',[o]),0);
 for(const id of [operator,other]){await role(id);await assert.rejects(link(),/Forbidden/)}
 await role(null);await assert.rejects(link(),/permission denied/);
 await role(manager);
 for(const ids of [[],[b1,b1],[b1,b3],[b1,uid()]])await assert.rejects(link(ids),/distinct active batch|all selected batches/i);
 await assert.rejects(link([b1,b2],oldSubject),/active subject/i);
 assert.equal(await val('select count(*)::int from batch_subjects where organization_id=$1',[o]),0);
 assert.deepEqual(await link([b1]),{added:1,requested:1});
 await assert.rejects(save(),/BATCH_SUBJECT|subject not assigned/i);
 assert.deepEqual(await link([b1,b2]),{added:1,requested:2});
 assert.deepEqual(await link([b1,b2]),{added:0,requested:2});
 assert.equal(await val("select count(*)::int from audit_logs where organization_id=$1 and action='batch_subjects_confirmed'",[o]),2);
 assert.deepEqual((await q('select batch_id from batch_subjects where organization_id=$1 order by batch_id',[o])).rows.map(x=>x.batch_id),[b1,b2].sort());
 await assert.rejects(save(),/TEACHER_BATCH|teacher batch eligibility/i);
 pass: {
  assert.equal(await val('select count(*)::int from teacher_batches where organization_id=$1',[o]),1);
  await q('insert into teacher_batches values($1,$2,$3)',[o,teacher,b2]);
  await role(operator);assert.equal(await save(),1);
  assert.equal(await val('select count(*)::int from schedule_entries where version_id=$1',[v]),1);
  console.log('PASS combined batch subject repair must be manager-confirmed, no implicit teacher changes; valid operator session save only after all links confirmed');
 }
 await role(null,null);
 assert.equal(await val("select has_function_privilege('anon','public.cp_v8_assign_batch_subject(uuid,uuid,uuid,uuid[])','execute')"),false);
 assert.equal(await val("select has_function_privilege('service_role','public.cp_v8_assign_batch_subject(uuid,uuid,uuid,uuid[])','execute')"),false);
 console.log('PASS exact role ACL, atomic invalid-scope rollback, idempotent explicit links and audit');
}finally{await db.close()}
