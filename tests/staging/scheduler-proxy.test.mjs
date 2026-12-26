/** Isolated Edge route/auth/dispatch contract; mocked RPCs and fetch, no network. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const require=createRequire(new URL('../../apps/web/package.json',import.meta.url));
const ts=require('typescript');
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
const remoteModule=compile(readFileSync(new URL('../../supabase/functions/scheduler-proxy/remote.ts',import.meta.url),'utf8'));
assert.ok(!remoteModule.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error));
const remoteModuleUrl='data:text/javascript;base64,'+Buffer.from(remoteModule.outputText).toString('base64');
const source=readFileSync(new URL('../../supabase/functions/scheduler-proxy/index.ts',import.meta.url),'utf8')
 .replace("'./remote.ts'",JSON.stringify(remoteModuleUrl))
 .replace("import {createClient} from 'npm:@supabase/supabase-js@2.121.0';","const createClient=globalThis.__cpMockClient;");
const transpiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.ok(!transpiled.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error));
const o=randomUUID(),v=randomUUID(),j=randomUUID(),lease=randomUUID(),automationOrg=randomUUID(),automationJob=randomUUID();
const token='fixture-only-internal-token-not-a-real-secret-01';
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role-only-edge',SCHEDULER_URL:'https://fixture-worker.invalid',SCHEDULER_INTERNAL_TOKEN:token};
let handler;const tasks=[],calls=[],outbound=[],healthChecks=[];let checks=0;
let attempts=1,primaryReady=true,fallbackReady=true,throwPost=false;
let stored={id:j,draftId:v,revision:0,status:'queued',progress:0,retryAt:null},storedReq=null;
const pass=name=>{checks++;console.log('PASS',name)};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>{handler=f}};
globalThis.EdgeRuntime={waitUntil:p=>tasks.push(p)};
globalThis.__cpMockClient=(_url,key,opts)=>{
 const admin=key===env.SUPABASE_SERVICE_ROLE_KEY;
 const auth=opts?.global?.headers?.Authorization;
 return {auth:{getUser:async jwt=>({data:{user:['editor-fixture','outsider-fixture'].includes(jwt)?{id:jwt}:null},error:null})},
  rpc:async(name,args)=>{
   calls.push({admin,name,args});
   switch(name){
    case 'cp_editor':return {data:auth==='Bearer editor-fixture'&&args.o===o};
    case 'cp_scheduler_create':assert.ok(!admin);storedReq=args.payload;return {data:stored};
    case 'cp_scheduler_claim':assert.ok(admin);
     if(args.jid===automationJob){assert.equal(args.o,automationOrg);return {data:{id:automationJob,draftId:v,lease,request:storedReq,attempt:attempts}};}
     return {data:{id:j,draftId:v,lease,request:storedReq,attempt:attempts}};
    case 'cp_v8_weekly_tick':assert.ok(admin);assert.deepEqual(args,{which_engine:'python'});return {data:[{organizationId:automationOrg,id:automationJob}]};
    case 'cp_automation_tick':assert.ok(admin);assert.equal(args,undefined);return {data:[{organizationId:automationOrg,id:automationJob}]};
    case 'cp_scheduler_worker_update':assert.ok(admin);stored={...stored,status:args.phase,result:args.payload};return {data:true};
    case 'cp_scheduler_status':assert.ok(!admin);return {data:stored};
    case 'cp_scheduler_list':assert.ok(!admin);return {data:[{...stored,result:undefined}]};
    case 'cp_scheduler_cancel':assert.ok(!admin);stored={...stored,status:'cancelled'};return {data:stored};
    case 'cp_scheduler_cancel_lease':assert.ok(admin);return {data:lease};
    default:throw Error('Unexpected fixture RPC '+name);
   }
  }};
};
globalThis.fetch=async (url,init)=>{
 const host=new URL(String(url)).origin;
 assert.ok([env.SCHEDULER_URL,env.SCHEDULER_FALLBACK_URL].includes(host));
 assert.equal(init.redirect,'error');
 if(String(url).endsWith('/health')){
  assert.equal(init.method,'GET');assert.equal(init.headers,undefined);healthChecks.push(host);
  const ok=host===env.SCHEDULER_URL?primaryReady:fallbackReady;
  return new Response(JSON.stringify({status:'ok',engine:'OR-Tools CP-SAT',mode:'durable',durableConfigured:true}),{status:ok?200:503});
 }
 const req={url:String(url),method:init.method,headers:init.headers,body:init.body?JSON.parse(init.body):null};outbound.push(req);
 assert.equal(req.headers.Authorization,'Bearer '+token);
 assert.ok(!JSON.stringify(req).includes(env.SUPABASE_SERVICE_ROLE_KEY));
 if(throwPost&&req.method==='POST'&&req.url.endsWith('/jobs'))throw Error('Ambiguous network failure');
 if(req.url.endsWith('/validate'))return new Response(JSON.stringify({conflicts:[]}),{status:200});
 return new Response(JSON.stringify({id:j,status:'queued'}),{status:202});
};
await import('data:text/javascript;base64,'+Buffer.from(transpiled.outputText).toString('base64'));
async function send(action,payload,extra={},jwt='editor-fixture'){
 const headers={'Content-Type':'application/json',...(jwt?{Authorization:'Bearer '+jwt}:{}),...extra.headers};
 const r=await handler(new Request('https://fixture-edge.invalid',{method:'POST',headers,
  body:JSON.stringify({organizationId:o,action,payload,...extra.body})}));
 return {status:r.status,body:await r.json()};
}
async function drain(){await Promise.all(tasks.splice(0));}
const p={draftId:v,revision:0,weekStart:'2026-12-28',
 teachers:[{id:randomUUID(),name:'Private teacher name',code:'private code',email:'private@example.invalid',mobile:'000-000',aliases:['secret alias'],subjectIds:[]}],
 existing:[{id:randomUUID(),title:'Private existing title'}],
 blockedEvents:[{id:randomUUID(),title:'Private event title'}],extraConcern:'Never forwarded'};
assert.equal((await send('generate',p,{},null)).status,401);pass('missing browser JWT denied');
assert.equal((await send('generate',p,{},'outsider-fixture')).status,403);pass('non-editor denied before dispatch');
assert.equal((await send('workerUpdate',undefined,{body:{jobId:j,lease,status:'running',progress:10},headers:{'X-Scheduler-Token':'wrong'}},null)).status,403);pass('wrong callback secret denied');
assert.equal((await send('generate',{...p,draftId:undefined})).status,400);pass('generation requires draft ID');
const started=await send('generate',p);assert.equal(started.status,202);assert.equal(started.body.id,j);
await drain();
assert.equal(calls.find(x=>x.name==='cp_scheduler_create').args.v,v);
assert.equal(storedReq.existing[0].title,'Private existing title');
assert.ok(!JSON.stringify(storedReq).includes('private@example.invalid'));
assert.ok(!JSON.stringify(storedReq).includes('secret alias'));
const dispatched=outbound.find(x=>x.url.endsWith('/jobs'));
assert.equal(dispatched.headers['X-Scheduler-Lease'],lease);
assert.equal(dispatched.headers['X-Scheduler-Job-Id'],j);
assert.equal(dispatched.body.existing[0].title,'Existing session');
assert.equal(dispatched.body.blockedEvents[0].title,'Academic event');
assert.ok(!JSON.stringify(dispatched.body).includes('Private teacher name')&&!JSON.stringify(dispatched.body).includes('Private existing title'));
pass('durable create precedes scoped lease dispatch, minimal data sent to worker');
const cb=await send('workerUpdate',undefined,{body:{jobId:j,lease,status:'optimal',progress:100,result:{status:'optimal',revision:0,entries:[]}},headers:{'X-Scheduler-Token':token}},null);
assert.deepEqual(cb,{status:200,body:{accepted:true}});pass('signed callback uses Edge-only service role narrow RPC');
delete env.SCHEDULER_URL;
const status=await send('status',undefined,{body:{jobId:j}});assert.equal(status.body.status,'optimal');
pass('stored result remains available without remote worker');
env.SCHEDULER_URL='https://fixture-worker.invalid';
const vr=await send('validate',p);assert.deepEqual(vr.body,{conflicts:[]});
assert.equal(outbound.at(-1).body.existing[0].title,'Existing session');pass('UI import and substitution validation routes to scoped redacted worker');
const list=await send('list',{draftId:v});assert.equal(list.body.length,1);pass('authorized draft job list');
const cancelled=await send('cancel',undefined,{body:{jobId:j}});assert.equal(cancelled.body.status,'cancelled');
await drain();assert.equal(outbound.at(-1).method,'DELETE');assert.equal(outbound.at(-1).headers['X-Scheduler-Lease'],lease);pass('durable cancellation followed by best-effort leased worker stop');

env.SCHEDULER_FALLBACK_URL='https://fixture-local.invalid';
assert.equal((await send('health',{}, {},null)).status,401);
assert.equal((await send('health',{}, {},'outsider-fixture')).status,403);
assert.equal(healthChecks.length,0);pass('health is tenant-editor authenticated, not a public proxy');
primaryReady=false;
let h=await send('health',{url:'https://attacker.invalid',token:'attacker'});
assert.equal(h.status,200);assert.equal(h.body.selected,'fallback');
assert.deepEqual(h.body.backends,[{id:'primary',state:'unavailable'},{id:'fallback',state:'ready'}]);
assert.ok(!JSON.stringify(h.body).includes('fixture-local.invalid')&&!JSON.stringify(h.body).includes(token));
pass('real health checks report redacted readiness; browser cannot set destination');
stored={id:j,draftId:v,revision:0,status:'queued',progress:0,retryAt:null};
let before=outbound.length;
await send('generate',p);await drain();
assert.equal(outbound.length,before+1);
assert.equal(new URL(outbound.at(-1).url).origin,env.SCHEDULER_FALLBACK_URL);
assert.equal(outbound.at(-1).headers['X-Scheduler-Lease'],lease);
pass('unavailable primary selects fallback before exactly one leased POST');
await send('validate',p);assert.equal(new URL(outbound.at(-1).url).origin,env.SCHEDULER_FALLBACK_URL);
pass('read-only validation uses configured ready fallback');
primaryReady=true;throwPost=true;before=outbound.length;
await send('generate',p);await drain();
assert.equal(outbound.length,before+1);assert.equal(new URL(outbound.at(-1).url).origin,env.SCHEDULER_URL);
pass('ambiguous generation POST does not replay on second host under same lease');
attempts=2;throwPost=false;before=outbound.length;
await send('status',undefined,{body:{jobId:j}});await drain();
assert.equal(outbound.length,before+1);assert.equal(new URL(outbound.at(-1).url).origin,env.SCHEDULER_FALLBACK_URL);
pass('newly claimed retry may use alternate host after prior lease expires');
attempts=1;
env.SCHEDULER_PREFERRED_BACKEND='fallback';h=await send('health');
assert.equal(h.body.preferred,'fallback');assert.equal(h.body.selected,'fallback');
before=outbound.length;await send('generate',p);await drain();assert.equal(outbound.length,before+1);
assert.equal(new URL(outbound.at(-1).url).origin,env.SCHEDULER_FALLBACK_URL);pass('server-managed fallback preference is respected');
await send('cancel',undefined,{body:{jobId:j}});await drain();
assert.deepEqual(new Set(outbound.slice(-2).map(x=>new URL(x.url).origin)),new Set([env.SCHEDULER_URL,env.SCHEDULER_FALLBACK_URL]));
assert.ok(outbound.slice(-2).every(x=>x.method==='DELETE'&&x.headers['X-Scheduler-Lease']===lease));pass('one authoritative cancellation stops matching lease at either worker');
stored={id:j,draftId:v,revision:0,status:'queued',progress:0,retryAt:null};
primaryReady=false;fallbackReady=false;before=outbound.length;
await send('generate',p);await drain();assert.equal(outbound.length,before);
assert.equal((await send('validate',p)).status,503);pass('both offline leaves generation retryable and validation unavailable');
delete env.SCHEDULER_PREFERRED_BACKEND;env.SCHEDULER_FALLBACK_URL='https://127.0.0.1';delete env.SCHEDULER_URL;
let count=healthChecks.length;h=await send('health',{url:'https://attacker.invalid'});
assert.ok(h.body.backends.every(x=>x.state==='not_configured'));assert.equal(healthChecks.length,count);
assert.equal((await send('generate',p)).status,503);pass('invalid/private fallback fails closed; no outbound fetch');
const {readRemoteConfig}=await import(remoteModuleUrl);
for(const rejected of ['https://2130706433','https://169.254.169.254','https://[::1]','https://worker.local','http://example.invalid','https://example.invalid:444','https://a:b@example.invalid','https://example.invalid/private','https://example.invalid?x=1','https://example.invalid#x']){
 assert.equal(readRemoteConfig(k=>({SCHEDULER_INTERNAL_TOKEN:token,SCHEDULER_FALLBACK_URL:rejected})[k]),null,rejected);
}
assert.ok(readRemoteConfig(k=>({SCHEDULER_INTERNAL_TOKEN:token,SCHEDULER_URL:'http://127.0.0.1:8080',SCHEDULER_ALLOW_LOCAL_HTTP:'true'})[k]));
assert.equal(readRemoteConfig(k=>({SCHEDULER_INTERNAL_TOKEN:token,SCHEDULER_FALLBACK_URL:'http://127.0.0.1:8080',SCHEDULER_ALLOW_LOCAL_HTTP:'true'})[k]),null);
pass('trusted DNS origins only, explicit development override is primary-only');
console.log('PASS '+checks+' mocked Edge gateway assertions');


// Cron has independent authority and cannot use a caller-provided tenant, URL, job or request.
const cronSecret='fixture-only-automation-cron-secret-0123456789';
env.SCHEDULER_URL='https://fixture-worker.invalid';delete env.SCHEDULER_FALLBACK_URL;primaryReady=true;
const callCount=calls.length;
assert.equal((await send('automationTick',p,{headers:{'X-Automation-Token':cronSecret}},null)).status,403);
env.SCHEDULER_AUTOMATION_CRON_SECRET=cronSecret;
assert.equal((await send('automationTick',p,{headers:{'X-Scheduler-Token':token}},null)).status,403);
assert.equal((await send('automationTick',p,{},'editor-fixture')).status,403);
assert.equal(calls.length,callCount);pass('cron action rejects absent/mismatched independent secret before any RPC');
const fakeOrg=randomUUID(),fakeJob=randomUUID();
const response=await send('automationTick',{url:'https://attacker.invalid',draftId:fakeJob},{headers:{'X-Automation-Token':cronSecret},body:{organizationId:fakeOrg,jobId:fakeJob}},null);
assert.equal(response.status,202);assert.deepEqual(response.body,{dispatched:1});await drain();
assert.equal(outbound.at(-1).headers['X-Organization-Id'],automationOrg);
assert.equal(outbound.at(-1).headers['X-Scheduler-Job-Id'],automationJob);
assert.ok(!JSON.stringify(outbound.at(-1)).includes(fakeJob)&&!JSON.stringify(outbound.at(-1)).includes(fakeOrg));
pass('cron dispatch only accepts DB-selected organisation/job, not caller payload');
const beforeV8=calls.length;
assert.equal((await send('v8AutomationTick',p,{},'editor-fixture')).status,403);
assert.equal(calls.length,beforeV8);
const weekly=await send('v8AutomationTick',{engine:'logic',url:'https://attacker.invalid'},{headers:{'X-Automation-Token':cronSecret},body:{organizationId:fakeOrg,jobId:fakeJob}},null);
assert.deepEqual(weekly,{status:202,body:{dispatched:1}});await drain();
assert.equal(outbound.at(-1).headers['X-Organization-Id'],automationOrg);
assert.equal(outbound.at(-1).headers['X-Scheduler-Job-Id'],automationJob);
assert.ok(calls.some(c=>c.name==='cp_v8_weekly_tick'&&c.args.which_engine==='python'));
pass('V8 Main cron requires a separate secret, uses DB-selected Python engine/tenant/job, and dispatches no Logic job');
console.log('PASS '+checks+' total scheduler gateway assertions with automation');
