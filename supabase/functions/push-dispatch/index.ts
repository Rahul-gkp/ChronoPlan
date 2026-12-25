import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import webpush from 'npm:web-push@3.6.7';
import {browserEndpointAllowed,boundedTtl,deliverEncrypted,dispatchAuthorized,readPushConfig,type DeliveryOutcome} from '../_shared/push-policy.ts';

type Claim={id:string;leaseToken:string};
type Reminder={endpoint:string;p256dh:string;auth:string;expiresAt:string;notification:{title:string;body:string;target:'teacher';tag:string}};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const now=()=>new Date().toISOString();

// Deploy with independent scoped secret authentication (no public browser
// access; no CORS; never pass a service key in the caller's request).
Deno.serve(async req=>{
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!dispatchAuthorized(req.headers.get('X-Chronoplan-Dispatch-Secret'),Deno.env.get('CHRONOPLAN_PUSH_CRON_SECRET')))return reply({error:'Forbidden'},403);
 const config=readPushConfig(k=>Deno.env.get(k));
 const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!config||!url||!service)return reply({configured:false,error:'Delivery is disabled'},503);
 try{
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const counts={queued:0,claimed:0,sent:0,retry:0,expired:0,discard:0,failed:0,unresolved:0};
  const queued=await db.rpc('cp_push_queue_due',{p_now:now()});
  if(queued.error)return reply({error:'Reminder queue unavailable'},502);
  counts.queued=Number(queued.data??0);
  const claim=await db.rpc('cp_push_claim_due',{p_limit:20,p_now:now()});
  if(claim.error)return reply({error:'Reminder claim unavailable'},502);
  const jobs=(Array.isArray(claim.data)?claim.data:[]) as Claim[];
  counts.claimed=jobs.length;
  async function finish(job:Claim,outcome:DeliveryOutcome){
   // Store category only. Do not log provider response, endpoint or keys.
   const r=await db.rpc('cp_push_finish',{j:job.id,lease:job.leaseToken,outcome,p_now:now()});
   if(r.error)counts.unresolved++;
   else if(r.data===true)counts[outcome]++;
   else counts.discard++;
  }
  async function deliver(job:Claim){
   try{
    // Re-validate consent and active publication as close to the actual send
    // as possible. Revocation removes the job; stale leases are rejected.
    const r=await db.rpc('cp_push_job_payload',{j:job.id,lease:job.leaseToken,p_now:now()});
    if(r.error){counts.unresolved++;return}
    const p=r.data as Reminder|null;
    if(!p||!browserEndpointAllowed(p.endpoint)||!p.notification||p.notification.target!=='teacher'){await finish(job,'discard');return}
    const ttl=boundedTtl(p.expiresAt);
    if(!ttl){await finish(job,'discard');return}
    let details;
    try{
     // Generate encrypted payload and VAPID headers locally. The library
     // does not make the request; fetch below explicitly refuses redirects.
     details=webpush.generateRequestDetails({endpoint:p.endpoint,keys:{p256dh:p.p256dh,auth:p.auth}},JSON.stringify(p.notification),{vapidDetails:{subject:config.subject,publicKey:config.publicKey,privateKey:config.privateKey},contentEncoding:'aes128gcm',TTL:ttl,urgency:'normal'});
    }catch{await finish(job,'failed');return}
    if(!browserEndpointAllowed(details.endpoint)||details.endpoint!==p.endpoint||details.method!=='POST'){await finish(job,'discard');return}
    const outcome=await deliverEncrypted(details.endpoint,details.headers as Record<string,string>,details.body?new Uint8Array(details.body):undefined);
    await finish(job,outcome);
   }catch{counts.unresolved++}
  }
  // Limit concurrency and per-invocation work. A later cron tick can recover
  // an unacknowledged lease; stable notification tags suppress visible repeats.
  for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(deliver));
  return reply({configured:true,...counts});
 }catch{return reply({error:'Reminder dispatch unavailable'},502)}
});
