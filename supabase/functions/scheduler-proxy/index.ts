import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {readRemoteConfig,selectRemote,schedulerHealth,type RemoteConfig} from './remote.ts';

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const active=(job:any)=>job?.status==='queued'||job?.status==='running';
const keys=['draftId','mode','alternativeCount','clientRequestId','repairTargetIds','weekStart','timezone','branches','teachers','batches','rooms','slots','subjects','sessionTypes','availability','requirements','existing','travel','roomsRequired','timeLimitSeconds','revision','recurringAvailability','roomAvailability','previousWeek','blockedEvents','objectiveWeights'] as const;
const pick=(obj:any,fields:string[])=>Object.fromEntries(fields.filter(k=>k in obj).map(k=>[k,obj[k]]));
const array=(value:unknown,fn:(row:any)=>any)=>{if(!Array.isArray(value)||value.some(v=>!v||typeof v!=='object'||Array.isArray(v)))throw new Error('Invalid scheduler rows');return value.map(fn)};
const baseFields=['id','name','code','active'];
const rowFields:Record<string,string[]>={
 branches:[...baseFields,'open','close'],
 subjects:baseFields,
 teachers:[...baseFields,'subjectIds','batchIds','branchIds','weeklyOffs','maxDailyLectures','maxWeeklyLectures','maxDailyMinutes','maxConsecutive','minBreakMinutes','substituteEligible'],
 batches:[...baseFields,'branchId','courseId','strength','subjectIds','operatingDays','maxDailyClasses'],
 rooms:[...baseFields,'branchId','capacity','equipment'],
 slots:['id','branchId','label','startTime','endTime','days'],
 sessionTypes:['id','name','code','color','teacherRequired','roomRequired','batchRequired','blocksResources','countsWorkload','studentVisible'],
 availability:['id','teacherId','branchId','state','start','end'],
 recurringAvailability:['id','teacherId','branchId','state','days','startTime','endTime'],
 roomAvailability:['id','roomId','state','start','end'],
 requirements:['id','batchIds','subjectId','branchId','count','durationMinutes','eligibleTeacherIds','priority'],
 existing:['id','branchId','subjectId','batchIds','teacherIds','roomIds','typeId','title','locked','status','requirementId','actualStatus','start','end'],
 previousWeek:['id','branchId','subjectId','batchIds','teacherIds','roomIds','typeId','title','locked','status','requirementId','actualStatus','start','end'],
 travel:['fromBranchId','toBranchId','minutes'],
 blockedEvents:['id','title','start','end','branchId','teacherIds','batchIds','roomIds','blocksScheduling'],
};
function cleanRequest(payload:any,forWorker:boolean){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Invalid scheduler payload');
 const result:any={};
 for(const k of keys)if(k in payload){
  if(forWorker&&k==='clientRequestId')continue;
  if(k in rowFields){
   result[k]=array(payload[k],r=>{
    const row=pick(r,rowFields[k]);
    // Named resources are mathematically identified by ID. Do not send teacher
    // contacts, aliases, names, branch address, notes or unrelated fields to hosting.
    if(['teachers','branches','batches','rooms','subjects'].includes(k)){
     row.name=k.slice(0,-1);row.code=String(row.id??'').slice(0,100);
    }
    if(k==='slots')row.label='Configured slot';
    if(k==='blockedEvents'&&forWorker)row.title='Academic event';
    if((k==='existing'||k==='previousWeek')&&forWorker)row.title='Existing session';
    return row;
   });
  }else result[k]=payload[k];
 }
 return result;
}
function safeEqual(a:string,b:string){
 const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);
 if(!x.length||!y.length||x.length!==y.length)return false;
 let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
const remoteConfig=()=>readRemoteConfig(key=>Deno.env.get(key));
const serverHeaders=(token:string,o:string,jobId?:string,lease?:string)=>({
 'Authorization':'Bearer '+token,'X-Organization-Id':o,'Content-Type':'application/json',
 ...(jobId?{'X-Scheduler-Job-Id':jobId}:{}),...(lease?{'X-Scheduler-Lease':lease}:{})
});
function admin(){
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!key)throw new Error('Durable storage is not configured');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
type Admin=ReturnType<typeof admin>;
function safeRPCError(message?:string){
 const known=['Draft changed or not editable','Request draft, revision or week mismatch','Invalid or oversized generation request','Two active generation jobs already exist','Automatic weekly generation is running; cancel or wait before generating manually','Forbidden'];
 return known.find(m=>message?.includes(m))??'Scheduler job store is unavailable';
}
async function dispatch(a:Admin,remote:RemoteConfig,o:string,jid:string){
 try{
  const {data:lease,error}=await a.rpc('cp_scheduler_claim',{o,jid});
  if(error||!lease)return;
  // Durable lease/request exists before sending anything to remote Python.
  // An interrupted/ambiguous fetch is not a failed job; polling after the
  // lease expires permits a bounded new attempt against the same request.
  const backend=await selectRemote(remote,lease.attempt??1);
  if(!backend)return; // Retry only after the authoritative lease expires.
  const r=await fetch(backend.url+'/v1/jobs',{method:'POST',
   headers:serverHeaders(remote.token,o,jid,lease.lease),body:JSON.stringify(cleanRequest(lease.request,true)),
   redirect:'error',signal:AbortSignal.timeout(105000)});
  if([401,403,404,413,422].includes(r.status)){
   const failure=r.status===413?'Request exceeds the staging worker limit; narrow the generation scope':
    r.status===422?'Scheduler rejected request fields; check master data and scope':'Scheduler authentication or endpoint is misconfigured';
   await a.rpc('cp_scheduler_worker_update',{o,jid,lease:lease.lease,phase:'error',pct:100,payload:null,failure});
  }
  // Other HTTP statuses may represent cold start, busy or transient server
  // issues. The persisted request survives and can be retried by a future poll.
 }catch{/* No unsafe retry or credential logging. Lease expiry allows recovery. */}
}
async function stopRemote(a:Admin,remote:RemoteConfig,o:string,jid:string){
 try{
  const {data:lease,error}=await a.rpc('cp_scheduler_cancel_lease',{o,jid});
  // Cancellation is already durable. Target every configured worker with the
  // same job/lease since the availability choice may have changed since dispatch.
  // An unrelated worker returns 404; it cannot cancel a different lease.
  if(!error&&uuid(lease))await Promise.allSettled(remote.backends.map(backend=>fetch(backend.url+'/v1/jobs/'+jid,{method:'DELETE',
   headers:serverHeaders(remote.token,o,jid,lease),redirect:'error',signal:AbortSignal.timeout(10000)})));
 }catch{/* Database cancellation is already authoritative. */}
}
async function background(p:Promise<unknown>){
 const runtime=(globalThis as any).EdgeRuntime;
 // Hosted Supabase waitUntil is the cold-start-safe async path; a local
 // development runtime without it keeps the request open until dispatch.
 if(runtime?.waitUntil)runtime.waitUntil(p);
 else await p;
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const declared=Number(req.headers.get('Content-Length')??0);
  if(declared>4100000)return reply({error:'Request too large'},413);
  const raw=await req.text();
  if(new TextEncoder().encode(raw).byteLength>4100000)return reply({error:'Request too large'},413);
  let input:any;try{input=JSON.parse(raw)}catch{return reply({error:'Invalid JSON'},400)}
  const {organizationId:o,action,payload,jobId:jid}=input??{};
  // V8 weekly automation uses a separate tenant/week queue, selected by the database.
  // No caller-supplied organization, engine, or scheduler payload is trusted.
  if(action==='v8AutomationTick'){
   const secret=Deno.env.get('SCHEDULER_AUTOMATION_CRON_SECRET')??'';
   if(secret.length<32||!safeEqual(req.headers.get('X-Automation-Token')??'',secret))return reply({error:'Forbidden'},403);
   const a=admin();const {data,error}=await a.rpc('cp_v8_weekly_tick',{which_engine:'python'});
   if(error||!Array.isArray(data))return reply({error:'V8 automatic queue unavailable'},503);
   const remote=remoteConfig();
   if(!remote)return reply({error:'Python scheduler unavailable; choose Logic engine or configure worker'},503);
   const due=data.filter(j=>uuid(j.organizationId)&&uuid(j.id)).slice(0,8);
   await background(Promise.all(due.map(j=>dispatch(a,remote,j.organizationId,j.id))));
   return reply({dispatched:due.length},202);
  }
  // Dedicated cron-only action; no caller-supplied tenant or payload is trusted.
  if(action==='automationTick'){
   const secret=Deno.env.get('SCHEDULER_AUTOMATION_CRON_SECRET')??'';
   if(secret.length<32||!safeEqual(req.headers.get('X-Automation-Token')??'',secret))return reply({error:'Forbidden'},403);
   const remote=remoteConfig();
   if(!remote)return reply({error:'Scheduler service is not configured'},503);
   const a=admin();const {data,error}=await a.rpc('cp_automation_tick');
   if(error||!Array.isArray(data))return reply({error:'Automation queue unavailable'},503);
   const due=data.filter(j=>uuid(j.organizationId)&&uuid(j.id)).slice(0,8);
   await background(Promise.all(due.map(j=>dispatch(a,remote,j.organizationId,j.id))));
   return reply({dispatched:due.length},202);
  }
  if(!uuid(o))return reply({error:'Invalid organization'},400);

  // Worker callback uses the independent scheduler token and lease, not a user
  // JWT and never a Supabase service role exported to the remote service.
  if(action==='workerUpdate'){
   const token=Deno.env.get('SCHEDULER_INTERNAL_TOKEN')??'';
   if(token.length<32||!safeEqual(req.headers.get('X-Scheduler-Token')??'',token))return reply({error:'Forbidden'},403);
   if(!uuid(jid)||!uuid(input.lease)||!['running','optimal','feasible','infeasible','timeout','cancelled','error'].includes(input.status))
    return reply({error:'Invalid worker update'},400);
   const progress=Number(input.progress??0);
   if(!Number.isInteger(progress)||progress<0||progress>100)return reply({error:'Invalid progress'},400);
   const a=admin();
   const {data,error}=await a.rpc('cp_scheduler_worker_update',{o,jid,lease:input.lease,phase:input.status,
    pct:progress,payload:input.result??null,failure:typeof input.error==='string'?input.error.slice(0,500):null});
   if(error)return reply({error:'Worker update rejected'},409);
   return reply({accepted:data===true});
  }

  const remote=remoteConfig();
  // All browser actions validate a real Supabase Auth JWT and editor scope.
  const auth=req.headers.get('Authorization')??'';
  if(!auth.startsWith('Bearer '))return reply({error:'Authentication required'},401);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,
   {global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await db.auth.getUser(auth.slice(7));
  if(error||!user)return reply({error:'Authentication required'},401);
  const p=await db.rpc('cp_editor',{o});if(p.error||!p.data)return reply({error:'Forbidden'},403);

  if(action==='health')return reply(await schedulerHealth(remote));

  if(action==='validate'){
   if(!remote)return reply({error:'Scheduler service is not configured'},503);
   let clean:any;try{clean=cleanRequest(payload,true)}catch{return reply({error:'Invalid scheduler payload'},400)}
   const body=JSON.stringify(clean);
   if(new TextEncoder().encode(body).byteLength>1000000)return reply({error:'Request too large; narrow scope'},413);
   try{
    const backend=await selectRemote(remote);
    if(!backend)return reply({error:'Configured scheduler workers are unavailable; retry shortly'},503);
    const r=await fetch(backend.url+'/v1/validate',{method:'POST',headers:serverHeaders(remote.token,o),body,
     redirect:'error',signal:AbortSignal.timeout(105000)});
    if(!r.ok)return reply({error:r.status===422?'Scheduler rejected validation fields':'Scheduler unavailable or warming up; retry shortly'},r.status===422?422:503);
    const v=await r.json();if(!Array.isArray(v?.conflicts))return reply({error:'Invalid scheduler response'},502);
    return reply({conflicts:v.conflicts});
   }catch{return reply({error:'Scheduler unavailable or warming up; retry shortly. No changes applied.'},503)}
  }

  if(action==='generate'){
   if(!remote)return reply({error:'Scheduler service is not configured'},503);
   let clean:any;try{clean=cleanRequest(payload,false);if(clean.clientRequestId!=null&&!uuid(clean.clientRequestId))throw Error('Invalid correlation ID')}catch{return reply({error:'Invalid scheduler payload'},400)}
   if(!uuid(clean.draftId)||!Number.isInteger(clean.revision)||clean.revision<0||typeof clean.weekStart!=='string')
    return reply({error:'A draft ID, week and current revision are required for durable generation'},400);
   if(new TextEncoder().encode(JSON.stringify(clean)).byteLength>1000000)return reply({error:'Request too large; narrow scope'},413);
   const a=admin(); // only after verified editor scope; fail closed if durable storage missing.
   const {data:job,error}=await db.rpc('cp_scheduler_create',{o,v:clean.draftId,expected:clean.revision,payload:clean});
   if(error||!job)return reply({error:safeRPCError(error?.message)},409);
   if(active(job)&&(!job.retryAt||Date.parse(job.retryAt)<=Date.now()))await background(dispatch(a,remote,o,job.id));
   return reply(job,202);
  }

  if(action==='list'){
   const v=payload?.draftId??null;if(v!==null&&!uuid(v))return reply({error:'Invalid draft'},400);
   const {data,error}=await db.rpc('cp_scheduler_list',{o,v});if(error)return reply({error:'Job list unavailable'},503);
   return reply(data);
  }

  if(action==='status'||action==='cancel'){
   if(!uuid(jid))return reply({error:'Invalid job ID'},400);
   const {data:job,error}=await db.rpc(action==='status'?'cp_scheduler_status':'cp_scheduler_cancel',{o,jid});
   if(error)return reply({error:'Job store unavailable'},503);
   if(!job)return reply({error:'Job not found'},404);
   // Status remains readable even if the remote is unconfigured/unreachable.
   if(remote&&action==='status'&&active(job)&&(!job.retryAt||Date.parse(job.retryAt)<=Date.now()))await background(dispatch(admin(),remote,o,jid));
   if(remote&&action==='cancel'&&job.status==='cancelled')await background(stopRemote(admin(),remote,o,jid));
   return reply(job);
  }
  return reply({error:'Unknown action'},400);
 }catch{return reply({error:'Scheduler gateway unavailable; no draft changes were applied'},503)}
});
