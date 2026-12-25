import {useEffect,useState} from 'react';
import {CopyPlus,Archive,FileStack,X} from 'lucide-react';
import {rpc} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
type Template={id:string;name:string;weekStart:string;revision:number;entryCount:number;createdAt:string;active:boolean};
export default function TemplateManager({o,version,currentRevision,manager,onClose,onApplied,report}:{o:string;version:ScheduleVersion;currentRevision:number|undefined;manager:boolean;onClose:()=>void;onApplied:()=>Promise<void>;report:(s:string)=>void}){
 const [templates,setTemplates]=useState<Template[]>([]),[name,setName]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const stale=currentRevision!==version.revision;
 async function load(){try{setTemplates(await rpc<Template[]>('cp_list_schedule_templates',{o}));setErr('')}catch(e){setErr(String(e))}}
 useEffect(()=>{void load()},[o]);
 async function create(){if(!name.trim()||stale||!manager)return;setBusy(true);try{await rpc('cp_create_schedule_template',{o,v:version.id,expected:version.revision,name:name.trim()});await load();setName('');report('Weekly template saved.')}catch(e){setErr(String(e))}finally{setBusy(false)}}
 async function apply(t:Template){if(stale||version.state!=='draft'||!confirm('Add '+t.entryCount+' shifted template sessions to this draft? Existing sessions will not be overwritten; the server will reject invalid conflicts.'))return;setBusy(true);try{await rpc('cp_apply_schedule_template',{o,v:version.id,expected:version.revision,template_id:t.id});await onApplied();onClose();report('Template sessions added to draft.')}catch(e){setErr(String(e))}finally{setBusy(false)}}
 async function archive(t:Template){if(!manager||!confirm('Archive template '+t.name+'? Existing draft sessions will not change.'))return;setBusy(true);try{await rpc('cp_archive_schedule_template',{o,template_id:t.id});await load();report('Template archived.')}catch(e){setErr(String(e))}finally{setBusy(false)}}
 return <div className="overlay"><div className="modal card draft-change-dialog" role="dialog" aria-modal="true" aria-label="Weekly templates"><div className="page-head"><div><span className="planner-kicker">REUSABLE TIMETABLES</span><h2>Weekly templates</h2></div><button className="secondary icon" aria-label="Close weekly templates" onClick={onClose}><X size={20}/></button></div><p>Templates copy a validated week into reusable sessions. Applying shifts sessions to the selected draft week and validates the complete result before committing.</p>
 {manager&&<form className="draft-dialog-actions" onSubmit={e=>{e.preventDefault();void create()}}><label>Template name<input value={name} maxLength={100} onChange={e=>setName(e.target.value)} placeholder="Regular teaching week"/></label><button disabled={busy||stale||!name.trim()}><CopyPlus size={16}/> Save current week</button></form>}
 {stale&&<p className="error">Draft changed. Reopen templates to continue.</p>}{err&&<p className="error" role="alert">{err}</p>}
 <div className="draft-alternatives">{templates.filter(t=>t.active).map(t=><article key={t.id} className="draft-alternative"><div><strong><FileStack size={15}/> {t.name}</strong><small>{t.entryCount} sessions · source week {t.weekStart}</small></div><div className="draft-dialog-actions"><button disabled={busy||stale||version.state!=='draft'} onClick={()=>void apply(t)}>Apply to draft</button>{manager&&<button className="secondary" disabled={busy} onClick={()=>void archive(t)}><Archive size={15}/> Archive</button>}</div></article>)}</div>
 {!templates.some(t=>t.active)&&!err&&<p className="draft-note">No active templates yet.</p>}</div></div>
}
