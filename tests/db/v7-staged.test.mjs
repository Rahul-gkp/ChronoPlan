import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
const db=new PGlite({extensions:{btree_gist}}),q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=>Object.values((await q(s,p)).rows[0]??{})[0],uid=randomUUID;
const roles=async(user,role='authenticated')=>{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await db.exec('set role '+role)};
let checks=0;const pass=s=>{console.log('PASS',s);checks++};
try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;");
 // Simulate hosted permissive defaults; the new wrapper must still block foreign/anon.
 await db.exec("create schema extensions;alter default privileges in schema public grant all on tables to public,anon,authenticated;alter default privileges in schema public grant execute on functions to public,anon,authenticated");
 for(const f of readdirSync(new URL('../../supabase/migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(new URL('../../supabase/migrations/'+f,import.meta.url),'utf8'));
 const a=uid(),b=uid();await q('insert into auth.users(id,email) values($1,$2),($3,$4)',[a,'a@invalid.test',b,'b@invalid.test']);
 await roles(a);const o=await val("select cp_create_organization('Fictional V7','v7-fixture')"),w='2027-01-04';
 const v=await val('select cp_v7_prepare_week($1,$2)',[o,w]);assert.ok(v);await assert.rejects(val('select cp_v7_prepare_week($1,$2)',[o,w]),/already covers/);pass('week prepare creates once; repeat does not overwrite');
 await assert.rejects(val('select cp_v7_prepare_week($1,$2)',[o,'2027-01-05']),/Monday/);
 const token=uid(),other=uid(),p={draftId:v,weekStart:w,revision:0,existing:[],clientRequestId:token};
 const first=await val('select cp_scheduler_create($1,$2,0,$3)',[o,v,p]);assert.equal(first.clientRequestId,token);assert.ok(!('lease' in first)&&!('request' in first));
 const second=await val('select cp_scheduler_create($1,$2,0,$3)',[o,v,{...p,clientRequestId:other}]);assert.equal(second.id,first.id);assert.equal(second.clientRequestId,token);assert.notEqual(second.clientRequestId,other);
 pass('visible correlation only, active dedup cannot masquerade as caller stage');
 await roles(b);await assert.rejects(val('select cp_v7_prepare_week($1,$2)',[o,'2027-01-11']),/Forbidden/);
 await assert.rejects(val('select cp_scheduler_status($1,$2)',[o,first.id]),/Forbidden/);
 await roles(null,'anon');await assert.rejects(val('select cp_v7_prepare_week($1,$2)',[o,'2027-01-11']),/permission denied/);
 pass('cross-tenant and anonymous denied');
 console.log('TOTAL '+checks+' staged correlation / preparation checks');
}finally{await db.close()}
