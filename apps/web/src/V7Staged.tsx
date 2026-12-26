import {useEffect,useRef,useState} from 'react';
import {CalendarRange,Play,Layers,CheckCircle2,StopCircle} from 'lucide-react';
import type {ScheduleVersion,Session,Conflict} from '../../../packages/shared-types';
import {rpc,scheduler,type Master} from './api';
import {isoDay,addDay,label,names,formatTime} from './studioUtils';
import {SectionHero,PanelHeader,Pill,EmptyState} from './secondary-ui';
import {stagePlan,newStageRequest,mergeStage,remainingTargets,isActive,type StageJob,type Stage} from './v7Staged';
import {useLocale} from './v7Locale';
type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
type StageLine={name:string;pass:number;status:string;added:number;unmet:number;message?:string};
type Proposal={draftId:string;revision:number;entries:Session[];selected:string[];unmet:ReturnType<typeof remainingTargets>;lines:StageLine[]};
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export default function V7Staged({o,m,versions,refresh,report,role}:Props){
 const {t}=useLocale();
 const [draftId,setDraftId]=useState(''),[branches,setBranches]=useState<string[]|null>(null),[passes,setPasses]=useState(2),[lines,setLines]=useState<StageLine[]>([]),[proposal,setProposal]=useState<Proposal|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[progress,setProgress]=useState(''),[validated,setValidated]=useState(false),[findings,setFindings]=useState<Conflict[]>([]),[nextWeek,setNextWeek]=useState('');
 const control=useRef<{stop:boolean;job?:string;cancelled?:boolean}|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;const c=control.current;if(c){c.stop=true;if(c.job)void scheduler(o,'cancel',undefined,c.job).catch(()=>{})}}},[o]);
 const drafts=versions.filter(v=>v.state==='draft').sort((a,b)=>b.weekStart.localeCompare(a.weekStart)||b.revision-a.revision);
 const draft=drafts.find(v=>v.id===draftId)??drafts[0];
 const available=m.branches.filter(b=>b.active),selected=(branches??available.map(b=>b.id)).filter(id=>available.some(b=>b.id===id));
 const stages=stagePlan(m,selected,passes);
 const weekDefault=(()=>{const day=isoDay(new Date().toISOString(),m.timezone);const dow=new Date(day+'T00:00:00Z').getUTCDay()||7;return addDay(day,8-dow)})();
 const w=nextWeek||weekDefault;
 const latest=proposal&&versions.find(v=>v.id===proposal.draftId);
 const stale=!!proposal&&(latest?.state!=='draft'||latest?.revision!==proposal.revision||draft?.id!==proposal.draftId);
 const reset=()=>{setProposal(null);setValidated(false);setFindings([]);setLines([]);setMessage('')};
 async function createWeek(){
  if(busy)return;
  setBusy(true);reset();
  try{
   if(new Date(w+'T00:00:00Z').getUTCDay()!==1)throw Error('Select a Monday.');
   if(versions.some(v=>v.weekStart===w&&v.state!=='archived'))throw Error('An existing timetable already covers that week. Select its draft instead.');
   const id=await rpc<string>('cp_v7_prepare_week',{o,w});await refresh();setDraftId(id);report('New weekly draft created; select branches and generate.');
  }catch(e){setMessage(String(e))}finally{setBusy(false)}
 }
 async function cancel(){
  const c=control.current;if(!c)return;c.stop=true;setProgress('Stopping after the current job…');
  if(c.job)try{await scheduler(o,'cancel',undefined,c.job);c.cancelled=true}catch{setMessage('Cancellation request failed; use Studio generation history to check the durable job. No draft was changed.')}
 }
 async function generate(){
  if(busy||!draft||!stages.length)return;
  reset();setBusy(true);const base=draft;const c:{stop:boolean;job?:string;cancelled?:boolean}={stop:false};control.current=c;
  const history:StageLine[]=[];let entries=[...base.entries];const totalReq=m.requirements.filter(r=>selected.includes(r.branchId));
  const push=(line:StageLine)=>{history.push(line);if(mounted.current)setLines([...history])};
  try{
   for(let i=0;i<stages.length;i++){
    if(c.stop)break;
    const stage=stages[i],name=label(m.branches,stage.branchId),req=totalReq.filter(r=>stage.requirementIds.includes(r.id));
    if(!remainingTargets(m,entries,req).length){push({name,pass:stage.pass,status:'complete',added:0,unmet:0});continue}
    if(mounted.current)setProgress(`Stage ${i+1}/${stages.length}: ${name} · pass ${stage.pass}`);
    const active=await scheduler(o,'list',{draftId:base.id}) as StageJob[];
    if(!Array.isArray(active)||active.some(isActive))throw Error('An existing job is running for this draft. Resume or cancel it in Studio before multi-stage generation.');
    if(c.stop)break;
    // One durable job at a time, retaining all previous proposals but not saving them.
    const clientRequestId=crypto.randomUUID();
    let job=await scheduler(o,'generate',{...newStageRequest(m,base,entries,stage,12),clientRequestId}) as StageJob;
    if(job.clientRequestId!==clientRequestId||job.draftId!==base.id||job.revision!==base.revision||!job.id)throw Error('The returned job did not match the selected draft.');
    c.job=job.id;
    const deadline=Date.now()+150000;
    while(isActive(job)){
     if(c.stop){if(!c.cancelled)await scheduler(o,'cancel',undefined,job.id).catch(()=>{});break}
     if(Date.now()>deadline)throw Error('A durable scheduling job is still running. Resume it in Studio and restart the staged plan if needed.');
     await delay(1500);
     if(c.stop)continue;
     try{job=await scheduler(o,'status',undefined,job.id) as StageJob}catch{await delay(1600);continue}
     if(job.id!==c.job||job.draftId!==base.id||job.revision!==base.revision)throw Error('Job or draft changed.');
    }
    c.job=undefined;
    if(c.stop)break;
    if(!job.result||!['optimal','feasible'].includes(job.status)){
     push({name,pass:stage.pass,status:job.status,added:0,unmet:remainingTargets(m,entries,req).reduce((n,r)=>n+r.count,0),message:job.error??'No valid result'});
     // Do not skip a conflict in the base schedule or stale revision.
     if(job.status==='infeasible'||job.status==='cancelled'||job.status==='error')throw Error('Stage stopped: '+(job.error??job.status));
     continue;
    }
    const before=entries.length;entries=mergeStage(entries,job.result,stage,base.revision);
    push({name,pass:stage.pass,status:'valid',added:entries.length-before,unmet:remainingTargets(m,entries,req).reduce((n,r)=>n+r.count,0)});
   }
   if(c.stop){if(mounted.current)setMessage('Stopped. Nothing was saved. Start again to create a fresh proposal.');return}
   if(mounted.current){setProposal({draftId:base.id,revision:base.revision,entries,selected,unmet:remainingTargets(m,entries,totalReq),lines:history});setProgress('All stages reviewed by the engine. Validate the combined proposal before applying.')}
  }catch(e){
   if(mounted.current)setMessage(String(e)+' No combined proposal was applied.');
  }finally{if(control.current===c)control.current=null;if(mounted.current){setBusy(false);if(c.stop)setProgress('Stopped')}}
 }
 const additions=proposal?proposal.entries.filter(e=>!((latest?.entries??[]).some(x=>x.id===e.id))):[];
 async function validateProposal(){
  if(!proposal||stale||!additions.length||busy)return;setBusy(true);setValidated(false);setFindings([]);
  try{
   if(additions.length>2000)throw Error('Combined proposal exceeds the 2,000-session edit limit. Use fewer branches or passes.');
   const r=await rpc<{valid:boolean;conflicts:Conflict[]}>('cp_preview_draft_edit',{o,v:proposal.draftId,expected:proposal.revision,upserts:additions,delete_ids:[]});
   setValidated(r.valid===true&&!r.conflicts.some(c=>c.severity==='critical'));setFindings(r.conflicts??[]);setMessage(r.valid?'Current database preview passed. Review and choose Apply.':'Database preview rejected the proposal.');
  }catch(e){setMessage(String(e))}finally{setBusy(false)}
 }
 async function apply(){
  if(!proposal||stale||!validated||busy||!additions.length)return;
  if(!confirm('Apply '+additions.length+' proposed sessions to this draft? Nothing will be published.'))return;
  setBusy(true);try{
   await rpc('cp_edit_draft',{o,v:proposal.draftId,expected:proposal.revision,upserts:additions,delete_ids:[]});
   await refresh();reset();report('Multi-stage proposal applied as one undoable draft edit.');
  }catch(e){setValidated(false);setMessage(String(e))}finally{setBusy(false)}
 }
 return <section className="cp-secondary"><SectionHero eyebrow={t('Scheduling')} title={t('Multi-stage generation')} description={t('A guided branch-by-branch search. Earlier proposals are retained across stages and the merged plan is reviewed before a single draft edit.')} icon={Layers}><Pill>{t('No automatic publication')}</Pill></SectionHero>
 <div className="sec-panel print-hide"><PanelHeader title={t('Prepare next week')} description={t('Create an empty Monday-start draft only if the week is not already covered.')} icon={CalendarRange}/><div className="sec-filters"><label>{t('Week start')}<input type="date" value={w} onChange={e=>setNextWeek(e.target.value)} disabled={busy}/></label><button disabled={busy||!w||versions.some(v=>v.weekStart===w&&v.state!=='archived')} onClick={()=>void createWeek()}>{t('Create next-week draft')}</button></div></div>
 <div className="sec-panel"><PanelHeader title={t('Generation settings')} icon={Layers}/>{!draft?<EmptyState icon={CalendarRange} title={t('No editable draft')} description={t('Create a draft to begin.')}/>:<><div className="sec-filters"><label>{t('Draft')}<select value={draft.id} disabled={busy} onChange={e=>{setDraftId(e.target.value);reset()}}>{drafts.map(v=><option key={v.id} value={v.id}>{v.weekStart} · r{v.revision} · {v.entries.length} sessions</option>)}</select></label><label>{t('Passes')}<select value={passes} disabled={busy} onChange={e=>{setPasses(Number(e.target.value));reset()}}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label></div><fieldset disabled={busy}><legend>{t('Branches')}</legend><div className="toolbar">{available.map(b=><label key={b.id}><input type="checkbox" checked={selected.includes(b.id)} onChange={e=>{setBranches(e.target.checked?[...selected,b.id]:selected.filter(id=>id!==b.id));reset()}}/>{b.name}</label>)}</div></fieldset><p>{stages.length} {t('planned stages')} · {t('Existing sessions remain protected.')}</p><div className="toolbar"><button disabled={busy||!stages.length||!role} onClick={()=>void generate()}><Play size={16}/>{t('Start staged generation')}</button>{control.current&&<button className="secondary" onClick={()=>void cancel()}><StopCircle size={16}/>{t('Stop generation')}</button>}</div></>}
 {progress&&<p role="status">{progress}</p>}{message&&<p role="status" className={findings.length?'error':''}>{message}</p>}{lines.length>0&&<div className="table-wrap"><table><thead><tr>{['Branch','Pass','Status','Added','Unmet'].map(x=><th key={x}>{t(x)}</th>)}</tr></thead><tbody>{lines.map((l,i)=><tr key={i}><td>{l.name}</td><td>{l.pass}</td><td>{l.status}{l.message?' · '+l.message:''}</td><td>{l.added}</td><td>{l.unmet}</td></tr>)}</tbody></table></div>}</div>
 {proposal&&<div className="sec-panel"><PanelHeader title={t('Review combined proposal')} icon={CheckCircle2}/><p>{additions.length} {t('new sessions')} · {proposal.unmet.reduce((n,r)=>n+r.count,0)} {t('missing lectures in selected scope')}</p>{stale&&<p className="error">{t('Draft revision changed. Generate a new proposal.')}</p>}{proposal.unmet.map(r=><p key={r.requirementId}>{label(m.branches,r.branchId)} · {label(m.subjects,m.requirements.find(x=>x.id===r.requirementId)?.subjectId)}: {r.count} {t('missing')}</p>)}<details><summary>{t('View proposed sessions')}</summary><div className="table-wrap"><table><thead><tr>{['Branch','Day','Time','Batches','Teachers','Rooms'].map(x=><th key={x}>{t(x)}</th>)}</tr></thead><tbody>{additions.map(s=><tr key={s.id}><td>{label(m.branches,s.branchId)}</td><td>{isoDay(s.start,m.timezone)}</td><td>{formatTime(s.start,m.timezone)}–{formatTime(s.end,m.timezone)}</td><td>{names(m.batches,s.batchIds)}</td><td>{names(m.teachers,s.teacherIds)}</td><td>{names(m.rooms,s.roomIds)}</td></tr>)}</tbody></table></div></details>{findings.map((c,i)=><p className="error" key={i}>{c.message}</p>)}<div className="toolbar"><button className="secondary" disabled={busy||stale||!additions.length} onClick={()=>void validateProposal()}>{t('Validate combined proposal')}</button><button disabled={busy||stale||!validated||!additions.length} onClick={()=>void apply()}>{t('Apply to draft')}</button><button className="secondary" disabled={busy} onClick={reset}>{t('Discard preview')}</button></div></div>}</section>
}
