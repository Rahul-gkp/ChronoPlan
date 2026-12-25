/** Small dependency-free client using actual Supabase Auth, PostgREST and Edge HTTP APIs. */
export class SupabaseSession {
 constructor(config,fetcher=globalThis.fetch){this.config=config;this.fetcher=fetcher;this.token=null;this.user=null}
 async request(path,{method='GET',body,anonymous=false,prefer}={}){
  if(typeof path!=='string'||!/^\/(auth\/v1\/|rest\/v1\/|functions\/v1\/)/.test(path))throw new Error('Invalid Supabase API route');
  const headers={apikey:this.config.key,Accept:'application/json'};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(prefer)headers.Prefer=prefer;
  if(!anonymous&&this.token)headers.Authorization='Bearer '+this.token;
  else if(!this.config.key.startsWith('sb_publishable_'))headers.Authorization='Bearer '+this.config.key;
  let r,raw;
  try{r=await this.fetcher(this.config.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});raw=await r.text()}
  catch{throw new Error('Supabase request failed before a confirmed response. No automatic write retry.')}
  let data=null;
  if(raw){try{data=JSON.parse(raw)}catch{if(!r.ok)data={};else throw new Error('Successful Supabase response was not JSON')}}
  return {ok:r.ok,status:r.status,data};
 }
 // Errors deliberately never include response body, JWT, key, password or email.
 expect(result,label){
  if(!result.ok)throw new Error(label+' failed (HTTP '+result.status+')');
  return result.data;
 }
 async signin(account){
  const auth=this.expect(await this.request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:account.email,password:account.password},anonymous:true}),'Test account sign-in');
  if(!auth?.access_token||!auth?.user?.id)throw new Error('Auth response missing access token or user identifier');
  this.token=auth.access_token;
  const me=this.expect(await this.request('/auth/v1/user'),'Verify signed-in account');
  if(me?.id!==auth.user.id||String(me?.email??'').toLowerCase()!==account.email)throw new Error('Signed-in account identity mismatch');
  this.user=me.id;return this.user;
 }
 rpcRaw(name,args){return this.request('/rest/v1/rpc/'+name,{method:'POST',body:args})}
 async rpc(name,args){return this.expect(await this.rpcRaw(name,args),name)}
 selectRaw(table,criteria={},limit=1000){
  const params=new URLSearchParams({select:'*',limit:String(limit)});
  for(const [k,v] of Object.entries(criteria))params.set(k,'eq.'+String(v));
  return this.request('/rest/v1/'+table+'?'+params.toString());
 }
 async select(table,criteria={},limit=1000){return this.expect(await this.selectRaw(table,criteria,limit),'Read '+table)}
 async insert(table,records){return this.expect(await this.request('/rest/v1/'+table,{method:'POST',body:records,prefer:'return=minimal'}),'Insert '+table)}
 patchRaw(table,filters,data){
  const params=new URLSearchParams();
  for(const [k,v] of Object.entries(filters))params.set(k,'eq.'+String(v));
  if(!params.size)throw new Error('Unscoped patch forbidden');
  return this.request('/rest/v1/'+table+'?'+params.toString(),{method:'PATCH',body:data,prefer:'return=representation'});
 }
 edgeRaw(organizationId,action,payload,jobId){return this.request('/functions/v1/scheduler-proxy',{method:'POST',body:{organizationId,action,payload,jobId}})}
 async edge(organizationId,action,payload,jobId){return this.expect(await this.edgeRaw(organizationId,action,payload,jobId),'Scheduler '+action)}
}
