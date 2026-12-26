import {useEffect,useRef,useState} from 'react';
import {BellRing,Check,Clock3,Info,RefreshCw,ShieldCheck,Smartphone,WifiOff} from 'lucide-react';
import {PanelHeader,Pill} from './secondary-ui';
import {disablePush,enablePush,pushBrowser,pushServer,readPushDevice,type PushDeviceInfo} from './pushClient';
import './push-device.css';

export default function PushDevicePanel({o,report}:{o:string;report:(s:string)=>void}){
 const [info,setInfo]=useState<PushDeviceInfo|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[minutes,setMinutes]=useState(15),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 const scope=useRef({org:o,request:0,active:true});
 async function load(){
  const request=++scope.current.request,org=o;
  setLoading(true);
  try{const next=await readPushDevice(org);if(scope.current.active&&scope.current.org===org&&scope.current.request===request){setInfo(next);setMinutes(next.status?.leadMinutes??15)}}
  catch{if(scope.current.active&&scope.current.org===org&&scope.current.request===request){setInfo(null);setMessage('Unable to check this device. Try refreshing its status.');setFailed(true)}}
  finally{if(scope.current.active&&scope.current.org===org&&scope.current.request===request)setLoading(false)}
 }
 useEffect(()=>{scope.current={org:o,request:scope.current.request+1,active:true};setInfo(null);setBusy('');setMessage('');setFailed(false);setMinutes(15);void load();return()=>{scope.current.active=false;scope.current.request++}},[o]);
 const current=()=>scope.current.active&&scope.current.org===o;
 const setResult=(text:string,error=false)=>{if(current()){setMessage(text);setFailed(error);if(!error)report(text)}};
 const linked=!!(info?.status?.enabled&&info.subscribed);
 const eligible=info?.status?.eligible===true;
 const configured=!!(info?.config?.configured&&info.config.publicKey);
 const staleKey=info?.applicationKey==='mismatch';
 const operational=linked&&eligible&&configured&&!staleKey&&info?.workerReady&&info.permission==='granted';
 const validMinutes=Number.isInteger(minutes)&&minutes>=5&&minutes<=60;
 const workerCanEnable=!!(info?.workerReady||(!info?.registrationFound&&import.meta.env.PROD));
 const canEnable=!!(!loading&&!busy&&info?.support.supported&&eligible&&configured&&workerCanEnable&&!staleKey&&info.permission!=='denied'&&validMinutes);
 const canDisable=!!(!loading&&!busy&&info?.subscribed&&info.status?.enabled);
 const canRemove=!!(!loading&&!busy&&info?.subscribed&&info.status?.enabled===false&&info.status.deviceLinked===false);
 const changed=minutes!==info?.status?.leadMinutes;
 // Call enablePush directly in this click handler; don't await status first or
 // notification permission can lose the transient user activation.
 async function enable(){
  if(!canEnable||!info?.config?.publicKey)return;
  setBusy('enable');setMessage('');setFailed(false);
  try{const status=await enablePush(o,info.config.publicKey,minutes,pushBrowser,pushServer,current);if(!current())return;if(status.enabled===true){setInfo(x=>x?{...x,status,subscribed:true,permission:'granted',workerReady:true}:x);setResult(linked?'Reminder time was saved for this browser.':'Class reminders were enabled on this browser.');}else setResult('The server did not confirm this browser was linked.',true);await load()}
  catch(e){if(current()){setResult(e instanceof Error?e.message:'Unable to enable reminders.',true);await load()}}
  finally{if(current())setBusy('')}
 }
 async function disable(){
  if(!canDisable)return;setBusy('disable');setMessage('');setFailed(false);
  try{const result=await disablePush(o);if(!current())return;setInfo(x=>x?{...x,status:result.status}:x);setResult(result.warning||'Class reminders were disabled for this workspace on this browser.',!!result.warning);await load()}
  catch(e){if(current()){setResult(e instanceof Error?e.message:'Unable to disable reminders.',true);await load()}}
  finally{if(current())setBusy('')}
 }
 async function removeLocal(){
  if(!canRemove)return;setBusy('remove');setMessage('');setFailed(false);
  try{const reg=await pushBrowser.registration(false);const sub=await reg?.pushManager.getSubscription();if(!sub||await sub.unsubscribe())setResult('The unlinked local browser device was removed.');else setResult('The browser did not confirm device removal.',true);if(current())await load()}
  catch{if(current())setResult('The browser could not remove its local device.',true)}
  finally{if(current())setBusy('')}
 }
 const label=loading?'Checking…':!info?'Unavailable':!info.support.supported?'Unsupported':info.permission==='denied'?'Blocked':staleKey?'Key changed':operational?'Linked on this device':linked?'Consent saved':info.subscribed?'Not linked here':'Not enabled';
 const tone=operational?'mint':info?.permission==='denied'||staleKey?'peach':'neutral';
 const deliveryState=loading?'Checking…':configured?'Keys configured':info?.config?.state==='disabled'?'Paused by administrator':info?.config?.state==='invalid-credentials'||info?.config?.state==='invalid-vapid-keypair'?'Needs configuration':'Unavailable';
 return <section className="sec-panel push-device-panel" aria-label="Web push reminder settings">
  <PanelHeader title="Class reminders on this device" description="Opt in to browser push for your own published teaching sessions." icon={BellRing} actions={<Pill tone={tone}>{label}</Pill>}/>
  <div className="push-device-intro"><span className="push-device-icon"><Smartphone size={24}/></span><div><strong>Remember the next class, even with the tab closed.</strong><p>Supported devices may receive a reminder before your published class while delivery is configured. Your browser decides whether notifications can appear.</p></div></div>
  {!loading&&info&&!info.support.supported&&<div className="sec-callout" role="status"><WifiOff size={18}/><p>{info.support.reason}</p></div>}
  {!loading&&info?.permission==='denied'&&<div className="sec-callout" role="status"><Info size={18}/><p>Notifications are blocked in this browser. Change notification permissions in site settings and refresh the status. We will not prompt again automatically.</p></div>}
  {!loading&&info?.status&&!eligible&&<div className="sec-callout"><Info size={18}/><p>Personal class reminders are available only to an account linked to an active teacher record. Your regular organisation inbox is still available.</p></div>}
  {!loading&&info&&!configured&&<div className="sec-callout"><ShieldCheck size={18}/><p>{info.config?.state==='disabled'?'Browser push is disabled by the administrator. Your in-app inbox still works.':info.config?.state==='invalid-vapid-keypair'?'The configured reminder key pair is invalid or does not match. Ask your administrator to correct the key pair.':info.config?.state==='invalid-credentials'?'The reminder service has incomplete or invalid settings. Ask your administrator to check its credentials.':'The reminder delivery service could not be verified. Retry, or ask an administrator to configure the push service.'} New opt-in is unavailable until the service is verified.</p></div>}
  {!loading&&info?.support.supported&&info.registrationFound&&!info.workerReady&&<div className="sec-callout"><Info size={18}/><p>The app worker needs to be updated or activated. Reload the latest production app and close other ChronoPlan tabs if an update is waiting.</p></div>}
  {!loading&&info?.support.supported&&!info.registrationFound&&<div className="sec-callout"><Info size={18}/><p>The app worker has not been registered on this device yet. Reopen the secure production app and refresh its status.</p></div>}
  {!loading&&staleKey&&<div className="sec-callout" role="status"><Info size={18}/><p>This browser is subscribed to an older reminder key. Disable reminders in every linked workspace (or sign out to detach this device), then enable the device again with the current key. No permission prompt is needed while this mismatch remains.</p></div>}
  {info?.error&&<p className="message error" role="alert">{info.error}</p>}
  <div className="push-device-facts">
   <div><small>Browser permission</small><strong>{info?info.permission==='default'?'Not asked':info.permission==='granted'?'Allowed':info.permission==='denied'?'Blocked':'Unsupported':'—'}</strong></div>
   <div><small>Workspace reminder devices</small><strong>{info?.status?.deviceCount??'—'}</strong></div>
   <div><small>Delivery configuration</small><strong>{deliveryState}</strong></div>
   <div><small>App worker</small><strong>{!info?'—':info.workerReady?'Ready':info.registrationFound?'Needs activation/update':'Not registered'}</strong></div>
   <div><small>Browser subscription key</small><strong>{!info?'—':info.applicationKey==='match'?'Matches service':info.applicationKey==='mismatch'?'Older key':info.applicationKey==='unknown'?'Could not verify':'No subscription'}</strong></div>
   <div><small>Provider delivery</small><strong>Not verified here</strong></div>
  </div>
  {eligible&&<div className="push-device-controls"><label>Remind me this many minutes beforehand <input type="number" min={5} max={60} step={1} disabled={loading||!!busy} value={Number.isFinite(minutes)?minutes:''} onChange={e=>setMinutes(e.target.value===''?NaN:Number(e.target.value))} aria-label="Reminder lead minutes"/></label><small><Clock3 size={14}/> 5 to 60 minutes before a published class.</small></div>}
  {eligible&&!validMinutes&&<p className="error">Enter a whole number between 5 and 60 minutes.</p>}
  {message&&<p role={failed?'alert':'status'} className={'message '+(failed?'error':'success')}>{message}</p>}
  <div className="sec-actions push-device-actions">
   {eligible&&(!linked||changed)&&<button type="button" disabled={!canEnable} onClick={()=>void enable()}>{linked?<Check size={17}/>:<BellRing size={17}/>} {busy==='enable'?'Working…':linked?'Save reminder time':'Enable class reminders'}</button>}
   {linked&&<button type="button" className="secondary" disabled={!canDisable} onClick={()=>void disable()}>{busy==='disable'?'Working…':'Disable for this workspace'}</button>}
   {canRemove&&<button type="button" className="secondary" onClick={()=>void removeLocal()}>Remove unlinked browser device</button>}
   <button className="secondary" type="button" disabled={loading||!!busy} onClick={()=>void load()}><RefreshCw size={16}/> {loading?'Checking…':'Refresh device status'}</button>
  </div>
  <div className="push-device-privacy"><ShieldCheck size={17}/><p>Permission is requested only when you choose Enable. Reminders contain a generic upcoming-class time rather than private timetable details. Signing out detaches this browser’s reminder subscription; other devices are unaffected. Configured keys and consent do not prove cron is active or that the provider displayed a reminder. Your organisation inbox is separate from browser push.</p></div>
 </section>
}
