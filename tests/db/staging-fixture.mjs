/** Cross-check the exact live-smoke fixture against real PGlite + local CP-SAT.
 * This is NOT a hosted Supabase test; auth.uid and roles are emulated. */
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fixture} from '../staging/smoke.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const migrations=join(root,'supabase','migrations');
const python=process.env.CP_FIXTURE_PYTHON||[join(root,'.venv','bin','python'),join(root,'.venv','Scripts','python.exe')].find(existsSync)||'python3';
const db=new PGlite({extensions:{btree_gist}});
const q=(sql,params=[])=>db.query(sql,params);
const val=async(sql,p=[])=>Object.values((await q(sql,p)).rows[0]??{})[0];
const ident=s=>{assert.match(s,/^[a-z][a-z0-9_]*$/);return '"'+s+'"'};
let checks=0;
const pass=msg=>{checks++;console.log('PASS '+msg)};
const rpc=async(name,args)=>{
 const entries=Object.entries(args);
 const params=entries.map(([,v])=>v!=null&&typeof v==='object'?JSON.stringify(v):v);
 const spec=entries.map(([k,v],i)=>ident(k)+' => $'+(i+1)+(v!=null&&typeof v==='object'?'::jsonb':'')).join(',');
 return val('select '+ident(name)+'('+spec+')',params);
};
const insert=async(table,rows)=>{
 // Fixture writes one table per API call (same exact normalized column sets as hosted smoke).
 await db.transaction(async tx=>{
  for(const r of rows){
   const keys=Object.keys(r);
   await tx.query('insert into '+ident(table)+'('+keys.map(ident).join(',')+') values('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',keys.map(k=>r[k]));
  }
 });
};
const role=async(user=null)=>{
 await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);
 await db.exec(user?'set role authenticated':'set role anon');
};
function solve(payload){
 const worker=spawnSync(python,['-c','import json,sys\nfrom app.schemas import Request\nfrom app.solver import generate\nprint(json.dumps(generate(Request.model_validate(json.load(sys.stdin)).model_dump())))'],{input:JSON.stringify(payload),encoding:'utf8',cwd:join(root,'apps','scheduler'),timeout:40000,maxBuffer:1024*1024});
 if(worker.status!==0)throw new Error('Local Python CP-SAT fixture failed; install apps/scheduler/requirements.txt or set CP_FIXTURE_PYTHON. '+(worker.stderr??'').slice(0,1500));
 return JSON.parse(worker.stdout);
}
try{
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;");
 const a=randomUUID(),b=randomUUID();
 await q("insert into auth.users(id,email) values($1,'chronoplan-smoke-a@example.invalid'),($2,'chronoplan-smoke-b@example.invalid')",[a,b]);
 for(const file of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort())await db.exec(readFileSync(join(migrations,file),'utf8'));
 pass('all shipped migrations installed in isolated PGlite');
 const ref='abcdefghijklmnopqrst';
 const marker=readFileSync(join(root,'tests','staging','enable-staging-smoke.sql.example'),'utf8').replace('REPLACE_WITH_STAGING_PROJECT_REF',ref).replace('REPLACE_WITH_TEST_ACCOUNT_A_UUID',a).replace('REPLACE_WITH_TEST_ACCOUNT_B_UUID',b);
 await db.exec(marker);
 await role(a);assert.equal(await rpc('cp_staging_smoke_allowed',{p_ref:ref}),true);assert.equal(await rpc('cp_staging_smoke_allowed',{p_ref:'wrong'}),false);
 await role(b);assert.equal(await rpc('cp_staging_smoke_allowed',{p_ref:ref}),true);
 await role(null);await assert.rejects(rpc('cp_staging_smoke_allowed',{p_ref:ref}),/permission denied/);
 pass('separate stage-only server marker allows precisely two designated users and exact ref; anon denied');
 await role(a);
 const o=await rpc('cp_create_organization',{n:'Exact staging fixture',s:'cp-smoke-fixture2027-a'}),week='2027-01-04',f=fixture(o,week);
 await f.seed({insert,rpc});
 assert.equal(await val('select count(*)::int from batch_lecture_requirements where organization_id=$1',[o]),1);
 pass('exact live-smoke seeding adapter accepts all normalized rows');
 const v=await rpc('cp_create_draft',{o,w:week});
 let manual=f.entry('11:00','12:00');
 let rev=await rpc('cp_save_entry',{o,v,expected:0,e:manual});
 const first=solve({...f.payload,existing:[manual],revision:rev});
 assert.ok(['optimal','feasible'].includes(first.status)&&!first.unmet.length);pass('actual local CP-SAT accepts exact payload and fulfills requirement');
 manual={...manual,title:'PRIVATE-FIXTURE-NOTE-EDITED'};
 rev=await rpc('cp_save_entry',{o,v,expected:rev,e:manual});
 await assert.rejects(rpc('cp_apply_generated',{o,v,expected:first.revision,entries:first.entries}),/Draft changed/);
 pass('actual first solver result stale after manual draft edit');
 const fresh=solve({...f.payload,existing:[manual],revision:rev});
 const generated=fresh.entries.find(e=>e.requirementId===f.ids.req);
 assert.ok(generated&&generated.teacherIds.includes(f.ids.teacherA)&&generated.batchIds.length===2);
 rev=await rpc('cp_apply_generated',{o,v,expected:rev,entries:fresh.entries});
 assert.equal(await val('select count(*)::int from resource_reservations where organization_id=$1 and version_id=$2 and entry_id=$3',[o,v,generated.id]),4);
 pass('fresh real result persists through authoritative database validator and exactly four combined reservations');
 const hidden=f.entry('15:00','16:00',{typeId:f.ids.hidden,title:'PRIVATE-HIDDEN-FIXTURE'});
 rev=await rpc('cp_save_entry',{o,v,expected:rev,e:hidden});
 assert.deepEqual(await rpc('cp_validate_version',{o,v}),[]);
 pass('exact manual hidden entry and generated result have no hard conflicts');
 await rpc('cp_set_member',{o,u:b,r:'teacher'});
 await rpc('cp_teacher_link',{o,u:b,t:f.ids.teacherA});
 const token=await rpc('cp_set_public_batch',{o,b:f.ids.batchA,enabled:true});
 await role(null);
 assert.equal(await rpc('cp_public_schedule',{slug:'cp-smoke-fixture2027-a',token,w:week}),null);
 await role(a);
 await rpc('cp_review',{o,v,expected:rev});
 rev=await val('select revision from schedule_versions where id=$1',[v]);
 rev=await rpc('cp_approve',{o,v,expected:rev});
 rev=await rpc('cp_publish',{o,v,expected:rev});
 await role(null);
 const pub=await rpc('cp_public_schedule',{slug:'cp-smoke-fixture2027-a',token,w:week});
 assert.equal(pub.entries.length,2);
 assert.ok(pub.entries.every(e=>e.batchNames.length===1&&e.batchNames[0]==='Fictional Batch A'&&e.roomNames.length===0));
 assert.ok(!JSON.stringify(pub).includes('PRIVATE-')&&!JSON.stringify(pub).includes('private-fixture@invalid.test'));
 pass('exact public fixture published with safe projection and hidden-session filtering');
 await role(b);
 const portal=await rpc('cp_teacher_portal',{o,w:week});
 assert.equal(portal.entries.length,1);
 assert.equal(portal.entries[0].id,generated.id);
 pass('exact linked teacher fixture only sees own assigned generated lecture');
 await role(a);
 await rpc('cp_set_public_batch',{o,b:f.ids.batchA,enabled:false});
 await role(null);
 assert.equal(await rpc('cp_public_schedule',{slug:'cp-smoke-fixture2027-a',token,w:week}),null);
 pass('exact public fixture link revocation proven');
 console.log('TOTAL '+checks+' exact fixture checks passed (LOCAL, no hosted network)');
}finally{await db.close()}
