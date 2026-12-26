import {useEffect,useRef,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {rpc} from './api';
import {formatTime,isoDay} from './studioUtils';

type Engine='python'|'logic';
type Settings={enabled:boolean;engine:Engine;weekday:number;hour:number;minute:number;timezone:string;nextRunAt?:string|null};
type WeeklyRun={id:string;weekStart:string;engine:Engine;state:string;draftId?:string|null;message?:string|null;entryCount?:number|null;unmetCount?:number|null;jobStatus?:string|null};
type Overview={settings:Settings;legacyEnabled:boolean;runs:WeeklyRun[]};
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const engineLabel=(engine:Engine)=>engine==='logic'?'Logic · Supabase native':'Main · OR-Tools CP-SAT';

export default function V8WeeklyAutomation({o,timezone,refresh,report,onOpenDraft,onSettingsChanged}:{o:string;timezone:string;refresh:()=>Promise<void>;report:(message:string)=>void;onOpenDraft:(id:string)=>void;onSettingsChanged:()=>Promise<void>}){
 const [overview,setOverview]=useState<Overview|null>(null),[settings,setSettings]=useState<Settings|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const scope=useRef(0);const activeOrg=useRef(o);activeOrg.current=o;
 async function load(){const key=++scope.current;setBusy(true);setError('');try{
  const data=await rpc<Overview>('cp_v8_weekly_overview',{o});
  if(key===scope.current&&activeOrg.current===o){setOverview(data);setSettings(data.settings)}
 }catch(e){if(key===scope.current)setError(String(e))}finally{if(key===scope.current)setBusy(false)}}
 useEffect(()=>{setOverview(null);setSettings(null);void load();return()=>{scope.current++}},[o]);
 async function action(fn:()=>Promise<void>){const key=++scope.current;setBusy(true);setError('');try{
  await fn();if(activeOrg.current===o&&key===scope.current)await load();
 }catch(e){if(activeOrg.current===o&&key===scope.current)setError(String(e))}
 finally{if(activeOrg.current===o&&key===scope.current)setBusy(false)}}
 const tzSupported=!!settings&&(()=>{try{new Intl.DateTimeFormat('en',{timeZone:settings.timezone});return true}catch{return false}})();
 return <section className="v8-weekly" aria-label="Automatic weekly drafts">
  <div className="automation-heading"><div><h3>Automatic weekly drafts</h3><p>Choose when to generate next week's timetable from current verified requirements. Existing timetables are never overwritten. Every result remains a draft until the manager reviews and publishes.</p></div><button className="secondary" type="button" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/> Refresh weekly status</button></div>
  {error&&<p role="alert" className="error">{error}</p>}
  {overview?.legacyEnabled&&<p role="status">Your previous weekly schedule is enabled. Enabling this V8 schedule replaces the older weekly trigger without changing previous drafts or leave proposals.</p>}
  {settings&&<><div className="v8-weekly-config">
   <label className="automation-checkbox"><input type="checkbox" checked={settings.enabled} disabled={busy} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable automatic next-week drafts</label>
   <label>Scheduling engine<select value={settings.engine} disabled={busy} onChange={e=>setSettings({...settings,engine:e.target.value as Engine})}><option value="logic">Logic — Supabase native</option><option value="python">Main — OR-Tools CP-SAT</option></select></label>
   <label>Weekday<select disabled={busy} value={settings.weekday} onChange={e=>setSettings({...settings,weekday:Number(e.target.value)})}>{days.map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label>
   <label>Time<input aria-label="Weekly generation time" type="time" disabled={busy} value={String(settings.hour).padStart(2,'0')+':'+String(settings.minute).padStart(2,'0')} onChange={e=>{const match=/^(\d\d):(\d\d)$/.exec(e.target.value);if(match)setSettings({...settings,hour:Number(match[1]),minute:Number(match[2])})}}/></label>
   <label>Trigger timezone<input disabled={busy} value={settings.timezone} placeholder={timezone} list="weekly-zone-suggestions" maxLength={100} onChange={e=>setSettings({...settings,timezone:e.target.value})}/><datalist id="weekly-zone-suggestions">{[...new Set([timezone,'Asia/Kolkata','Asia/Dubai','Europe/London','UTC'])].map(t=><option key={t} value={t}/>)}</datalist></label>
   <button type="button" disabled={busy||!tzSupported} onClick={()=>void action(async()=>{
    if(settings.enabled&&overview?.legacyEnabled&&!confirm('Replace legacy weekly generation with this single V8 schedule? Existing proposals remain available.'))return;
    await rpc('cp_v8_set_weekly',{o,enabled_arg:settings.enabled,engine_arg:settings.engine,d:settings.weekday,h:settings.hour,mi:settings.minute,tz:settings.timezone});
    if(activeOrg.current===o){await onSettingsChanged();report('Weekly schedule saved. Automatic dispatch requires the configured server cron.')}
   })}>Save weekly schedule</button>
  </div>
  {!tzSupported&&<p role="alert">Enter a valid IANA timezone, such as Asia/Kolkata.</p>}
  {overview?.settings.enabled&&overview.settings.nextRunAt&&<p>Next trigger: <strong>{isoDay(overview.settings.nextRunAt,overview.settings.timezone)} · {formatTime(overview.settings.nextRunAt,overview.settings.timezone)}</strong> ({overview.settings.timezone}) · {engineLabel(overview.settings.engine)}</p>}
  <p className="automation-small">The selected engine must be installed and its secure server cron enabled by the administrator. Logic does not require Railway; Main uses the Python scheduler. Only one weekly engine is selected per organisation. Changing the setting affects future runs; cancel a queued run below to stop it. The timetable week uses the organisation timezone ({timezone}).</p>
  </>}
  <h4>Automatic draft history</h4>
  {overview?.runs.length===0&&<p>No V8 automatic drafts yet.</p>}
  <div className="automation-run-list">{overview?.runs.map(r=><article key={r.id}><div><strong>Week of {r.weekStart}</strong><small>{engineLabel(r.engine)} · {r.state==='ready'?'Draft ready for manager review':r.state}{r.jobStatus&&r.state==='queued'?' · '+r.jobStatus:''}</small>{r.entryCount!=null&&<small>{r.entryCount} scheduled sessions · {r.unmetCount??0} unmet lectures</small>}{r.message&&<small>{r.message}</small>}</div>
  <div className="toolbar">{r.draftId&&<button className="secondary" disabled={busy} type="button" onClick={()=>void action(async()=>{await refresh();if(activeOrg.current===o)onOpenDraft(r.draftId!)})}>{r.state==='ready'?'Review draft':'Open draft'}</button>}
  {['pending','queued'].includes(r.state)&&<button className="secondary" disabled={busy} type="button" onClick={()=>{if(confirm('Cancel automatic generation? Any existing draft remains intact.'))void action(async()=>{await rpc('cp_v8_weekly_cancel',{o,rid:r.id});if(activeOrg.current===o)report('Automatic generation cancelled.')})}}>Cancel run</button>}</div></article>)}</div>
 </section>
}
