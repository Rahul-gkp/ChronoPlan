/** Isolated Edge route/auth/dispatch contract; mocked RPCs and fetch, no network. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const require=createRequire(new URL('../../apps/web/package.json',import.meta.url));
const ts=require('typescript');
const source=readFileSync(new URL('../../supabase/functions/scheduler-proxy/index.ts',import.meta.url),'utf8')
 .replace("import {createClient} from 'npm:@supabase/supabase-js@2.121.0';","const createClient=globalThis.__cpMockClient;");
const transpiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.ok(!transpiled.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error));
const o=randomUUID(),v=randomUUID(),j=randomUUID(),lease=randomUUID();
const token='fixture-only-internal-token-not-a-real-secret-01';
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role-only-edge',SCHEDULER_URL:'https://fixture-worker.invalid',SCHEDULER_INTERNAL_TOKEN:token};
let handler;const tasks=[],calls=[],outbound=[];let checks=0;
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
    case 'cp_scheduler_claim':assert.ok(admin);return {data:{id:j,draftId:v,lease,request:storedReq}};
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
 assert.ok(String(url).startsWith(env.SCHEDULER_URL+'/v1/'));
 const req={url:String(url),method:init.method,headers:init.headers,body:init.body?JSON.parse(init.body):null};outbound.push(req);
 assert.equal(req.headers.Authorization,'Bearer '+token);
 assert.ok(!JSON.stringify(req).includes(env.SUPABASE_SERVICE_ROLE_KEY));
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
console.log('PASS '+checks+' mocked Edge gateway assertions');
