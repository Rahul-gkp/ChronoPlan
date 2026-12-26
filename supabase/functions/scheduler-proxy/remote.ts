/** The browser cannot choose an outbound URL or supply a worker credential.
 * Both destinations are exclusively operator-managed Edge secrets.
 * Health checks send no credentials and redirects are always rejected.
 */
export type BackendId='primary'|'fallback';
export type Backend={id:BackendId;url:string};
export type RemoteConfig={token:string;preferred:BackendId;backends:Backend[]};
export type HealthState='ready'|'not_ready'|'unavailable'|'not_configured';
export type BackendHealth={id:BackendId;state:HealthState};

const devHosts=['127.0.0.1','localhost','host.docker.internal','scheduler'];
function endpoint(raw:string|undefined,allowDev:boolean){
 if(!raw)return null;
 let u:URL;try{u=new URL(raw)}catch{return null}
 if(u.username||u.password||u.search||u.hash||u.pathname!=='/')return null;
 if(allowDev&&u.protocol==='http:'&&devHosts.includes(u.hostname))return u.origin;
 // Production destinations must be DNS hostnames operated/trusted by the
 // platform administrator. Reject numeric IPs, internal host aliases and
 // custom ports. URL canonicalization catches alternative IPv4 notations.
 const host=u.hostname.toLowerCase();
 if(u.protocol!=='https:'||u.port||!host.includes('.')||host.endsWith('.')||
   /^[0-9.]+$/.test(host)||host.includes(':')||
   host==='localhost'||devHosts.includes(host)||/\.(localhost|local|internal|lan|home|onion)$/i.test(host)||
   !/^[a-z0-9.-]+$/.test(host))return null;
 return u.origin;
}
export function readRemoteConfig(get:(key:string)=>string|undefined):RemoteConfig|null{
 const token=get('SCHEDULER_INTERNAL_TOKEN');
 if(!token||token.length<32)return null;
 const primary=endpoint(get('SCHEDULER_URL'),get('SCHEDULER_ALLOW_LOCAL_HTTP')==='true');
 const fallback=endpoint(get('SCHEDULER_FALLBACK_URL'),false);
 const preferred=get('SCHEDULER_PREFERRED_BACKEND')==='fallback'?'fallback':'primary';
 const backends:Backend[]=[];
 if(primary)backends.push({id:'primary',url:primary});
 if(fallback&&fallback!==primary)backends.push({id:'fallback',url:fallback});
 backends.sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred));
 return backends.length?{token,preferred,backends}:null;
}
async function readSmallJson(response:Response){
 if(!response.body)return null;
 const reader=response.body.getReader();
 const decoder=new TextDecoder();
 let size=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>8192){await reader.cancel();return null}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  return JSON.parse(text);
 }finally{reader.releaseLock()}
}
async function probe(backend:Backend):Promise<BackendHealth>{
 try{
  const response=await fetch(backend.url+'/health',{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok){await response.body?.cancel();return {id:backend.id,state:'unavailable'}}
  const health=await readSmallJson(response);
  return {id:backend.id,state:health?.status==='ok'&&health?.engine==='OR-Tools CP-SAT'&&
   health?.mode==='durable'&&health?.durableConfigured===true?'ready':'not_ready'};
 }catch{return {id:backend.id,state:'unavailable'}}
}
/** Backward compatible when only one backend is configured: don't add a probe
 * or shorten the original cold-start timeout. With failover configured, probe
 * in preference order before sending exactly one leased generation request.
 * Never retry an ambiguous write against a second worker under the same lease.
 */
export async function selectRemote(config:RemoteConfig,attempt=1):Promise<Backend|null>{
 if(config.backends.length===1)return config.backends[0];
 // A newly issued lease can safely try the other host after a failed or
 // ambiguous previous attempt. The expired lease cannot authorize a callback.
 const order=attempt%2===0?[...config.backends].reverse():config.backends;
 for(const backend of order)if((await probe(backend)).state==='ready')return backend;
 return null;
}
/** Explicit, on-demand health diagnostic: checking may wake a sleeping worker.
 * No URL, token, response contents or infrastructure identifiers are returned.
 */
export async function schedulerHealth(config:RemoteConfig|null){
 const configured=config?await Promise.all(config.backends.map(probe)):[];
 const backends:BackendHealth[]=(['primary','fallback'] as BackendId[]).map(id=>
  configured.find(v=>v.id===id)??{id,state:'not_configured'});
 return {preferred:config?.preferred??'primary',
  selected:configured.find(v=>v.state==='ready')?.id??null,
  backends,checkedAt:new Date().toISOString()};
}
