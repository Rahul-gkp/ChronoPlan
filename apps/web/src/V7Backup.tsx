import {useEffect,useRef,useState} from 'react';
import {Archive,CalendarClock,DatabaseBackup,Download,FileUp,RefreshCw,ShieldCheck,TriangleAlert} from 'lucide-react';
import {rpc,type Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {ARCHIVE_MAX_BYTES,assertRestorable,decodeArchive,downloadArchive,type AcademicArchive} from './v7BackupHistory';
import {PanelHeader,Pill,SectionHero,formatInstant} from './secondary-ui';
import './v7-backup-history.css';

type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
type RestoreResponse={valid:boolean;draftId:string|null;sessionCount:number;revision:number};
export default function V7Backup({o,m,refresh,report,role}:Props){
 const [archive,setArchive]=useState<AcademicArchive|null>(null),[selected,setSelected]=useState(''),[verified,setVerified]=useState(''),[busy,setBusy]=useState(''),[err,setErr]=useState(''),[done,setDone]=useState('');
 const stamp=useRef(0),fileRef=useRef<HTMLInputElement>(null);
 const owner=role==='owner';
 useEffect(()=>{stamp.current++;setArchive(null);setSelected('');setVerified('');setBusy('');setErr('');setDone('');if(fileRef.current)fileRef.current.value='';return()=>{stamp.current++}},[o,owner]);
 if(!owner)return <div className="card">Only the organisation owner can access academic backup and recovery.</div>;
 const v=archive?.versions.find(x=>x.id===selected);
 async function exportNow(){
  if(busy)return;const req=stamp.current;setBusy('export');setErr('');
  try{const data=await rpc<AcademicArchive>('cp_v7_backup_export',{o});if(req!==stamp.current)return;downloadArchive(data);report('Private academic archive downloaded. Keep it in secure storage.')}
  catch(e){if(req===stamp.current)setErr(e instanceof Error?e.message:String(e))}finally{if(req===stamp.current)setBusy('')}
 }
 async function readFile(file:File|null){
  if(busy)return;const req=++stamp.current;setBusy('read');setArchive(null);setSelected('');setVerified('');setErr('');setDone('');
  try{if(!file)return;if(file.size>ARCHIVE_MAX_BYTES)throw Error('File exceeds the 20 MB archive limit.');const parsed=decodeArchive(await file.text(),o);
   if(req!==stamp.current)return;if(parsed.timezone!==m.timezone)throw Error('Archive timezone differs from current settings. Restore requires the same organisation timezone.');setArchive(parsed);
  }catch(e){if(req===stamp.current)setErr(e instanceof Error?e.message:String(e))}finally{if(req===stamp.current)setBusy('')}
 }
 async function restore(preview:boolean){
  if(!archive||!v||busy||(!preview&&verified!==v.id))return;
  if(!preview&&!confirm('Create a separate draft for '+v.weekStart+' with '+v.entries.length+' archived sessions? No other timetable or master records will be overwritten.'))return;
  const req=stamp.current;setBusy(preview?'preview':'restore');setErr('');setDone('');if(preview)setVerified('');
  try{assertRestorable(v);const result=await rpc<RestoreResponse>('cp_v7_backup_restore',{o,origin:archive.organizationId,format_version:archive.schemaVersion,w:v.weekStart,entries:v.entries,preview});
   if(req!==stamp.current)return;if(!result.valid||result.sessionCount!==v.entries.length)throw Error('Unexpected restore response. Check the server status before proceeding.');
   if(preview){setVerified(v.id);setDone('Server preview passed. No timetable changes were made.');return}
   setVerified('');setDone('Recovered '+result.sessionCount+' sessions into new draft '+result.draftId?.slice(0,8)+' for week '+v.weekStart+'.');
   try{await refresh()}catch{report('Draft recovered. Refresh workspace to see it.');return}report('New draft created; open Timetable Studio for '+v.weekStart+'.')
  }catch(e){if(req===stamp.current){setVerified('');setErr(e instanceof Error?e.message:String(e))}}finally{if(req===stamp.current)setBusy('')}
 }
 return <section className="cp-secondary v7-backup">
  <SectionHero eyebrow="Owner controls" title="Academic backup & recovery" description="Download a private logical archive and recover selected archived schedules into validated, new drafts." icon={DatabaseBackup}/>
  <div className="sec-panel"><PanelHeader title="Download academic archive" description="Server-generated snapshot of all saved timetable versions and allowed academic master fields for this organisation." icon={Download}/>
   <div className="sec-callout"><ShieldCheck size={18}/><p>Keep the JSON in secure private storage. It deliberately excludes teacher phone/email fields, account memberships, tokens, passwords, credentials, actual-status logs and audit logs. Names and class details are still private.</p></div>
   <div className="sec-actions" style={{marginTop:12}}><button disabled={!!busy} onClick={()=>void exportNow()}><Download size={16}/> {busy==='export'?'Preparing archive…':'Download timestamped JSON'}</button></div>
  </div>
  <div className="sec-panel"><PanelHeader title="Recover a schedule" description="Upload an archive from this same organisation, choose one timetable version, run server preview, then create a new draft." icon={FileUp}/>
   <label className="v7-file-label">Academic archive (.json, max 20 MB)<input ref={fileRef} type="file" accept=".json,application/json" disabled={!!busy} onChange={e=>void readFile(e.target.files?.[0]??null)}/></label>
   {archive&&<><div className="sec-actions" style={{marginTop:12}}><Pill tone="mint">{archive.versions.length} saved versions</Pill><Pill tone="neutral">Archive: {formatInstant(archive.createdAt,m.timezone)}</Pill></div>
   <label className="v7-restore-select">Version to recover<select value={selected} disabled={!!busy} onChange={e=>{setSelected(e.target.value);setVerified('');setErr('');setDone('')}}><option value="">Select a timetable version</option>{archive.versions.map(x=><option key={x.id} value={x.id}>{x.weekStart} · {x.state.replaceAll('_',' ')} · {x.entries.length} sessions · r{x.revision} · {x.id.slice(0,8)}</option>)}</select></label>
   {v&&<p>{v.entries.length} sessions · Original week {v.weekStart} · Existing resource IDs are checked against the current master data. Completed sessions are recovered as planned; cancelled plans remain cancelled. Locks are preserved.</p>}
   <div className="sec-actions"><button className="secondary" disabled={!v||!!busy} onClick={()=>void restore(true)}>{busy==='preview'?'Validating…':'Preview & validate'}</button><button disabled={!v||verified!==v.id||!!busy} onClick={()=>void restore(false)}>{busy==='restore'?'Recovering…':'Create recovered draft'}</button></div>
   </>}
   {err&&<p role="alert" className="error">{err}</p>}{done&&<p role="status" className="message">{done}</p>}
  </div>
  <AutoBackupPanel key={o} o={o} timezone={m.timezone} report={report} onRecovery={data=>{setArchive(data);setSelected('');setVerified('');setErr('');setDone('Saved snapshot opened. Select a version to recover.');if(fileRef.current)fileRef.current.value=''}} disabled={!!busy}/>
  <div className="sec-panel"><PanelHeader title="Project disaster recovery" description="The academic archive is not a full database backup." icon={Archive}/><div className="sec-callout"><TriangleAlert size={18}/><p>Master data is included for reference only; it is not automatically overwritten. Configure and test your project’s database backup and permitted private storage separately. See the included V7 backup and history deployment guide for operator-managed recurring backups and recovery instructions.</p></div></div>
 </section>;
}

type BackupSetting={enabled:boolean;cadence:'daily'|'weekly';weekday:number;hour:number;nextRunAt:string|null;lastRunAt:string|null;lastStatus:'idle'|'saved'|'error'};
type Snapshot={id:string;createdAt:string;byteCount:number;versionCount:number};
function AutoBackupPanel({o,timezone,report,onRecovery,disabled}:{o:string;timezone:string;report:(s:string)=>void;onRecovery:(a:AcademicArchive)=>void;disabled:boolean}){
 const [saved,setSaved]=useState<BackupSetting|null>(null),[enabled,setEnabled]=useState(false),[cadence,setCadence]=useState<'daily'|'weekly'>('weekly'),[day,setDay]=useState(7),[hour,setHour]=useState(2),[snapshots,setSnapshots]=useState<Snapshot[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[err,setErr]=useState(''),[reload,setReload]=useState(0);
 const epoch=useRef(0);
 useEffect(()=>{const current=++epoch.current;setLoading(true);setErr('');setSaved(null);setSnapshots([]);
  void Promise.all([rpc<BackupSetting>('cp_v7_backup_settings',{o}),rpc<Snapshot[]>('cp_v7_backup_list',{o})]).then(([cfg,list])=>{if(current!==epoch.current)return;setSaved(cfg);setEnabled(cfg.enabled);setCadence(cfg.cadence);setDay(cfg.weekday);setHour(cfg.hour);setSnapshots(list)}).catch(e=>{if(current===epoch.current)setErr(e instanceof Error?e.message:String(e))}).finally(()=>{if(current===epoch.current)setLoading(false)});
  return()=>{epoch.current++};
 },[o,reload]);
 async function configure(){
  if(!saved||busy||disabled)return;
  if(enabled&&!saved.enabled&&!confirm('Enable recurring academic snapshots in this same Supabase project? A configured administrator cron must run the backup tick. Keep at most 3 copies (up to 10 MB each). These are not disaster backups.'))return;
  if(!enabled&&saved.enabled&&!confirm('Stop future automatic snapshots? Existing retained snapshots will remain available.'))return;
  const current=epoch.current;setBusy('save');setErr('');
  try{await rpc('cp_v7_backup_configure',{o,on_off:enabled,cad:cadence,d:day,h:hour});if(current===epoch.current){report(enabled?'Automatic academic backup configured. Confirm database cron is active.':'Automatic academic backup disabled.');setReload(n=>n+1)}}
  catch(e){if(current===epoch.current)setErr(e instanceof Error?e.message:String(e))}finally{if(current===epoch.current)setBusy('')}
 }
 async function get(s:Snapshot,recover:boolean){
  if(busy||disabled)return;const current=epoch.current;setBusy(s.id);setErr('');
  try{const j=await rpc<AcademicArchive>('cp_v7_backup_get',{o,sid:s.id});if(current!==epoch.current)return;
   if(recover){const a=decodeArchive(JSON.stringify(j),o);if(a.timezone!==timezone)throw Error('Snapshot timezone differs from current settings.');onRecovery(a);report('Snapshot opened for recovery. Select its version above.')}
   else{downloadArchive(j);report('Private snapshot downloaded.')}
  }catch(e){if(current===epoch.current)setErr(e instanceof Error?e.message:String(e))}finally{if(current===epoch.current)setBusy('')}
 }
 const changed=saved&&(enabled!==saved.enabled||cadence!==saved.cadence||day!==saved.weekday||hour!==saved.hour);
 const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
 return <div className="sec-panel"><PanelHeader title="Automatic academic snapshots" description="Optional local-to-project copies. Disabled by default; independent private storage remains necessary for disaster recovery." icon={CalendarClock} actions={<button className="secondary" disabled={loading||!!busy||disabled} onClick={()=>setReload(n=>n+1)}><RefreshCw size={16}/> Refresh</button>}/>
 {loading?<p role="status">Loading backup settings…</p>:saved&&<>
  <label className="sec-switch"><input type="checkbox" checked={enabled} disabled={!!busy||disabled} onChange={e=>setEnabled(e.target.checked)}/><span><strong>Enable recurring snapshots</strong><small>Project administrator must configure the Supabase Cron tick. No cron job is created automatically.</small></span></label>
  <div className="v7-history-selects" style={{marginTop:12}}><label>Cadence<select value={cadence} disabled={!!busy||disabled} onChange={e=>setCadence(e.target.value as 'daily'|'weekly')}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>{cadence==='weekly'&&<label>Day<select value={day} disabled={!!busy||disabled} onChange={e=>setDay(+e.target.value)}>{days.map((d,i)=><option value={i+1} key={d}>{d}</option>)}</select></label>}<label>Local hour ({timezone})<select value={hour} disabled={!!busy||disabled} onChange={e=>setHour(+e.target.value)}>{Array.from({length:24},(_,i)=><option key={i} value={i}>{String(i).padStart(2,'0')}:00</option>)}</select></label></div>
  <div className="sec-actions"><button disabled={!changed||!!busy||disabled} onClick={()=>void configure()}>{busy==='save'?'Saving…':'Save backup settings'}</button><Pill tone={saved.enabled?'mint':'neutral'}>{saved.enabled?'Enabled':'Disabled'}</Pill></div>
  <dl className="sec-details"><div><dt>Next due (cron required)</dt><dd>{saved.nextRunAt?formatInstant(saved.nextRunAt,timezone):'Not scheduled'}</dd></div><div><dt>Last attempt</dt><dd>{saved.lastRunAt?formatInstant(saved.lastRunAt,timezone):'No attempt yet'}</dd></div><div><dt>Last result</dt><dd><Pill tone={saved.lastStatus==='saved'?'mint':saved.lastStatus==='error'?'rose':'neutral'}>{saved.lastStatus==='saved'?'Saved':saved.lastStatus==='error'?'Failed; older copies kept':'Not run yet'}</Pill></dd></div></dl>
  <h3>Retained snapshots ({snapshots.length}/3)</h3>{!snapshots.length?<p>No automatic snapshots saved yet.</p>:<div className="sec-link-list">{snapshots.map(s=><article key={s.id} className="sec-link-row"><div className="sec-link-top"><div><strong>{formatInstant(s.createdAt,timezone)}</strong><small>{s.versionCount} saved versions · {(s.byteCount/1_000_000).toFixed(2)} MB</small></div></div><div className="sec-actions"><button className="secondary" disabled={!!busy||disabled} onClick={()=>void get(s,false)}><Download size={15}/> Download</button><button className="secondary" disabled={!!busy||disabled} onClick={()=>void get(s,true)}>Open for recovery</button></div></article>)}</div>}
 </>}{err&&<p role="alert" className="error">{err}</p>}
 <div className="sec-callout"><ShieldCheck size={17}/><p>After a successful new copy, older snapshots are pruned to three. A failed copy retains every prior snapshot. Keep an independent copy outside Supabase; the same-project snapshots cannot recover the loss of this database.</p></div></div>
}
