import {useEffect,useMemo,useState} from 'react';
import {CopyPlus,Archive,FileStack,X,ClipboardCheck,TriangleAlert} from 'lucide-react';
import {rpc,type Master} from './api';
import type {Conflict,ScheduleVersion} from '../../../packages/shared-types';
import {checkPatternSource,regularSession,type PatternSource,type TemplateMeta} from './v9WeeklyPattern';
import {formatTime,isoDay,label,names} from './studioUtils';
import {validPreview} from './v8Weekly';
type Preview={valid:boolean;conflicts:Conflict[];entryCount:number;templateId:string;revision:number;weekStart:string};
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
export default function TemplateManager({o,m,version,currentRevision,manager,onClose,onApplied,report}:{o:string;m:Master;version:ScheduleVersion;currentRevision:number|undefined;manager:boolean;onClose:()=>void;onApplied:()=>Promise<void>;report:(s:string)=>void}){
 const [templates,setTemplates]=useState<TemplateMeta[]>([]),[name,setName]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const [mode,setMode]=useState<'regular'|'complete'>('regular'),[selected,setSelected]=useState<string[]>([]),[confirmed,setConfirmed]=useState(false);
 const [preview,setPreview]=useState<{source:PatternSource;result:Preview}|null>(null),[allowSpecial,setAllowSpecial]=useState(false);
 const stale=currentRevision!==version.revision;
 const regular=useMemo(()=>version.entries.filter(e=>regularSession(e,m.sessionTypes)),[version,m.sessionTypes]);
 const complete=version.entries.filter(e=>e.status!=='cancelled');
 const regularIds=new Set(regular.map(e=>e.id));
 const sourceAvailable=['draft','under_review','approved','published'].includes(version.state);
 const chosen=selected.filter(id=>regularIds.has(id));
 const special=preview?.source.entries.filter(e=>!regularSession(e,m.sessionTypes)).length??0;
 async function load(){try{setTemplates(await rpc<TemplateMeta[]>('cp_list_schedule_templates',{o}));setErr('')}catch(e){setErr(errorText(e))}}
 useEffect(()=>{void load()},[o]);
 function choose(ids:string[]){setSelected(ids);setConfirmed(false)}
 function resetPreview(){setPreview(null);setAllowSpecial(false)}
 async function create(){
  if(!name.trim()||stale||!manager||busy||!confirmed||!sourceAvailable)return;
  if(mode==='regular'&&(!chosen.length||chosen.length>2000))return;
  if(mode==='complete'&&(!complete.length||complete.length>2000))return;
  setBusy(true);setErr('');resetPreview();
  try{
   if(mode==='regular')await rpc('cp_v9_create_regular_template',{o,v:version.id,expected:version.revision,name:name.trim(),selected_ids:chosen});
   else await rpc('cp_create_schedule_template',{o,v:version.id,expected:version.revision,name:name.trim()});
   await load();setName('');choose([]);setConfirmed(false);
   report(mode==='regular'?'Verified recurring lesson template saved.':'Complete weekly template saved for deliberate manual use.');
  }catch(e){setErr(errorText(e))}finally{setBusy(false)}
 }
 async function inspect(t:TemplateMeta){
  if(stale||version.state!=='draft'||busy)return;
  setBusy(true);setErr('');resetPreview();
  try{
   const source=checkPatternSource(await rpc('cp_v9_template_reference',{o,template_id:t.id}),t.id);
   const result=await rpc<Preview>('cp_v9_preview_schedule_template',{o,v:version.id,expected:version.revision,template_id:t.id});
   if(result.templateId!==source.id||result.entryCount!==source.entries.length||result.revision!==version.revision||result.weekStart!==version.weekStart||!Array.isArray(result.conflicts)||typeof result.valid!=='boolean')throw Error('Template preview no longer matches the selected draft. Reload and review again.');
   setPreview({source,result});
  }catch(e){setErr(errorText(e))}finally{setBusy(false)}
 }
 async function apply(){
  if(stale||version.state!=='draft'||busy||!preview||!validPreview(preview.result)||(special>0&&!allowSpecial))return;
  setBusy(true);setErr('');try{
   // Existing immutable template apply revalidates all constraints and uses
   // the exact expected draft revision. No exam may be copied by accident:
   // legacy special rows require the explicit confirmation on this preview.
   const rev=await rpc<number>('cp_apply_schedule_template',{o,v:version.id,expected:version.revision,template_id:preview.source.id});
   if(!Number.isSafeInteger(rev)||rev!==version.revision+1)throw Error('Unexpected apply result. Refresh the draft before any additional edit.');
   await onApplied();onClose();report('Reviewed template sessions added to draft. Nothing published.');
  }catch(e){resetPreview();setErr(errorText(e)+' · Reload the draft and review a fresh preview before retrying.')}finally{setBusy(false)}
 }
 async function archive(t:TemplateMeta){if(!manager||!confirm('Archive template '+t.name+'? Existing draft sessions will not change.'))return;setBusy(true);setErr('');resetPreview();try{await rpc('cp_archive_schedule_template',{o,template_id:t.id});await load();report('Template archived.')}catch(e){setErr(errorText(e))}finally{setBusy(false)}}
 return <div className="overlay"><div className="modal card draft-change-dialog" role="dialog" aria-modal="true" aria-label="Weekly templates"><div className="page-head"><div><span className="planner-kicker">V9 · REUSABLE TIMETABLES</span><h2>Weekly templates</h2></div><button className="secondary icon" aria-label="Close weekly templates" onClick={onClose}><X size={20}/></button></div>
 <p>Save confirmed recurring regular lectures from this exact week, then select the template as an optional placement preference in <strong>Generate Next Week</strong>. Current requirements and scheduling rules decide the generated classes, not this old template.</p>
 {manager&&<form onSubmit={e=>{e.preventDefault();void create()}}>
  <div className="draft-dialog-actions"><label>Template name<input value={name} maxLength={100} onChange={e=>{setName(e.target.value);setConfirmed(false)}} placeholder="Regular teaching week"/></label><label>Template type<select value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setConfirmed(false);choose([])}}><option value="regular">Verified recurring regular lessons</option><option value="complete">Complete weekly copy (manual, includes special sessions)</option></select></label></div>
  {mode==='regular'?<><p>{regular.length} regular lessons with subject, batch and teacher references are eligible for your recurring selection. Exams, cancellations, special sessions and unknown subject mappings are excluded. Source validation remains mandatory; source locks and attendance are never copied into recurring templates.</p><div className="draft-dialog-actions"><button type="button" className="secondary" onClick={()=>choose(regular.map(e=>e.id))} disabled={busy||regular.length>2000||!regular.length}>Select all recurring candidates</button><button type="button" className="secondary" disabled={busy||!selected.length} onClick={()=>choose([])}>Clear selection</button></div>
  {!!regular.length&&<details><summary>Choose recurring lessons ({chosen.length}/{regular.length} selected)</summary><div className="table-wrap"><table><thead><tr><th>Select</th><th>Source / time</th><th>Subject, batches</th><th>Teacher</th></tr></thead><tbody>{regular.map(e=><tr key={e.id}><td><input type="checkbox" aria-label={'Include recurring '+(e.title||e.id)} checked={chosen.includes(e.id)} disabled={busy} onChange={x=>choose(x.target.checked?[...selected,e.id]:selected.filter(i=>i!==e.id))}/></td><td>{isoDay(e.start,m.timezone)} · {formatTime(e.start,m.timezone)}–{formatTime(e.end,m.timezone)} · {label(m.branches,e.branchId)}</td><td>{label(m.subjects,e.subjectId)} · {names(m.batches,e.batchIds)}</td><td>{names(m.teachers,e.teacherIds)}</td></tr>)}</tbody></table></div></details>}
  </>:<p className="draft-note"><TriangleAlert size={16}/> Legacy complete-week snapshots contain all non-cancelled sessions ({complete.length}), including {complete.filter(e=>!regularIds.has(e.id)).length} special or non-verified-regular rows. They are never automatically cloned by Generate Next Week.</p>}
  <label className="v8-week-ack"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> {mode==='regular'?'I verified these selected lessons are recurring. Do not repeat special sessions.':'I understand this full snapshot includes special sessions and is for deliberate manual application only.'}</label>
  <button disabled={busy||stale||!name.trim()||!confirmed||!sourceAvailable||(mode==='regular'?(!chosen.length||chosen.length>2000):(!complete.length||complete.length>2000))}><CopyPlus size={16}/> {mode==='regular'?'Save reviewed recurring template':'Save complete week'}</button>
 </form>}
 {!sourceAvailable&&<p className="draft-note">Choose an available draft, reviewed, approved or published source week to create a template.</p>}
 {stale&&<p className="error">Draft changed. Reopen templates to continue.</p>}{err&&<p className="error" role="alert">{err}</p>}
 <div className="draft-alternatives">{templates.filter(t=>t.active).map(t=><article key={t.id} className="draft-alternative"><div><strong><FileStack size={15}/> {t.name}</strong><small>{t.entryCount} sessions · source week {t.weekStart}</small></div><div className="draft-dialog-actions"><button disabled={busy||stale||version.state!=='draft'} onClick={()=>void inspect(t)}><ClipboardCheck size={15}/> Preview manual add</button>{manager&&<button className="secondary" disabled={busy} onClick={()=>void archive(t)}><Archive size={15}/> Archive</button>}</div></article>)}</div>
 {!templates.some(t=>t.active)&&!err&&<p className="draft-note">No active templates yet.</p>}
 {preview&&<section className="draft-alternative"><h3>Manual add preview · {preview.source.name}</h3><p>Shift {preview.result.entryCount} regular or special sessions from {preview.source.weekStart} to {version.weekStart}. Existing entries and locked lessons are not overwritten. The server preview does not save any rows.</p>
 <details><summary>Review exact source rows</summary><div className="table-wrap"><table><thead><tr><th>Source day / time</th><th>Class</th><th>Type</th><th>Teacher</th></tr></thead><tbody>{preview.source.entries.map(e=><tr key={e.id}><td>{isoDay(e.start,m.timezone)} · {formatTime(e.start,m.timezone)}–{formatTime(e.end,m.timezone)}</td><td>{e.title||label(m.subjects,e.subjectId)} · {names(m.batches,e.batchIds)}</td><td>{label(m.sessionTypes,e.typeId)}{e.locked?' · Locked':''}</td><td>{names(m.teachers,e.teacherIds)}</td></tr>)}</tbody></table></div></details>
 {validPreview(preview.result)?<p role="status">✅ Server preview passed. No changes saved.</p>:<div role="alert"><p className="error">Preview rejected. Nothing saved.</p><ul>{preview.result.conflicts.map((f,i)=><li key={i}>{f.code} · {f.message}</li>)}</ul></div>}
 {special>0&&<label className="v8-week-ack"><input type="checkbox" checked={allowSpecial} onChange={e=>setAllowSpecial(e.target.checked)}/> I deliberately want to copy these {special} special, exam or otherwise non-regular sessions. Check current examination dates before proceeding.</label>}
 <div className="draft-dialog-actions"><button className="secondary" onClick={resetPreview} disabled={busy}>Cancel preview</button><button disabled={busy||stale||!validPreview(preview.result)||(special>0&&!allowSpecial)} onClick={()=>void apply()}>Apply validated sessions to draft</button></div>
 </section>}
 </div></div>
}
