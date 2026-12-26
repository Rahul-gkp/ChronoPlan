// Fictional database only: archived master records must not permit new draft
// assignments via either unrestricted SQL or authenticated scheduling RPC.
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const modules=process.env.CHRONOPLAN_PGLITE_ROOT;
const {PGlite}=await import(modules?join(modules,'dist/index.js'):'@electric-sql/pglite');
const {btree_gist}=await import(modules?join(modules,'dist/contrib/btree_gist.js'):'@electric-sql/pglite/contrib/btree_gist');
const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
const db=new PGlite({extensions:{btree_gist}});
const q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=>Object.values((await q(s,p)).rows[0]??{})[0];
const owner=uid(),other=uid();
const role=async(id)=>{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await db.exec(id?'set role authenticated':'set role anon')};
try{
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;create schema extensions;alter default privileges in schema public grant all on tables to public,anon,authenticated;alter default privileges in schema public grant execute on functions to public,anon,authenticated");
 for(const id of [owner,other])await q('insert into auth.users values($1)',[id]);
 for(const f of readdirSync(dir).filter(n=>/^0(0[1-6]|1[0-5]|20)_/.test(n)).sort())await db.exec(readFileSync(join(dir,f),'utf8'));
 await role(owner);
 const o=await val('select cp_create_organization($1,$2)',['Archive fixture','archive-fixture']);
 const br=uid(),t=uid(),b=uid(),r=uid(),s=uid(),typ=uid(),date='2027-01-04';
 await q("insert into branches(id,organization_id,name,code) values($1,$2,'Campus','C')",[br,o]);
 await q("insert into subjects(id,organization_id,name,code) values($1,$2,'Subject','S')",[s,o]);
 await q("insert into teachers(id,organization_id,name,code) values($1,$2,'Teacher','T')",[t,o]);
 await q("insert into batches(id,organization_id,name,code,branch_id,strength) values($1,$2,'Batch','B',$3,10)",[b,o,br]);
 await q("insert into classrooms(id,organization_id,name,code,branch_id,capacity) values($1,$2,'Room','R',$3,40)",[r,o,br]);
 await q('insert into teacher_subjects values($1,$2,$3)',[o,t,s]);await q('insert into teacher_branches values($1,$2,$3)',[o,t,br]);await q('insert into teacher_batches values($1,$2,$3)',[o,t,b]);await q('insert into batch_subjects values($1,$2,$3)',[o,b,s]);
 await q("insert into session_types(id,organization_id,name,code,room_required) values($1,$2,'Lecture','regular',true)",[typ,o]);
 const original=await val('select cp_create_draft($1,$2)',[o,date]);
 const entry={id:uid(),branchId:br,subjectId:s,typeId:typ,title:'Lecture',batchIds:[b],teacherIds:[t],roomIds:[r],start:date+'T09:00:00+05:30',end:date+'T10:00:00+05:30',locked:false,status:'scheduled'};
 const save=(v,e)=>val('select cp_save_entry($1,$2,0,$3::jsonb)',[o,v,JSON.stringify(e)]);
 assert.equal(await save(original,entry),1);
 const token=await val('select cp_set_public_batch($1,$2,true)',[o,b]);
 await q('select cp_review($1,$2,1)',[o,original]);await q('select cp_approve($1,$2,2)',[o,original]);await q('select cp_publish($1,$2,3)',[o,original]);
 await role(null);
 const published=await val('select cp_public_schedule($1,$2,$3)',['archive-fixture',token,date]);assert.equal(published.entries.length,1);
 await role(owner);
 for(const [table,id,conflict] of [['teachers',t,/TEACHER_ELIGIBILITY|Teacher inactive/i],['batches',b,/BATCH_ELIGIBILITY|Invalid batch/i],['subjects',s,/INVALID_SUBJECT/i]]){
  const archived=await q(`update ${table} set active=false where organization_id=$1 and id=$2 and active=true returning id`,[o,id]);assert.equal(archived.rows.length,1);
  await role(other);assert.equal((await q(`update ${table} set active=true where organization_id=$1 and id=$2 returning id`,[o,id])).rows.length,0);await role(owner);
  assert.equal(await val(`select active from ${table} where organization_id=$1 and id=$2`,[o,id]),false);
  // Existing snapshot must remain intact and no new assignment may be committed.
  const draft=await val('select cp_create_draft($1,$2)',[o,'2027-01-11']);
  const proposed={...entry,id:uid(),start:'2027-01-11T09:00:00+05:30',end:'2027-01-11T10:00:00+05:30'};
  await assert.rejects(save(draft,proposed),conflict);
  assert.equal(await val('select count(*)::int from schedule_entries where organization_id=$1 and version_id=$2',[o,draft]),0);
  await role(null);assert.deepEqual(await val('select cp_public_schedule($1,$2,$3)',['archive-fixture',token,date]),table==='batches'?null:published);await role(owner);
  await assert.rejects(q(`delete from ${table} where organization_id=$1 and id=$2`,[o,id]),/foreign key/);
  const restored=await q(`update ${table} set active=true where organization_id=$1 and id=$2 and active=false returning id`,[o,id]);assert.equal(restored.rows.length,1);
  assert.equal(await save(draft,proposed),1);
  await role(null);assert.deepEqual(await val('select cp_public_schedule($1,$2,$3)',['archive-fixture',token,date]),published);await role(owner);
  console.log('PASS',table,'archive blocks RPC, retained snapshot and links, cross-tenant write rejected, restore allows scheduling');
 }
 assert.equal(await val('select count(*)::int from teacher_subjects where organization_id=$1',[o]),1);
 assert.equal(await val('select count(*)::int from teacher_batches where organization_id=$1',[o]),1);
 assert.equal(await val('select count(*)::int from batch_subjects where organization_id=$1',[o]),1);
}finally{await db.close()}
