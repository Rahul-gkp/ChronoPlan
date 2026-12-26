/** Shared Main/Logic database regression: existing objects untouched; separate native leases;
 * common schedule revision lock still rejects stale application across editions. Fictional rows only. */
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=process.env.CHRONOPLAN_PGLITE_ROOT;
const {PGlite}=await import(root?join(root,'dist/index.js'):'@electric-sql/pglite');
const {btree_gist}=await import(root?join(root,'dist/contrib/btree_gist.js'):'@electric-sql/pglite/contrib/btree_gist');
const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
const db=new PGlite({extensions:{btree_gist}});
const owner=uid(), outsider=uid(), week='2026-12-28';let checks=0;
const pass=s=>{checks++;console.log('PASS '+s)};
const q=(sql,p=[])=>db.query(sql,p);
const val=async(sql,p=[])=>Object.values((await q(sql,p)).rows[0]??{})[0];
async function role(user,kind='authenticated'){
 await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);
 if(kind)await db.exec('set role '+kind);
}
const call=(engine,name,args)=>val('select cp_'+(engine==='logic'?'logic_':'')+'scheduler_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args);
const signature=async()=>{
 const funcs=(await q("select proname,pg_get_function_identity_arguments(p.oid) arguments,pg_get_functiondef(p.oid) source,proacl::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname like 'cp_%' and proname not like 'cp_logic_scheduler_%' order by proname,arguments")).rows;
 const tables=(await q("select relname,relacl::text,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' and relname<>'logic_generation_jobs' order by relname")).rows;
 return {funcs,tables};
};
try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,aud text,role text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;create schema extensions;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;alter default privileges in schema public grant execute on functions to public,anon,authenticated,service_role;");
 await q('insert into auth.users(id) values($1),($2)',[owner,outsider]);
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')&&f<'035_').sort())await db.exec(readFileSync(join(dir,f),'utf8'));
 await role(owner);
 const o=await val("select cp_create_organization($1,$2)",['Fictional parent','cp-cohost-a']);
 const v=await val('select cp_create_draft($1,$2)',[o,week]);
 const req=()=>({draftId:v,weekStart:week,revision:0,existing:[],clientRequestId:uid()});
 const mainBefore=await call('main','create',[o,v,0,req()]);
 await role(null,null);
 const before=await signature();
 const mainData=await val('select to_jsonb(j) from generation_jobs j where id=$1',[mainBefore.id]);
 await db.exec(readFileSync(join(dir,'035_logic_shared_jobs.sql'),'utf8'));
 assert.deepEqual(await signature(),before);
 assert.deepEqual(await val('select to_jsonb(j) from generation_jobs j where id=$1',[mainBefore.id]),mainData);
 pass('new migration changes no preexisting function definitions, table ACLs or Main job contents');
 assert.equal(await val("select relrowsecurity from pg_class where oid='public.logic_generation_jobs'::regclass"),true);
 for(const r of ['anon','authenticated','service_role'])for(const op of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'])
  assert.equal(await val("select has_table_privilege($1,'public.logic_generation_jobs',$2)",[r,op]),false,r+' '+op);
 const api=['create','status','list','cancel'],worker=['claim','cancel_lease','worker_update'];
 const functions=(await q("select p.oid::text oid,proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname like 'cp_logic_scheduler_%'")).rows;
 assert.equal(functions.length,9);
 for(const {oid,proname} of functions){
  const name=proname.slice('cp_logic_scheduler_'.length);
  for(const [role,can] of [['anon',false],['authenticated',api.includes(name)],['service_role',worker.includes(name)]])
    assert.equal(await val("select has_function_privilege($1,$2::oid,'EXECUTE')",[role,oid]),can,role+' '+name);
 }
 pass('closed native job table with exact RPC role ACLs even under permissive hosted defaults');
 await role(owner);
 const logicalRequest=req(),native=await call('logic','create',[o,v,0,logicalRequest]);
 assert.notEqual(native.id,mainBefore.id);assert.equal(native.clientRequestId,logicalRequest.clientRequestId);
 assert.equal((await call('logic','create',[o,v,0,req()])).id,native.id);
 assert.equal((await call('main','create',[o,v,0,req()])).id,mainBefore.id);
 assert.deepEqual((await call('logic','list',[o,v])).map(j=>j.id),[native.id]);
 assert.deepEqual((await call('main','list',[o,v])).map(j=>j.id),[mainBefore.id]);
 for(const [engine,foreign] of [['main',native],['logic',mainBefore]]){
  assert.equal(await call(engine,'status',[o,foreign.id]),null);
  assert.equal(await call(engine,'cancel',[o,foreign.id]),null);
 }
 pass('same draft/revision can have independent Main and Logic jobs; lists, dedup, cancel and status never cross editions');
 await role(outsider);
 const foreignOrg=await val("select cp_create_organization($1,$2)",['Fictional outsider','cp-cohost-b']);
 await assert.rejects(call('logic','status',[o,native.id]),/Forbidden/);
 await assert.rejects(call('logic','create',[o,v,0,logicalRequest]),/Forbidden/);
 assert.equal(await call('logic','status',[foreignOrg,native.id]),null);
 pass('native tenant isolation checks same central editor permissions');
 await role(null,'service_role');
 assert.equal(await call('main','claim',[o,native.id]),null);
 assert.equal(await call('logic','claim',[o,mainBefore.id]),null);
 const ml=(await call('main','claim',[o,mainBefore.id])).lease;
 const nl=(await call('logic','claim',[o,native.id])).lease;
 assert.notEqual(ml,nl);assert.equal(await call('logic','claim',[o,native.id]),null);
 assert.equal(await call('main','worker_update',[o,native.id,nl,'error',100,null,'fixture']),false);
 assert.equal(await call('logic','worker_update',[o,mainBefore.id,ml,'error',100,null,'fixture']),false);
 assert.equal(await call('logic','worker_update',[o,native.id,ml,'error',100,null,'fixture']),false);
 pass('mutually inaccessible workers and leases, replay/foreign lease rejected');
 // Two independently valid results computed on revision 0. Both finish before any apply.
 await role(owner);
 const br=uid(),ty=uid(),batch=uid();
 await q("insert into branches(id,organization_id,name,code) values($1,$2,'Synthetic branch','S')",[br,o]);
 await q("insert into batches(id,organization_id,name,code,branch_id) values($1,$2,'Synthetic batch','B',$3)",[batch,o,br]);
 await q("insert into session_types(id,organization_id,name,code,teacher_required,room_required,batch_required,counts_workload) values($1,$2,'Free period','FREE',false,false,true,false)",[ty,o]);
 const entry=(id,start,end)=>({id,branchId:br,typeId:ty,title:'Fictional free period',batchIds:[batch],teacherIds:[],roomIds:[],status:'scheduled',locked:false,start:week+'T'+start+'+05:30',end:week+'T'+end+'+05:30'});
 const a=entry(uid(),'09:00:00','10:00:00'),b=entry(uid(),'10:00:00','11:00:00');
 const result=(e,revision=0)=>({status:'feasible',revision,entries:[e],conflicts:[],unmet:[],elapsedSeconds:0.01});
 await role(null,'service_role');
 assert.equal(await call('main','worker_update',[o,mainBefore.id,ml,'feasible',100,result(a),null]),true);
 assert.equal(await call('logic','worker_update',[o,native.id,nl,'feasible',100,result(b),null]),true);
 await role(owner);
 const mainResult=(await call('main','status',[o,mainBefore.id])).result;
 const logicResult=(await call('logic','status',[o,native.id])).result;
 assert.equal(await val('select cp_apply_generated($1,$2,$3,$4)',[o,v,logicResult.revision,logicResult.entries]),1);
 await assert.rejects(val('select cp_apply_generated($1,$2,$3,$4)',[o,v,mainResult.revision,mainResult.entries]),/Draft changed/i);
 assert.deepEqual((await q('select id from schedule_entries where version_id=$1',[v])).rows.map(x=>x.id),[b.id]);
 pass('both engines finish valid results; only first apply advances common draft revision, second stale apply rejected');
 const pending=await call('logic','create',[o,v,1,{...req(),revision:1}]);
 await role(null,'service_role');const lease=(await call('logic','claim',[o,pending.id])).lease;
 await role(owner);assert.equal(await val('select cp_save_entry($1,$2,$3,$4)',[o,v,1,a]),2);
 await role(null,'service_role');assert.equal(await call('logic','worker_update',[o,pending.id,lease,'feasible',100,result(a,1),null]),true);
 await role(owner);const stale=await call('logic','status',[o,pending.id]);assert.equal(stale.status,'cancelled');assert.equal(stale.result,null);
 pass('ordinary Main edit during native computation cancels stale result before persistence');
 const c=await call('logic','create',[o,v,2,{...req(),revision:2}]);
 await role(null,'service_role');const cl=(await call('logic','claim',[o,c.id])).lease;
 await role(owner);assert.equal((await call('logic','cancel',[o,c.id])).status,'cancelled');
 await role(null,'service_role');assert.equal(await call('logic','worker_update',[o,c.id,cl,'feasible',100,result(a,2),null]),false);
 pass('native cancellation terminates lease and prevents late result');
 await role(null,null);
 await db.exec(readFileSync(new URL('./logic-shared-hosted-rollback.sql',import.meta.url),'utf8'));
 assert.equal(await val("select count(*)::int from auth.users where id in ('9162f34c-f6d0-4ee5-9ef0-243e954ae5c4','9162f34c-f6d0-4ee5-9ef0-243e954ae5c5')"),0);
 pass('exact hosted rollback-only SQL exercised locally and leaves no fictional identities');
 console.log('PASS '+checks+' shared-database groups');
}finally{await db.close()}
