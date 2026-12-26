import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {handleTeacherAccess} from './handler.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!key)return reply({error:'Teacher account service unavailable'},503);
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const result=await handleTeacherAccess(req,{
   verify:async(token)=>{const {data,error}=await admin.auth.getUser(token);return error?null:data.user?.id??null},
   check:async(args)=>{const {error}=await admin.rpc('cp_managed_teacher_check',args);return !error},
   create:async(email,password,metadata)=>{const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:metadata});return error?null:data.user?.id??null},
   commit:async(args)=>{const {error}=await admin.rpc('cp_managed_teacher_commit',args);return !error},
   quarantine:async(uid)=>{await admin.auth.admin.updateUserById(uid,{ban_duration:'876000h'})}
  });
  return reply(result.body,result.status);
 }catch{return reply({error:'Teacher account setup could not be completed. Refresh the teacher list before retrying.'},503)}
});
