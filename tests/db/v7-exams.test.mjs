/** V7 exam planner writes the original schedule entry contract, using the same
 * preview and commit RPCs as Studio. No additional database writes or grants.
 * Everything in this fixture is fictional and local PGlite only. */
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
const db=new PGlite({extensions:{btree_gist}}),dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
const q=(s,p=[])=>db.query(s,p);
const val=async(s,p=[])=>Object.values((await q(s,p)).rows[0]??{})[0];
const root=id(), outsider=id(), operator=id(), week='2027-01-04';
let checks=0;const pass=s=>{checks++;console.log('PASS '+s)};
async function role(u){
 await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[u??'']);await db.exec(u?'set role authenticated':'set role anon');
}
const rpc=async(n,args)=>{
 const pairs=Object.entries(args);
 const sql=pairs.map(([k],i)=>k+' => $'+(i+1)+(k==='upserts'?'::jsonb':k==='delete_ids'?'::uuid[]':'')).join(',');
 return val('select '+n+'('+sql+')',pairs.map(([k,v])=>k==='upserts'?JSON.stringify(v):v));
};
try{
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;create schema extensions;alter default privileges in schema public grant all on tables to public,anon,authenticated;alter default privileges in schema public grant execute on functions to public,anon,authenticated");
 for(const u of [root,outsider,operator])await q("insert into auth.users values($1,$2)",[u,u+'@invalid.example']);
 // No new schema required: exercise the exact base V6 migration set.
 for(const f of readdirSync(dir).filter(n=>/^0(0[1-6]|1[0-5]|2[0-5])_/.test(n)).sort())await db.exec(readFileSync(join(dir,f),'utf8'));
 await role(root);
 const o=await rpc('cp_create_organization',{n:'Exam fixture',s:'v7-exam-fixture'});
 const br=id(),sub=id(),typ=id(),regular=id(),t1=id(),t2=id(),b1=id(),b2=id(),r1=id(),r2=id();
 await q("insert into branches(id,organization_id,name,code,open,close) values ($1,$2,'Branch','BR','08:00','18:00')",[br,o]);
 await q("insert into subjects(id,organization_id,name,code) values ($1,$2,'Physics','PHY')",[sub,o]);
 for(const [x,i] of [[t1,1],[t2,2]]){
  await q("insert into teachers(id,organization_id,name,code,max_consecutive,min_break_minutes) values ($1,$2,$3,$3,5,0)",[x,o,'Teacher'+i]);
  await q("insert into teacher_subjects values($1,$2,$3)",[o,x,sub]);
  await q("insert into teacher_branches values($1,$2,$3)",[o,x,br]);
 }
 for(const [x,i] of [[b1,1],[b2,2]]){
  await q("insert into batches(id,organization_id,name,code,branch_id,strength) values($1,$2,$3,$3,$4,30)",[x,o,'Batch'+i,br]);
  await q("insert into batch_subjects values($1,$2,$3)",[o,x,sub]);
  for(const t of [t1,t2])await q("insert into teacher_batches values($1,$2,$3)",[o,t,x]);
 }
 for(const [x,i] of [[r1,1],[r2,2]])await q("insert into classrooms(id,organization_id,name,code,branch_id,capacity) values($1,$2,$3,$3,$4,35)",[x,o,'Room'+i,br]);
 await q("insert into session_types(id,organization_id,name,code,teacher_required,batch_required,room_required,blocks_resources) values($1,$3,'MRTS','MRTS',true,true,true,true),($2,$3,'Lecture','regular',true,true,true,true)",[typ,regular,o]);
 await rpc('cp_set_member',{o,u:operator,r:'operator'});
 const v=await rpc('cp_create_draft',{o,w:week});
 const mk=(start,end,x={})=>({id:id(),branchId:br,subjectId:sub,typeId:typ,title:'MRTS 04',batchIds:[b1,b2],teacherIds:[t1,t2],roomIds:[r1,r2],start:week+'T'+start+':00+05:30',end:week+'T'+end+':00+05:30',locked:false,status:'scheduled',...x});
 const preview=(expected,entries)=>rpc('cp_preview_draft_edit',{o,v,expected,upserts:entries,delete_ids:[]});
 const apply=(expected,entries)=>rpc('cp_edit_draft',{o,v,expected,upserts:entries,delete_ids:[]});
 const count=()=>val('select count(*)::int from resource_reservations where organization_id=$1 and version_id=$2',[o,v]);
 const exam=mk('09:00','10:20');
 assert.equal((await preview(0,[exam])).valid,true);
 assert.equal(await count(),0);assert.equal(await val('select revision from schedule_versions where id=$1',[v]),0);
 pass('preview confirms combined capacity and rolls back all resources');
 await role(operator);assert.equal(await apply(0,[exam]),1);assert.equal(await count(),6);
 pass('operator commits a single exam with two room, two batch, and two teacher reservations');
 const lecture=mk('09:30','10:00',{typeId:regular,batchIds:[b1],teacherIds:[t1],roomIds:[r1],title:'Overlapping class'});
 const conflict=await preview(1,[lecture]);assert.equal(conflict.valid,false);assert.ok(conflict.conflicts.some(c=>/OVERLAP/.test(c.code)));
 pass('exam blocks ordinary class for all reserved resources');
 const tooSmall=await preview(1,[{...exam,roomIds:[r1]}]);assert.equal(tooSmall.valid,false);
 assert.ok(tooSmall.conflicts.some(c=>/CAPACITY/.test(c.code)));
 assert.equal(await count(),6);
 pass('insufficient combined capacity cannot replace existing valid reservations');
 await assert.rejects(apply(0,[{...exam,title:'Stale edit'}]),/Draft changed/);
 assert.equal(await val('select title from schedule_entries where id=$1',[exam.id]),exam.title);
 await role(outsider);await assert.rejects(preview(1,[exam]),/Forbidden/);await assert.rejects(apply(1,[exam]),/Forbidden/);
 pass('stale revision and cross-tenant preview/commit denied');
 await role(root);
 assert.equal(await rpc('cp_set_entry_lock',{o,v,expected:1,entry:exam.id,locked:true}),2);
 assert.equal((await preview(2,[{...exam,title:'Locked change'}])).valid,false);
 assert.equal(await rpc('cp_set_entry_lock',{o,v,expected:2,entry:exam.id,locked:false}),3);
 pass('locked exam cannot be edited');
 const cancellation={...exam,status:'cancelled'};
 assert.equal((await preview(3,[cancellation])).valid,true);
 assert.equal(await count(),6);
 assert.equal(await apply(3,[cancellation]),4);assert.equal(await count(),0);
 assert.equal(await val("select status from schedule_entries where id=$1",[exam.id]),'cancelled');
 pass('explicit draft cancellation releases all reservations only on commit');
 assert.equal((await preview(4,[lecture])).valid,true);
 assert.equal(await apply(4,[lecture]),5);
 pass('cancelled exam no longer blocks a regular lecture');
 await rpc('cp_review',{o,v,expected:5});
 const revision=await val('select revision from schedule_versions where id=$1',[v]);
 await assert.rejects(apply(revision,[exam]),/not editable|Draft changed/i);
 pass('reviewed timetable is immutable to exam edit RPC');
 console.log('TOTAL '+checks+' V7 exam database checks passed (local fictional fixture)');
}finally{await db.close()}
