import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stagingConfig,verifyTestOrganizations,verifyServerMarker} from './config.mjs';
import {SupabaseSession} from './http.mjs';
import {fixture} from './smoke.mjs';

const ref='abcdefghijklmnopqrst';
const base={
 CP_STAGING_PROJECT_REF:ref,
 CP_STAGING_URL:'https://'+ref+'.supabase.co',
 CP_STAGING_PURPOSE:'dedicated-chronoplan-staging',
 CP_STAGING_CONFIRM:'RUN-CHRONOPLAN-SMOKE:'+ref,
 CP_STAGING_KEY:'sb_publishable_FictionalOnlyKeyNotReal',
 CP_STAGING_ACCOUNT_A_EMAIL:'chronoplan-smoke-a@example.invalid',
 CP_STAGING_ACCOUNT_A_PASSWORD:'fictional-pass-A',
 CP_STAGING_ACCOUNT_B_EMAIL:'chronoplan-smoke-b@example.invalid',
 CP_STAGING_ACCOUNT_B_PASSWORD:'fictional-pass-B'
};
const config=(patch={})=>stagingConfig({...base,...patch});
const fakeJwt=claims=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.FictionalSignature';
const exp=Math.floor(Date.now()/1000)+600;
test('default full mode and no cleanup',()=>{const c=config();assert.equal(c.mode,'full');assert.equal(c.cleanup,false)});
test('missing ref refuses live run',()=>assert.throws(()=>stagingConfig({}),/Missing CP_STAGING_PROJECT_REF/));
test('mismatched URL and insecure/local/alternate redirect origins rejected',()=>{
 for(const url of ['https://otherrefxxxxxxxxxxxx.supabase.co','http://'+ref+'.supabase.co','https://'+ref+'.supabase.co/other','https://'+ref+'.supabase.co?x=1','https://myhost.invalid','http://localhost:54321','https://name:pass@'+ref+'.supabase.co','https://'+ref+'.supabase.co.attacker.invalid'])assert.throws(()=>config({CP_STAGING_URL:url}));
});
test('purpose, exact consent, and explicit production ref block enforced',()=>{
 assert.throws(()=>config({CP_STAGING_PURPOSE:'production'}),/dedicated/);
 assert.throws(()=>config({CP_STAGING_CONFIRM:'yes'}),/confirmation/);
 assert.throws(()=>config({CP_STAGING_BLOCKED_REFS:ref}),/production/);
});
test('secret key, service role, wrong project and expired anon JWT denied',()=>{
 for(const key of ['sb_secret_FictionalNeverUse',fakeJwt({role:'service_role',ref,exp}),fakeJwt({role:'authenticated',ref,exp}),fakeJwt({role:'anon',ref:'zzzzzzzzzzzzzzzzzzzz',exp}),fakeJwt({role:'anon',ref,exp:0})])assert.throws(()=>config({CP_STAGING_KEY:key}),/anon JWT/);
 assert.equal(config({CP_STAGING_KEY:fakeJwt({role:'anon',ref,exp})}).ref,ref);
});
test('dedicated fictional accounts only',()=>{
 assert.throws(()=>config({CP_STAGING_ACCOUNT_A_EMAIL:'real-person@example.invalid'}),/dedicated fictional/);
 assert.throws(()=>config({CP_STAGING_ACCOUNT_B_EMAIL:base.CP_STAGING_ACCOUNT_A_EMAIL}),/dedicated fictional/);
 assert.equal(config({CP_STAGING_ACCOUNT_A_EMAIL:'chronoplan-smoke-a+run@example.invalid'}).users[0].email,'chronoplan-smoke-a+run@example.invalid');
});
test('reject unclear mode and cleanup switches',()=>{
 assert.throws(()=>config({CP_STAGING_MODE:'production'}));
 assert.throws(()=>config({CP_STAGING_REVOKE_LINKS_ON_EXIT:'maybe'}));
 assert.equal(config({CP_STAGING_MODE:'db-only',CP_STAGING_REVOKE_LINKS_ON_EXIT:'yes'}).cleanup,true);
});
test('preflight guard refuses any non-smoke existing organization',()=>{
 verifyTestOrganizations([]);verifyTestOrganizations([{slug:'cp-smoke-a1b2c3d4e5f6-a'}]);
 assert.throws(()=>verifyTestOrganizations([{slug:'cp-smoke-a1b2c3d4e5f6-b'},{slug:'existing-academy'}]),/non-smoke/);
 assert.throws(()=>verifyTestOrganizations([{slug:null}]));
 assert.throws(()=>verifyTestOrganizations(null));
});
test('HTTP adapter sends ordinary Auth then authenticated PostgREST/Edge headers, no anonymous token leak',async()=>{
 const cfg=config(),seen=[];
 const response=(obj,status=200)=>new Response(JSON.stringify(obj),{status});
 const stub=async(url,options)=>{
  seen.push({url,options});
  if(url.includes('/auth/v1/token'))return response({access_token:'fake-user-token',user:{id:'a'}});
  if(url.includes('/auth/v1/user'))return response({id:'a',email:cfg.users[0].email});
  if(url.includes('/rpc/'))return response('ok');
  return response([]);
 };
 const user=new SupabaseSession(cfg,stub);assert.equal(await user.signin(cfg.users[0]),'a');
 await user.rpc('cp_create_draft',{o:'organization',w:'2027-01-04'});
 await user.edge('organization','status',undefined,'job');
 const guest=new SupabaseSession(cfg,stub);await guest.rpc('cp_public_schedule',{slug:'cp',token:'fixture'});
 assert.equal(seen[0].options.headers.Authorization,undefined);
 assert.equal(seen[1].options.headers.Authorization,'Bearer fake-user-token');
 assert.equal(seen[2].options.headers.Authorization,'Bearer fake-user-token');
 assert.equal(seen[3].options.headers.Authorization,'Bearer fake-user-token');
 assert.equal(seen[4].options.headers.Authorization,undefined);
 assert.ok(seen.every(s=>s.options.headers.apikey===cfg.key&&s.options.redirect==='error'));
 assert.throws(()=>user.patchRaw('teachers',{},{}),/Unscoped patch/);
});
test('HTTP failure error messages never echo response body or rejected credentials',async()=>{
 const cfg=config();const client=new SupabaseSession(cfg,async()=>new Response(JSON.stringify({message:'SHOULD-NOT-PRINT-SECRET'}),{status:400}));
 await assert.rejects(client.signin(cfg.users[0]),e=>/HTTP 400/.test(e.message)&&!e.message.includes('SHOULD-NOT-PRINT-SECRET'));
 const fail=new SupabaseSession(cfg,async()=>{throw new Error('another fake secret')});
 await assert.rejects(fail.request('/rest/v1/branches'),e=>!e.message.includes('another fake secret')&&/No automatic write retry/.test(e.message));
});
test('fixture generates unique normalized identifiers and intentional two-batch one-teacher requirement',()=>{
 const f=fixture('fictional-org','2027-01-04');
 assert.equal(new Set(Object.values(f.ids)).size,Object.keys(f.ids).length);
 assert.deepEqual(f.payload.requirements[0].batchIds,[f.ids.batchA,f.ids.batchB]);
 assert.equal(f.payload.teachers[0].batchIds.length,2);assert.equal(f.payload.teachers[1].batchIds.length,1);
 const e=f.entry('09:00','10:00',{teacher:f.ids.teacherA,batchIds:[f.ids.batchA,f.ids.batchB],requirementId:f.ids.req});
 assert.equal(e.start,'2027-01-04T09:00:00+05:30');assert.equal(e.requirementId,f.ids.req);
});

test('live writes fail closed without exact true server marker for account/ref',async()=>{
 await assert.rejects(verifyServerMarker({rpc:async()=>false},ref),/Refusing writes/);
 await assert.rejects(verifyServerMarker({rpc:async()=>null},ref),/Refusing writes/);
 await assert.rejects(verifyServerMarker({rpc:async()=>{throw new Error('not exposed')}},ref),/Refusing writes/);
 await verifyServerMarker({rpc:async(name,args)=>name==='cp_staging_smoke_allowed'&&args.p_ref===ref},ref);
});
