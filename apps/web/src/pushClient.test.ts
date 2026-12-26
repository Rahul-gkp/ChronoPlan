import {describe,it,expect,vi} from 'vitest';
import {decodeVapidKey,detachPushOnSignOut,disablePush,enablePush,readPushDevice,supportCheck,type PushBrowser,type PushServer,type PushStatus} from './pushClient';
const point=new Uint8Array(65);point[0]=4;for(let i=1;i<65;i++)point[i]=i;
const key=Buffer.from(point).toString('base64url');
const status=(p:Partial<PushStatus>={}):PushStatus=>({enabled:true,deviceCount:1,leadMinutes:15,eligible:true,deviceLinked:true,...p});
function fixture(opts:{permission?:NotificationPermission;request?:NotificationPermission;existing?:boolean;supported?:boolean;serverStatus?:PushStatus}={}){
 const unsubscribeDevice=vi.fn(async()=>true);
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/fictional',options:{applicationServerKey:point.buffer},toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/fictional',keys:{p256dh:'fictional-public',auth:'fictional-auth'}}),unsubscribe:unsubscribeDevice} as unknown as PushSubscription;
 const getSubscription=vi.fn(async()=>opts.existing?sub:null),subscribeDevice=vi.fn(async()=>sub);
 const reg={scope:'https://example.test/ChronoPlan/',pushManager:{getSubscription,subscribe:subscribeDevice},active:{},waiting:null} as unknown as ServiceWorkerRegistration;
 const requestPermission=vi.fn(async()=>opts.request??'granted' as NotificationPermission),registration=vi.fn(async()=>reg),workerReady=vi.fn(async()=>true);
 const browser:PushBrowser={support:()=>({supported:opts.supported??true,reason:'Browser unsupported'}),permission:()=>opts.permission??'default',requestPermission,registration,workerReady};
 const server:PushServer={config:vi.fn(async()=>({configured:true,publicKey:key})),status:vi.fn(async()=>opts.serverStatus??status()),subscribe:vi.fn(async()=>status()),unsubscribe:vi.fn(async()=>status({enabled:false,deviceLinked:false})),detach:vi.fn(async()=>true)};
 return {sub,browser,server,requestPermission,registration,workerReady,subscribeDevice,unsubscribeDevice,getSubscription};
}
describe('web push device boundaries',()=>{
 it('requires HTTPS and browser APIs without requesting permission',async()=>{
  expect(supportCheck({isSecureContext:false},true,true,true).supported).toBe(false);
  expect(supportCheck({isSecureContext:true},true,false,true).supported).toBe(false);
  const f=fixture({supported:false});
  const info=await readPushDevice('org',f.browser,f.server);
  expect(info.support.supported).toBe(false);expect(f.server.status).toHaveBeenCalledWith('org',null);expect(f.requestPermission).not.toHaveBeenCalled();
  await expect(enablePush('org',key,15,f.browser,f.server)).rejects.toThrow('unsupported');
  expect(f.requestPermission).not.toHaveBeenCalled();
 });
 it('rejects malformed VAPID key before prompting',async()=>{
  const f=fixture();expect(decodeVapidKey(key)).toHaveLength(65);
  await expect(enablePush('org','not-a-point',15,f.browser,f.server)).rejects.toThrow('invalid public key');expect(f.requestPermission).not.toHaveBeenCalled();
 });
 it.each(['denied','default'] as NotificationPermission[])('never subscribes after %s permission response',async request=>{
  const f=fixture({request});await expect(enablePush('org',key,15,f.browser,f.server)).rejects.toThrow();
  expect(f.requestPermission).toHaveBeenCalledTimes(1);expect(f.registration).not.toHaveBeenCalled();expect(f.server.subscribe).not.toHaveBeenCalled();
 });
 it('does not prompt again when already blocked by the browser',async()=>{
  const f=fixture({permission:'denied'});await expect(enablePush('org',key,15,f.browser,f.server)).rejects.toThrow('blocked');expect(f.requestPermission).not.toHaveBeenCalled();
 });
 it('subscribes only on explicit enable and sends the signed-in scoped device to the RPC adapter',async()=>{
  const f=fixture();const result=await enablePush('org',key,25,f.browser,f.server);
  expect(result.enabled).toBe(true);expect(f.requestPermission).toHaveBeenCalledTimes(1);
  expect(f.subscribeDevice).toHaveBeenCalledWith({userVisibleOnly:true,applicationServerKey:point});
  expect(f.server.subscribe).toHaveBeenCalledWith('org',{endpoint:f.sub.endpoint,p256dh:'fictional-public',auth_key:'fictional-auth'},25);
 });
 it('uses an existing device for lead-time update without prompting or double subscribe',async()=>{
  const f=fixture({permission:'granted',existing:true});
  await enablePush('org',key,45,f.browser,f.server);
  expect(f.requestPermission).not.toHaveBeenCalled();expect(f.subscribeDevice).not.toHaveBeenCalled();expect(f.server.subscribe).toHaveBeenCalledWith('org',expect.objectContaining({endpoint:f.sub.endpoint}),45);
 });
 it('rolls back only a newly-created browser subscription if server enabling fails',async()=>{
  const f=fixture({permission:'granted'});vi.mocked(f.server.subscribe).mockRejectedValue(Error('denied'));
  await expect(enablePush('org',key,15,f.browser,f.server)).rejects.toThrow('denied');expect(f.unsubscribeDevice).toHaveBeenCalledTimes(1);
  const g=fixture({permission:'granted',existing:true});vi.mocked(g.server.subscribe).mockRejectedValue(Error('forbidden'));
  await expect(enablePush('org',key,15,g.browser,g.server)).rejects.toThrow('forbidden');expect(g.unsubscribeDevice).not.toHaveBeenCalled();
 });
 it('preserves browser subscription for another workspace, otherwise unsubscribes last device',async()=>{
  const f=fixture({existing:true,permission:'granted'});vi.mocked(f.server.unsubscribe).mockResolvedValue(status({enabled:false,deviceLinked:true}));
  expect((await disablePush('org',f.browser,f.server)).status.enabled).toBe(false);expect(f.unsubscribeDevice).not.toHaveBeenCalled();
  vi.mocked(f.server.unsubscribe).mockResolvedValue(status({enabled:false,deviceLinked:false}));
  expect((await disablePush('org',f.browser,f.server)).status.deviceLinked).toBe(false);expect(f.unsubscribeDevice).toHaveBeenCalledTimes(1);
 });
 it('does not remove local subscription if the scoped server revocation fails',async()=>{
  const f=fixture({existing:true});vi.mocked(f.server.unsubscribe).mockRejectedValue(Error('not authorized'));
  await expect(disablePush('org',f.browser,f.server)).rejects.toThrow('not authorized');expect(f.unsubscribeDevice).not.toHaveBeenCalled();
 });
 it('checks existing local endpoint and server status without asking for permission',async()=>{
  const f=fixture({existing:true,permission:'granted'});const info=await readPushDevice('org',f.browser,f.server);
  expect(info.subscribed).toBe(true);expect(info.status?.enabled).toBe(true);expect(f.server.status).toHaveBeenCalledWith('org',f.sub.endpoint);expect(f.requestPermission).not.toHaveBeenCalled();
 });
 it('distinguishes stale application-key subscriptions without prompting or mutating',async()=>{
  const f=fixture({existing:true,permission:'granted'});
  expect((await readPushDevice('org',f.browser,f.server)).applicationKey).toBe('match');
  const changed=new Uint8Array(point);changed[1]^=1;
  const rotated=Buffer.from(changed).toString('base64url');
  vi.mocked(f.server.config).mockResolvedValue({configured:true,publicKey:rotated,state:'ready'});
  const info=await readPushDevice('org',f.browser,f.server);
  expect(info.applicationKey).toBe('mismatch');expect(info.status?.enabled).toBe(true);
  expect(f.requestPermission).not.toHaveBeenCalled();expect(f.server.subscribe).not.toHaveBeenCalled();
 });
 it('blocks invalid public config and distinguishes a failed server check from disabled service',async()=>{
  const f=fixture({existing:true,permission:'granted'});
  vi.mocked(f.server.config).mockResolvedValue({configured:true,publicKey:'malformed',state:'ready'});
  const invalid=await readPushDevice('org',f.browser,f.server);
  expect(invalid.config).toEqual({configured:false,publicKey:null,state:'invalid-vapid-keypair'});
  expect(invalid.applicationKey).toBe('unknown');
  vi.mocked(f.server.config).mockResolvedValue({configured:false,publicKey:null,state:'disabled'});
  const disabled=await readPushDevice('org',f.browser,f.server);
  expect(disabled.config?.state).toBe('disabled');expect(disabled.error).toBe('');
  vi.mocked(f.server.config).mockRejectedValue(Error('network'));
  const unavailable=await readPushDevice('org',f.browser,f.server);
  expect(unavailable.config).toBeNull();expect(unavailable.error).toContain('could not be checked');
  expect(f.requestPermission).not.toHaveBeenCalled();expect(f.server.subscribe).not.toHaveBeenCalled();
 });
 it('does not bind a device if the workspace changed while permission was open',async()=>{
  const f=fixture();await expect(enablePush('org',key,15,f.browser,f.server,()=>false)).rejects.toThrow('workspace changed');
  expect(f.registration).not.toHaveBeenCalled();expect(f.server.subscribe).not.toHaveBeenCalled();
 });
 it('rolls back a newly-created browser device if the workspace changes before server registration',async()=>{
  const f=fixture({permission:'granted'});let active=true;f.subscribeDevice.mockImplementationOnce(async()=>{active=false;return f.sub});
  await expect(enablePush('org',key,15,f.browser,f.server,()=>active)).rejects.toThrow('workspace changed');expect(f.unsubscribeDevice).toHaveBeenCalledTimes(1);expect(f.server.subscribe).not.toHaveBeenCalled();
 });
 it('sign-out cancels a pending notification permission grant before device creation',async()=>{
  const f=fixture();let grant!:(permission:NotificationPermission)=>void;
  f.requestPermission.mockImplementationOnce(()=>new Promise<NotificationPermission>(r=>{grant=r}));
  const pending=enablePush('org',key,15,f.browser,f.server);
  await detachPushOnSignOut(f.browser,f.server);
  grant('granted');await expect(pending).rejects.toThrow('workspace changed');
  expect(f.subscribeDevice).not.toHaveBeenCalled();expect(f.server.subscribe).not.toHaveBeenCalled();
 });
 it('detaches server device on explicit sign-out, and revokes browser even if RPC fails',async()=>{
  const f=fixture({existing:true});vi.mocked(f.server.detach).mockRejectedValue(Error('network'));
  expect(await detachPushOnSignOut(f.browser,f.server)).toBe('');expect(f.server.detach).toHaveBeenCalledWith(f.sub.endpoint);expect(f.unsubscribeDevice).toHaveBeenCalledTimes(1);
 });
});
