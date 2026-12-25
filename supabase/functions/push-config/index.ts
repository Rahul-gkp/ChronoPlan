import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {readPushConfig} from '../_shared/push-policy.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const auth=req.headers.get('Authorization')??'';
  if(!auth.startsWith('Bearer '))return reply({error:'Authentication required'},401);
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
  if(!url||!anon)return reply({configured:false,publicKey:null});
  const db=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await db.auth.getUser();
  if(error||!user)return reply({error:'Authentication required'},401);
  const keys=readPushConfig(k=>Deno.env.get(k));
  return reply({configured:!!keys,publicKey:keys?.publicKey??null});
 }catch{return reply({configured:false,publicKey:null})}
});
