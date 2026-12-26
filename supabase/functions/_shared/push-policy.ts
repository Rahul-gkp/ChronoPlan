/** Pure policy functions used by the browser-config and service-only worker.
 * External Web Push endpoints are capability URLs, never logged or returned
 * to users. Restrict the dispatcher to known browser delivery providers.
 */
import {createECDH} from 'node:crypto';
import {Buffer} from 'node:buffer';
export type EnvReader=(key:string)=>string|undefined;
export type PushConfig={publicKey:string;privateKey:string;subject:string;cronSecret:string};
const endpointPattern=/^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[^#\s\x00-\x1f\x7f]+$/;
export function browserEndpointAllowed(endpoint:unknown):endpoint is string {
 if(typeof endpoint!=='string'||new TextEncoder().encode(endpoint).length>2048||endpoint.includes('\\')||!endpointPattern.test(endpoint))return false;
 try {
  const parsed=new URL(endpoint);
  return parsed.protocol==='https:'&&!parsed.username&&!parsed.password&&!parsed.port&&!parsed.hash;
 }catch{return false}
}
export type PushConfigState='disabled'|'invalid-credentials'|'invalid-vapid-keypair'|'ready';
export type PushConfigInspection={state:PushConfigState;config:PushConfig|null};
/** Configuration checks must not send anything or claim a provider job.
 * Shape alone is insufficient: the configured private key must derive exactly
 * the public point the browser binds to its subscription. */
export function inspectPushConfig(env:EnvReader):PushConfigInspection {
 if(env('CHRONOPLAN_PUSH_ENABLED')!=='true')return {state:'disabled',config:null};
 const publicKey=env('CHRONOPLAN_VAPID_PUBLIC_KEY')??'',privateKey=env('CHRONOPLAN_VAPID_PRIVATE_KEY')??'',subject=env('CHRONOPLAN_VAPID_SUBJECT')??'',cronSecret=env('CHRONOPLAN_PUSH_CRON_SECRET')??'';
 if(!/^B[A-Za-z0-9_-]{86}$/.test(publicKey)||!/^[A-Za-z0-9_-]{43}$/.test(privateKey)||cronSecret.length<32||cronSecret.length>256||/\s/.test(cronSecret))return {state:'invalid-credentials',config:null};
 try {
  const u=new URL(subject);
  if((u.protocol!=='mailto:'&&u.protocol!=='https:')||(u.protocol==='mailto:'&&!u.pathname.includes('@'))||(u.protocol==='https:'&&!u.hostname)||u.username||u.password)return {state:'invalid-credentials',config:null};
 }catch{return {state:'invalid-credentials',config:null}}
 try {
  const key=createECDH('prime256v1');
  key.setPrivateKey(Buffer.from(privateKey,'base64url'));
  if(key.getPublicKey('base64url','uncompressed')!==publicKey)return {state:'invalid-vapid-keypair',config:null};
 }catch{return {state:'invalid-vapid-keypair',config:null}}
 return {state:'ready',config:{publicKey,privateKey,subject,cronSecret}};
}
export function readPushConfig(env:EnvReader):PushConfig|null {
 return inspectPushConfig(env).config;
}
export function dispatchAuthorized(provided:string|null,expected:string|undefined):boolean {
 if(!provided||!expected||expected.length<32||provided.length>512)return false;
 const a=new TextEncoder().encode(provided),b=new TextEncoder().encode(expected);
 let delta=a.length^b.length;
 for(let i=0;i<Math.max(a.length,b.length);i++)delta|=(a[i]??0)^(b[i]??0);
 return delta===0;
}
export type DeliveryOutcome='sent'|'retry'|'expired'|'discard'|'failed';
/** Provider redirects must never be followed. 404/410 means the subscription
 * no longer exists; temporary rate limits and server failures are retried.
 */
export function classifyPushStatus(status:number):DeliveryOutcome {
 if(status>=200&&status<300)return 'sent';
 if(status===404||status===410)return 'expired';
 if(status===408||status===425||status===429||status>=500)return 'retry';
 return 'failed';
}
export function boundedTtl(expiresAt:string,now=Date.now()):number{
 const delta=Math.floor((Date.parse(expiresAt)-now)/1000);
 return Math.max(0,Math.min(900,Number.isFinite(delta)?delta:0));
}

/** Network boundary: accepts only our provider capability URLs and encrypted
 * bytes. Inject fetch in tests so neither a key nor an external notification
 * is ever needed to verify redirect, endpoint or status behavior.
 */
export async function deliverEncrypted(endpoint:string,headers:HeadersInit,body:Uint8Array|undefined,fetcher:typeof fetch=fetch):Promise<DeliveryOutcome>{
 if(!browserEndpointAllowed(endpoint))return 'discard';
 const controller=new AbortController();const deadline=setTimeout(()=>controller.abort(),12000);
 try{
  const safeHeaders=new Headers(headers);
  // Fetch computes the exact encrypted payload length itself.
  safeHeaders.delete('Content-Length');
  // Copy to a plain ArrayBuffer, avoiding SharedArrayBuffer-backed views.
  const wireBody=body===undefined?undefined:new Uint8Array(body).buffer;
  const response=await fetcher(endpoint,{method:'POST',headers:safeHeaders,body:wireBody,redirect:'manual',signal:controller.signal});
  const outcome=classifyPushStatus(response.status);
  try{await response.body?.cancel()}catch{/* the response body is never logged */}
  return outcome;
 }catch{return 'retry'}finally{clearTimeout(deadline)}
}
