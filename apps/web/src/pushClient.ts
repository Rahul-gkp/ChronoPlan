/** Browser web push is opt-in, bound to the signed-in user and this app scope.
 * No private VAPID key or subscription secrets are written to client storage. */
import {db,rpc} from './api';
import {APP_BASE_PATH,pathInApp} from './runtimePaths';

export type PushConfigState='disabled'|'invalid-credentials'|'invalid-vapid-keypair'|'ready';
export type PushConfig={configured:boolean;publicKey:string|null;state?:PushConfigState};
export type PushStatus={enabled:boolean;deviceCount:number;leadMinutes:number;eligible:boolean;deviceLinked?:boolean};
type Sub=Pick<PushSubscription,'endpoint'|'toJSON'|'options'|'unsubscribe'>;
type Registration=Pick<ServiceWorkerRegistration,'scope'|'pushManager'|'active'|'waiting'>;
export type PushSupport={supported:boolean;reason:string};
export interface PushBrowser {
 support():PushSupport;
 permission():NotificationPermission|'unsupported';
 requestPermission():Promise<NotificationPermission>;
 registration(install:boolean):Promise<Registration|null>;
 workerReady(reg:Registration):Promise<boolean>;
}
export interface PushServer {
 config():Promise<PushConfig>;
 status(o:string,endpoint:string|null):Promise<PushStatus>;
 subscribe(o:string,subscription:{endpoint:string;p256dh:string;auth_key:string},minutes:number):Promise<PushStatus>;
 unsubscribe(o:string,endpoint:string):Promise<PushStatus>;
 detach(endpoint:string):Promise<boolean>;
}
export const pushServer:PushServer={
 async config(){if(!db)throw Error('Configure Supabase');const {data,error}=await db.functions.invoke('push-config',{body:{}});if(error)throw Error('Reminder delivery configuration could not be loaded.');return data as PushConfig},
 status:(o,endpoint)=>rpc<PushStatus>('cp_push_status',{o,endpoint}),
 subscribe:(o,subscription,minutes)=>rpc<PushStatus>('cp_push_subscribe',{o,...subscription,minutes}),
 unsubscribe:(o,endpoint)=>rpc<PushStatus>('cp_push_unsubscribe',{o,endpoint}),
 detach:endpoint=>rpc<boolean>('cp_push_detach_device',{endpoint})
};
export function supportCheck(win:Pick<Window,'isSecureContext'>|undefined,sw:boolean,push:boolean,notification:boolean):PushSupport{
 if(!win||!win.isSecureContext)return {supported:false,reason:'Web push needs a secure HTTPS connection (or localhost).'};
 if(!sw||!push||!notification)return {supported:false,reason:'This browser does not support web push here. On iPhone or iPad, open the installed Home Screen app in a supported version.'};
 return {supported:true,reason:''};
}
function timeout<T>(task:Promise<T>,ms:number,message:string):Promise<T>{
 let timer:ReturnType<typeof setTimeout>;
 return Promise.race([task,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer));
}
function scopedRegistration(reg:Registration|null|undefined):reg is Registration{
 if(!reg||typeof window==='undefined')return false;
 try{const u=new URL(reg.scope);return u.origin===window.location.origin&&u.pathname===APP_BASE_PATH}catch{return false}
}
export const pushBrowser:PushBrowser={
 support:()=>supportCheck(typeof window==='undefined'?undefined:window,typeof navigator!=='undefined'&&'serviceWorker' in navigator,typeof PushManager!=='undefined',typeof Notification!=='undefined'),
 permission:()=>typeof Notification==='undefined'?'unsupported':Notification.permission,
 requestPermission:()=>Notification.requestPermission(),
 async registration(install){
  if(typeof navigator==='undefined'||!('serviceWorker' in navigator))return null;
  const root=new URL(APP_BASE_PATH,window.location.origin).href;
  let reg=await navigator.serviceWorker.getRegistration(root);
  // Never use a worker registered by a different GitHub Pages project/root app.
  if(!scopedRegistration(reg)&&install&&import.meta.env.PROD)reg=await navigator.serviceWorker.register(pathInApp('sw.js'),{scope:APP_BASE_PATH});
  if(!scopedRegistration(reg))return null;
  if(!reg.active&&install){
   const ready=await timeout(navigator.serviceWorker.ready,6000,'The app worker is still starting. Retry when the app finishes loading.');
   if(scopedRegistration(ready))reg=ready;
  }
  return scopedRegistration(reg)?reg:null;
 },
 async workerReady(reg){
  if(!reg.active||typeof MessageChannel==='undefined')return false;
  const channel=new MessageChannel();
  try{
   return await timeout(new Promise<boolean>((resolve,reject)=>{
    channel.port1.onmessage=e=>resolve(e.data?.webPush===true);
    channel.port1.onmessageerror=()=>reject(Error('The app worker did not respond.'));
    reg.active!.postMessage({type:'CP_PUSH_CAPABILITIES'},[channel.port2]);
   }),1200,'The app worker needs updating.').catch(()=>false)
  }finally{channel.port1.close()}
 }
};

/** VAPID application-server key is an uncompressed P-256 public point. */
export function decodeVapidKey(value:string):Uint8Array<ArrayBuffer>{
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]+={0,2}$/.test(value))throw Error('The reminder service has an invalid public key.');
 try{
  const raw=value.replace(/=+$/,'').replace(/-/g,'+').replace(/_/g,'/');
  const decoded=atob(raw+'='.repeat((4-raw.length%4)%4));
  const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0));
  if(bytes.length!==65||bytes[0]!==4)throw Error('Invalid P-256 VAPID public key.');
  return bytes;
 }catch{throw Error('The reminder service has an invalid public key.')}
}
export function subscriptionPayload(sub:Sub){
 const data=sub.toJSON(),endpoint=sub.endpoint;
 if(!endpoint||!data.keys?.p256dh||!data.keys?.auth)throw Error('The browser returned an incomplete notification subscription.');
 try{const u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password)throw Error()}catch{throw Error('The browser returned an invalid notification endpoint.')}
 return {endpoint,p256dh:data.keys.p256dh,auth_key:data.keys.auth};
}
function sameKey(current:ArrayBuffer|null|undefined,key:Uint8Array){
 if(!current)return true; // Some browsers do not expose options.applicationServerKey.
 const bytes=new Uint8Array(current);
 return bytes.length===key.length&&bytes.every((b,i)=>b===key[i]);
}
export type ApplicationKeyState='not-subscribed'|'unknown'|'match'|'mismatch';
export type PushDeviceInfo={support:PushSupport;permission:NotificationPermission|'unsupported';config:PushConfig|null;status:PushStatus|null;subscribed:boolean;workerReady:boolean;registrationFound:boolean;applicationKey:ApplicationKeyState;error:string};
export async function readPushDevice(o:string,browser=pushBrowser,server=pushServer):Promise<PushDeviceInfo>{
 const info:PushDeviceInfo={support:browser.support(),permission:browser.permission(),config:null,status:null,subscribed:false,workerReady:false,registrationFound:false,applicationKey:'not-subscribed',error:''};
 let subscription:Sub|null=null;
 if(info.support.supported){
  try{
   const reg=await browser.registration(false);info.registrationFound=!!reg;
   if(reg?.active){subscription=await reg.pushManager.getSubscription();info.subscribed=!!subscription;info.workerReady=await browser.workerReady(reg)}
  }catch{info.error='Could not check this browser’s notification device. Retry.';}
 }
 const [conf,status]=await Promise.allSettled([server.config(),server.status(o,subscription?.endpoint??null)]);
 if(conf.status==='fulfilled')info.config=conf.value;
 // Older gateways return only configured/publicKey. Verify that shape too.
 // Browser APIs do not always expose their subscription application key, so
 // explicitly show unknown rather than certifying that a device will deliver.
 if(subscription)info.applicationKey='unknown';
 if(info.config?.configured){
  try{
   if(!info.config.publicKey)throw Error('Missing public key');
   const publicKey=decodeVapidKey(info.config.publicKey);
   if(subscription?.options?.applicationServerKey)info.applicationKey=sameKey(subscription.options.applicationServerKey,publicKey)?'match':'mismatch';
  }catch{info.config={configured:false,publicKey:null,state:'invalid-vapid-keypair'}}
 }
 if(status.status==='fulfilled')info.status=status.value;
 if(conf.status==='rejected')info.error=info.error||'Reminder service configuration could not be checked. Try again.';
 if(status.status==='rejected')info.error=info.error||'Your workspace reminder status could not be checked. Try again.';
 return info;
}
let deviceActionEpoch=0;
export async function enablePush(o:string,publicKey:string,minutes:number,browser=pushBrowser,server=pushServer,stillActive=()=>true):Promise<PushStatus>{
 const epoch=deviceActionEpoch,active=()=>epoch===deviceActionEpoch&&stillActive();
 if(!browser.support().supported)throw Error(browser.support().reason);
 if(!Number.isInteger(minutes)||minutes<5||minutes>60)throw Error('Choose a reminder lead time from 5 to 60 minutes.');
 const key=decodeVapidKey(publicKey);
 // Request permission as the first asynchronous action after a user click.
 // Checking status or worker readiness first can lose the user gesture (Safari).
 const existingPermission=browser.permission();
 const permission=existingPermission==='default'?await browser.requestPermission():existingPermission;
 if(permission==='denied')throw Error('Notifications are blocked by your browser. Allow them in site settings before retrying.');
 if(permission!=='granted')throw Error('Notification permission was not granted. Nothing was subscribed.');
 if(!active())throw Error('The active workspace changed. Enable reminders again in the intended workspace.');
 const reg=await browser.registration(true);
 if(!reg||!reg.active)throw Error('The app worker is not available yet. Open the production app and retry.');
 if(!await browser.workerReady(reg))throw Error(reg.waiting?'An app update is waiting. Close other ChronoPlan tabs, reopen the app and retry.':'The app worker needs the latest ChronoPlan build. Reload the app and retry.');
 let sub=await reg.pushManager.getSubscription();let created=false;
 if(sub&&!sameKey(sub.options?.applicationServerKey,key))throw Error('This browser has an older reminder key. Disable this device first, then enable it again.');
 if(!active())throw Error('The active workspace changed. Enable reminders again in the intended workspace.');
 if(!sub){sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});created=true;}
 try{if(!active())throw Error('The active workspace changed. Enable reminders again in the intended workspace.');return await server.subscribe(o,subscriptionPayload(sub),minutes)}
 catch(e){
  // A failed/uncertain server registration must not report an active device.
  // Keep a pre-existing subscription because another workspace may still use it.
  if(created){try{await sub.unsubscribe()}catch{/* local state will be rechecked */}}
  throw e;
 }
}
export async function disablePush(o:string,browser=pushBrowser,server=pushServer):Promise<{status:PushStatus;warning:string}>{
 const reg=await browser.registration(false);const sub=await reg?.pushManager.getSubscription();
 if(!sub)throw Error('No browser notification subscription was found. There is nothing to remove from this device.');
 const status=await server.unsubscribe(o,sub.endpoint);
 // Preserve an origin-scoped browser subscription if another workspace still
 // has consent on this device. Only unsubscribe once no such consent remains.
 let warning='';
 if(status.deviceLinked===false){
  try{if(!await sub.unsubscribe())warning='Workspace reminders are disabled; the browser did not confirm local subscription removal.'}
  catch{warning='Workspace reminders are disabled; the browser did not confirm local subscription removal.'}
 }
 else if(status.deviceLinked===undefined)warning='Workspace reminders are disabled. Browser device linkage could not be verified.';
 return {status,warning};
}
/** Explicit sign-out stops this browser’s reminders across workspaces; closed tabs
 * can still receive them while the user remains signed in. Never trap a sign-out. */
export async function detachPushOnSignOut(browser=pushBrowser,server=pushServer):Promise<string>{
 deviceActionEpoch++; // invalidate any opt-in click still awaiting browser permission
 try{
  const reg=await timeout(browser.registration(false),2500,'Worker check timed out.');
  const sub=await timeout(reg?.pushManager.getSubscription()??Promise.resolve(null),2500,'Device check timed out.');
  if(!sub)return '';
  const [detached,unsubscribed]=await Promise.allSettled([
   timeout(server.detach(sub.endpoint),2500,'Device detach timed out.'),
   timeout(sub.unsubscribe(),2500,'Browser unsubscribe timed out.')
  ]);
  const removed=(detached.status==='fulfilled'&&detached.value)||(unsubscribed.status==='fulfilled'&&unsubscribed.value);
  return removed?'':'Reminder device removal could not be confirmed. Disable notifications in your browser site settings.';
 }catch{return 'Reminder device removal could not be confirmed. Disable notifications in your browser site settings.'}
}
