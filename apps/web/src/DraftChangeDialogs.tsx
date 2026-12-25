import {useEffect,useRef,useState} from 'react';
import {AlertCircle,CheckCircle2,Trash2,X,Check,ArrowRight,WandSparkles} from 'lucide-react';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import type {Master} from './api';
import {buildBulkPatch,commitDraft,conflictAlternatives,describeSession,previewDraft,type BulkOperation,type DraftPatch,type EditPreview,type Alternative} from './draftEditing';

type Shared={o:string;m:Master;version:ScheduleVersion;currentRevision:number|undefined;onClose:()=>void;onCommitted:(revision:number)=>Promise<void>|void;report:(s:string)=>void};
function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
 const panel=useRef<HTMLDivElement>(null),closeBtn=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const prior=document.activeElement as HTMLElement|null;closeBtn.current?.focus();const keys=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close()}else if(e.key==='Tab'){const all=[...panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled]),a[href],[tabindex="0"]')??[]].filter(x=>x.getClientRects().length);const first=all[0],last=all.at(-1);if(first&&last&&((e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last))){e.preventDefault();(e.shiftKey?last:first).focus()}}};window.addEventListener('keydown',keys);return()=>{window.removeEventListener('keydown',keys);prior?.focus()}},[]);
 return <div className="overlay"><div ref={panel} className="modal card draft-change-dialog" role="dialog" aria-modal="true" aria-label={title}><div className="page-head"><div><span className="planner-kicker">DRAFT WORKSPACE</span><h2>{title}</h2></div><button ref={closeBtn} type="button" className="secondary icon" aria-label="Close draft change review" onClick={close}><X size={20}/></button></div>{children}</div></div>
}
export function ChangeReview({patch,version,m,preview,stale,busy,onCommit,destructiveConfirmed,setDestructiveConfirmed}:{patch:DraftPatch;version:ScheduleVersion;m:Master;preview:EditPreview|null;stale:boolean;busy:boolean;onCommit:()=>void;destructiveConfirmed:boolean;setDestructiveConfirmed:(s:boolean)=>void}){
 const changes=patch.upserts.length+patch.delete_ids.length;
 return <div className="draft-review">
  <div className="draft-review-heading"><strong>{changes} proposed {changes===1?'change':'changes'}</strong><small>No timetable changes have been saved.</small></div>
  <div className="draft-review-list">
   {patch.upserts.map(next=>{const original=version.entries.find(e=>e.id===next.id);return <article key={next.id} className="draft-review-item"><strong>{next.title||'Session'}</strong>{original&&<small><span>Before:</span> {describeSession(original,m)}</small>}<p><ArrowRight size={14}/> <span>{describeSession(next,m)}</span></p></article>})}
   {patch.delete_ids.map(id=>{const entry=version.entries.find(e=>e.id===id);return <article key={id} className="draft-review-item draft-review-delete"><strong><Trash2 size={15}/> {entry?.title||'Session'}</strong>{entry&&<small>{describeSession(entry,m)}</small>}<p>Remove from this draft only.</p></article>})}
  </div>
  {stale&&<p role="alert" className="error">This draft has changed. Close and reopen the editor to use the latest revision.</p>}
  {preview&&<div role="status" className={preview.valid?'draft-preview-status valid':'draft-preview-status invalid'}><strong>{preview.valid?<CheckCircle2 size={18}/>:<AlertCircle size={18}/>} {preview.valid?'Server validation passed':'Server validation blocked the change'}</strong>{preview.message&&<small>{preview.message}</small>}{preview.conflicts?.map((c,i)=><p key={i}>{c.severity} · {c.message}</p>)}</div>}
  {patch.delete_ids.length>0&&preview?.valid&&<label className="draft-delete-confirm"><input type="checkbox" checked={destructiveConfirmed} onChange={e=>setDestructiveConfirmed(e.target.checked)}/> I confirm deleting {patch.delete_ids.length} selected {patch.delete_ids.length===1?'session':'sessions'} from this draft.</label>}
  <button disabled={busy||stale||!preview?.valid||(patch.delete_ids.length>0&&!destructiveConfirmed)} onClick={onCommit}><Check size={16}/> Apply {changes} {changes===1?'change':'changes'} to draft</button>
 </div>
}
function usePatchAction({o,version,currentRevision,onClose,onCommitted,report}:Shared){
 const [busy,setBusy]=useState(false),[preview,setPreview]=useState<EditPreview|null>(null),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);
 const token=useRef(0);
 const stale=currentRevision!==version.revision;
 async function check(patch:DraftPatch){if(stale){setError('Draft revision changed. Reopen and try again.');return}const id=++token.current;setBusy(true);setError('');setPreview(null);setConfirmed(false);try{const response=await previewDraft(o,version,patch);if(token.current===id)setPreview(response)}catch(e){if(token.current===id)setError(String(e))}finally{if(token.current===id)setBusy(false)}}
 async function apply(patch:DraftPatch){if(stale||!preview?.valid||busy||(patch.delete_ids.length>0&&!confirmed))return;setBusy(true);setError('');try{const r=await commitDraft(o,version,patch);onClose();report('Draft changes saved atomically.');try{await onCommitted(r)}catch(e){report('Draft revision '+r+' was saved; reload failed: '+String(e))}}catch(e){setError(String(e));setPreview(null);setConfirmed(false)}finally{setBusy(false)}}
 function reset(){token.current++;setBusy(false);setPreview(null);setError('');setConfirmed(false)}
 return {busy,preview,error,confirmed,setConfirmed,stale,check,apply,reset};
}
export function BulkEditDialog(props:Shared&{ids:string[]}){
 const [kind,setKind]=useState<BulkOperation['kind']>('shift_time'),[value,setValue]=useState('15');
 const [patch,setPatch]=useState<DraftPatch|null>(null),[localError,setLocalError]=useState('');
 const action=usePatchAction(props);
 const selected=props.version.entries.filter(e=>props.ids.includes(e.id));
 function change(k:BulkOperation['kind']){setKind(k);setValue(k==='shift_time'?'15':k==='shift_day'?'1':'');setPatch(null);setLocalError('');action.reset()}
 function update(v:string){setValue(v);setPatch(null);setLocalError('');action.reset()}
 async function review(){setPatch(null);action.reset();try{const op:BulkOperation=kind==='delete'?{kind}:kind==='shift_time'?{kind,minutes:Number(value)}:kind==='shift_day'?{kind,days:Number(value)}:{kind,id:value};if((kind==='shift_time'||kind==='shift_day')&&!value.trim())throw Error('Enter an adjustment.');const next=buildBulkPatch(props.version,props.m,props.ids,op);setPatch(next);setLocalError('');await action.check(next)}catch(e){setLocalError(String(e))}}
 const options=kind==='teacher'?props.m.teachers.filter(x=>x.active):kind==='room'?props.m.rooms.filter(x=>x.active):props.m.sessionTypes;
 return <Modal title={'Bulk edit · '+selected.length+' selected'} close={props.onClose}><p>One transaction validates all selected changes together. Locked or stale sessions cannot be changed.</p>
 <fieldset className="form-grid" disabled={action.busy||action.stale}><label>Bulk action<select aria-label="Bulk action" value={kind} onChange={e=>change(e.target.value as BulkOperation['kind'])}><option value="shift_time">Shift start/end time</option><option value="shift_day">Shift by calendar days</option><option value="teacher">Replace teacher assignment</option><option value="room">Replace room assignment</option><option value="type">Change session type</option><option value="delete">Delete selected sessions</option></select></label>
 {kind==='shift_time'||kind==='shift_day'?<label>{kind==='shift_time'?'Minutes (±)':'Days (±)'}<input aria-label={kind==='shift_time'?'Minutes (±)':'Days (±)'} type="number" min={kind==='shift_time'?-10080:-6} max={kind==='shift_time'?10080:6} step={kind==='shift_time'?5:1} value={value} onChange={e=>update(e.target.value)}/></label>:kind!=='delete'&&<label>{kind==='teacher'?'New teacher':kind==='room'?'New room':'New session type'}<select value={value} onChange={e=>update(e.target.value)}><option value="">Choose...</option>{options.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}</fieldset>
 {(kind==='teacher'||kind==='room')&&<p className="draft-note">This replaces all current {kind==='teacher'?'teacher':'room'} assignments on each selected session with the chosen resource. Validation checks each session and all other draft entries.</p>}
 {kind==='shift_day'&&<p className="draft-note">Local starting times and durations are preserved. No sessions may move outside this draft week.</p>}
 {kind==='delete'&&<p className="error">Deletion requires a separate confirmation after server validation.</p>}
 <button className="secondary" disabled={action.busy||action.stale} onClick={()=>void review()}>{action.busy?'Checking…':'Preview and validate'}</button>
 {(localError||action.error)&&<p className="error" role="alert">{localError||action.error}</p>}
 {patch&&<ChangeReview patch={patch} version={props.version} m={props.m} preview={action.preview} stale={action.stale} busy={action.busy} onCommit={()=>void action.apply(patch)} destructiveConfirmed={action.confirmed} setDestructiveConfirmed={action.setConfirmed}/>}
 </Modal>
}
export function ConflictResolutionDialog(props:Shared&{entry:Session}){
 const alternatives=conflictAlternatives(props.entry,props.m,props.version);
 const [chosen,setChosen]=useState<Alternative|null>(null),action=usePatchAction(props);
 const patch=chosen?{upserts:[chosen.entry],delete_ids:[]}:null;
 async function check(candidate:Alternative){setChosen(candidate);await action.check({upserts:[candidate.entry],delete_ids:[]})}
 return <Modal title="Resolve timetable conflict" close={props.onClose}><h3>{props.entry.title||'Session'}</h3><p>{describeSession(props.entry,props.m)}</p><p>Possible alternatives are locally screened using recorded eligibility, availability, branch, travel and resource overlap. The authoritative server checks the whole proposed draft before applying. Other unresolved hard conflicts may require a combined bulk change.</p>
 {props.entry.locked?<p className="error">This session is locked. An authorised manager must unlock it before editing.</p>:alternatives.length?<div className="draft-alternatives">{alternatives.map(c=><article key={c.id} className="draft-alternative"><div><span className="planner-kicker">{c.kind} alternative</span><strong>{c.label}</strong><small>{c.why}</small></div><button className="secondary" disabled={action.busy||action.stale} onClick={()=>void check(c)} aria-label={'Validate '+c.label}><WandSparkles size={15}/> Validate</button></article>)}</div>:<p className="draft-note">No candidate passes local screening using the configured resources and time slots. Review the session or its master availability and eligibility.</p>}
 {action.error&&<p className="error" role="alert">{action.error}</p>}
 {patch&&<ChangeReview patch={patch} version={props.version} m={props.m} preview={action.preview} stale={action.stale} busy={action.busy} onCommit={()=>void action.apply(patch)} destructiveConfirmed={action.confirmed} setDestructiveConfirmed={action.setConfirmed}/>}
 </Modal>
}
export function GestureReviewDialog(props:Shared&{entry:Session;mode:'move'|'resize';onEdit:()=>void}){
 const patch={upserts:[props.entry],delete_ids:[]},action=usePatchAction(props);
 return <Modal title={props.mode==='move'?'Review moved session':'Review resized session'} close={props.onClose}><p>Review the precise proposed timing. Nothing is saved until server validation succeeds and you apply the change.</p><div className="draft-dialog-actions"><button className="secondary" disabled={action.busy||action.stale} onClick={()=>void action.check(patch)}>{action.busy?'Checking…':'Preview and validate'}</button><button className="secondary" disabled={action.busy||action.stale} onClick={props.onEdit}>Edit date and time instead</button></div>{action.error&&<p className="error" role="alert">{action.error}</p>}<ChangeReview patch={patch} version={props.version} m={props.m} preview={action.preview} stale={action.stale} busy={action.busy} onCommit={()=>void action.apply(patch)} destructiveConfirmed={false} setDestructiveConfirmed={()=>{}}/></Modal>
}
export function RepairReviewDialog(props:Shared&{patch:DraftPatch}){
 const action=usePatchAction(props);
 return <Modal title="Review solver repair proposal" close={props.onClose}><p>The solver suggests removing or changing sessions to repair scheduling conflicts. Review all affected sessions, then validate the entire draft before applying. This is never applied automatically.</p><button className="secondary" disabled={action.busy||action.stale} onClick={()=>void action.check(props.patch)}>{action.busy?'Checking…':'Preview and validate repair'}</button>{action.error&&<p className="error" role="alert">{action.error}</p>}<ChangeReview patch={props.patch} version={props.version} m={props.m} preview={action.preview} stale={action.stale} busy={action.busy} onCommit={()=>void action.apply(props.patch)} destructiveConfirmed={action.confirmed} setDestructiveConfirmed={action.setConfirmed}/></Modal>
}
