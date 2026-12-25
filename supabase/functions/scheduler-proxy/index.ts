import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const auth=req.headers.get('Authorization')??'';
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
  const {data:{user},error}=await db.auth.getUser();
  if(error||!user)return reply({error:'Authentication required'},401);
  const {organizationId,action,payload,jobId}=await req.json();
  if(typeof organizationId!=='string'||!/^[0-9a-f-]{36}$/i.test(organizationId))return reply({error:'Invalid organization'},400);
  const p=await db.rpc('cp_editor',{o:organizationId});
  if(p.error||!p.data)return reply({error:'Forbidden'},403);
  const url=Deno.env.get('SCHEDULER_URL'),token=Deno.env.get('SCHEDULER_INTERNAL_TOKEN');
  if(!url||!token)return reply({error:'Scheduler service is not configured'},503);
  const headers={'Authorization':'Bearer '+token,'X-Organization-Id':organizationId,'Content-Type':'application/json'};
  let path='/v1/jobs',method='POST',body:unknown=payload;
  if(action==='validate'){path='/v1/validate'}
  else if(action==='status'||action==='cancel'){
   if(typeof jobId!=='string'||!/^[0-9a-f-]{36}$/i.test(jobId))return reply({error:'Invalid job ID'},400);
   path+='/'+jobId;method=action==='status'?'GET':'DELETE';body=undefined;
  }else if(action!=='generate')return reply({error:'Unknown action'},400);
  const r=await fetch(url.replace(/\/$/,'')+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return new Response(await r.text(),{status:r.status,headers:{...cors,'Content-Type':'application/json'}});
 }catch{return reply({error:'Invalid request or scheduling service unavailable'},502)}
});
