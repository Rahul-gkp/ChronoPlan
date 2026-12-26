import {useEffect,useRef,useState} from 'react';
import {ArrowUpFromLine,CalendarRange,CheckCircle2,ClipboardCheck,RefreshCw,ShieldCheck,TriangleAlert,X} from 'lucide-react';
import type {Conflict,ScheduleVersion} from '../../../packages/shared-types';
import {rpc} from './api';
import {addDay} from './studioUtils';
import './easy-publish.css';

type PublishableState='draft'|'under_review'|'approved';
type VersionRef=Pick<ScheduleVersion,'id'|'revision'|'state'|'weekStart'>;
export type PublishBranch={branchId:string;name:string;sessions:number;activeSessions:number;previousSessions:number;previousActiveSessions:number};
export type PublishPreview={
 versionId:string;revision:number;state:PublishableState;weekStart:string;previousPublishedId:string|null;previousPublishedRevision:number|null;
 sessionCount:number;activeSessionCount:number;branches:PublishBranch[];conflictCount:number;conflicts:Conflict[];
};
type PublishResult={versionId:string;revision:number;state:'published';weekStart:string;archivedVersionId:string|null};
const allowed=['draft','under_review','approved'];
export const isPublishable=(v:VersionRef|undefined):boolean=>!!v&&allowed.includes(v.state);
export function previewMatches(p:PublishPreview|null,v:VersionRef,current:VersionRef|undefined):boolean{
 return !!p&&!!current&&isPublishable(v)&&p.versionId===v.id&&p.revision===v.revision&&p.state===v.state&&p.weekStart===v.weekStart&&
 current.id===v.id&&current.revision===v.revision&&current.state===v.state&&current.weekStart===v.weekStart;
}
export function canConfirmPublish(p:PublishPreview|null,v:VersionRef,current:VersionRef|undefined){
 return previewMatches(p,v,current)&&!!p&&Number.isSafeInteger(p.sessionCount)&&p.sessionCount>0&&
  Number.isSafeInteger(p.activeSessionCount)&&p.activeSessionCount>=0&&p.activeSessionCount<=p.sessionCount&&p.conflictCount===0&&
  Array.isArray(p.conflicts)&&p.conflicts.length===0&&Array.isArray(p.branches)&&
  ((p.previousPublishedId===null&&p.previousPublishedRevision===null)||
   (typeof p.previousPublishedId==='string'&&!!p.previousPublishedId&&typeof p.previousPublishedRevision==='number'&&Number.isSafeInteger(p.previousPublishedRevision)));
}
export function publishRequest(o:string,v:VersionRef,p:PublishPreview,current:VersionRef|undefined){
 if(!canConfirmPublish(p,v,current))throw Error('Publication preview is blocked or stale. Recheck before publishing.');
 return {o,v:v.id,expected:v.revision,previous_id:p.previousPublishedId,previous_revision:p.previousPublishedRevision,confirmed:true};
}
export function QuickPublishCard({version,role,busy,onReview,onSubmit}:{version:VersionRef;role?:string;busy:boolean;onReview:()=>void;onSubmit:()=>void}){
 const manager=role==='owner'||role==='academic_manager';
 const operator=role==='operator';
 if((!manager&&!operator)||!isPublishable(version))return null;
 const stateLabel=version.state==='under_review'?'Awaiting approval':version.state==='approved'?'Approved, not published':'Draft';
 return <section className="card easy-publish-card print-hide" aria-label="Timetable approval">
  <div className="easy-publish-card-copy"><span className="easy-publish-icon"><ClipboardCheck size={22}/></span><div><strong>Timetable approval</strong><small>{stateLabel} · Week of {version.weekStart}</small><p>{manager?'Review conflicts and publish this week in two simple steps.':version.state==='draft'?'Send your timetable to a manager for approval.':'A manager must approve and publish this version.'}</p></div></div>
  {manager?<button disabled={busy} onClick={onReview}><ArrowUpFromLine size={17}/> Review &amp; publish</button>:version.state==='draft'?<button disabled={busy} onClick={onSubmit}>Send for approval</button>:<span className="easy-publish-waiting">Manager action required</span>}
 </section>;
}

export default function ReviewPublishDialog({o,version,currentVersion,onClose,onPublished}:{o:string;version:VersionRef;currentVersion?:VersionRef;onClose:()=>void;onPublished:(r:PublishResult)=>Promise<void>|void}){
 const [preview,setPreview]=useState<PublishPreview|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[reload,setReload]=useState(0),[succeeded,setSucceeded]=useState(false);
 const pending=useRef(false),stamp=useRef(0),dialog=useRef<HTMLDivElement>(null),closeButton=useRef<HTMLButtonElement>(null),onCloseRef=useRef(onClose);
 const activeVersion=useRef(currentVersion);activeVersion.current=currentVersion;onCloseRef.current=onClose;
 const stale=!currentVersion||version.id!==currentVersion.id||version.revision!==currentVersion.revision||version.state!==currentVersion.state;
 useEffect(()=>{const current=++stamp.current;setLoading(true);setPreview(null);setErr('');
  void rpc<PublishPreview>('cp_v7_publish_preview',{o,v:version.id,expected:version.revision}).then(p=>{
   if(stamp.current!==current)return;
   if(!previewMatches(p,version,version)||!Array.isArray(p.conflicts)||!Array.isArray(p.branches)||!Number.isSafeInteger(p.conflictCount))throw Error('Invalid publication preview. Recheck before publishing.');
   setPreview(p);
  }).catch(e=>{if(stamp.current===current)setErr(e instanceof Error?e.message:String(e))}).finally(()=>{if(stamp.current===current)setLoading(false)});
  return()=>{stamp.current++};
 },[o,version.id,version.revision,version.state,reload]);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;closeButton.current?.focus();
  const listener=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();if(!pending.current)onCloseRef.current();return}
   if(e.key==='Tab'){
    const el=[...dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),[tabindex="0"]')??[]].filter(x=>x.getClientRects().length>0);
    const first=el[0],last=el[el.length-1];
    if(first&&last&&((e.shiftKey&&(document.activeElement===first||!dialog.current?.contains(document.activeElement)))||(!e.shiftKey&&(document.activeElement===last||!dialog.current?.contains(document.activeElement))))){e.preventDefault();(e.shiftKey?last:first).focus()}
   }
  };
  document.addEventListener('keydown',listener);return()=>{document.removeEventListener('keydown',listener);if(previous?.isConnected)previous.focus()};
 },[]);
 async function publish(){
  if(!preview||loading||busy||pending.current||succeeded||!canConfirmPublish(preview,version,activeVersion.current))return;
  pending.current=true;setBusy(true);setErr('');
  try{
   const result=await rpc<PublishResult>('cp_v7_easy_publish',publishRequest(o,version,preview,activeVersion.current));
   if(result?.versionId!==version.id||result.state!=='published'||result.weekStart!==version.weekStart||!Number.isSafeInteger(result.revision)||result.revision<=version.revision)
    throw Error('The server response did not confirm publication. Reload the workspace before retrying.');
   setSucceeded(true);
   // Publication is already committed; a subsequent refresh failure must
   // not be reported or retried as a failed publication.
   try{await onPublished(result)}catch{setErr('Timetable published successfully, but the workspace could not refresh. Close this dialog and reload before editing.')}
  }catch(e){
   setPreview(null);setErr((e instanceof Error?e.message:String(e))+' · Recheck before retrying. If the connection was interrupted, reload the workspace to confirm the current state.');
  }finally{pending.current=false;setBusy(false)}
 }
 const previous=preview?.previousPublishedId!==null&&!!preview?.previousPublishedId;
 const fewer=preview?.branches.filter(b=>b.previousActiveSessions>b.activeSessions)??[];
 const canPublish=!busy&&!loading&&!succeeded&&canConfirmPublish(preview,version,currentVersion);
 return <div className="overlay print-hide easy-publish-overlay"><div ref={dialog} className="modal card easy-publish-dialog" role="dialog" aria-modal="true" aria-label="Review and publish timetable">
  <header className="easy-publish-dialog-head"><div><span className="planner-kicker">QUICK APPROVAL</span><h2>Review &amp; publish timetable</h2><p>Step 1: Review the complete week. Step 2: Confirm publication.</p></div><button ref={closeButton} className="secondary icon" type="button" aria-label="Close publication review" disabled={busy} onClick={onClose}><X size={20}/></button></header>
  <div className="easy-publish-week"><CalendarRange size={20}/><div><strong>{version.weekStart} – {addDay(version.weekStart,6)}</strong><small>Entire organisation · Revision {version.revision} · {version.state.replaceAll('_',' ')}</small></div></div>
  <div className="easy-publish-notice"><ShieldCheck size={19}/><p>Publication covers every branch for this week, not the branch, batch, or date currently filtered in Studio. Enabled public links and teacher timetable views use the new publication.</p></div>
  {stale&&<p role="alert" className="error">This timetable changed after opening the review. Close and reopen the latest version.</p>}
  {loading&&<p role="status">Checking the current server timetable and its conflicts…</p>}
  {preview&&<>
   <div className="easy-publish-stats"><div><small>Planned sessions</small><strong>{preview.sessionCount}</strong></div><div><small>Active sessions</small><strong>{preview.activeSessionCount}</strong></div><div><small>Cancelled</small><strong>{preview.sessionCount-preview.activeSessionCount}</strong></div></div>
   <div className="easy-publish-notice" role="status">{preview.conflictCount===0?<CheckCircle2 className="easy-publish-valid" size={20}/>:<TriangleAlert size={20}/>}<p>{preview.conflictCount===0?'No conflicts found by the current server validator. All checks will run again when publishing.':preview.conflictCount+' conflicts must be resolved before publishing.'}</p></div>
   {preview.conflictCount>0&&<ul className="easy-publish-conflicts">{preview.conflicts.map((c,i)=><li key={i}><strong>{c.code}</strong><span>{c.message}</span></li>)}{preview.conflictCount>preview.conflicts.length&&<li>Additional conflicts are available in Studio → Validate.</li>}</ul>}
   {preview.sessionCount===0&&<p role="alert" className="error">Quick publication is blocked for empty drafts. Use the existing individual stages for an intentional empty week.</p>}
   <div className={previous?'easy-publish-warning easy-publish-notice':'easy-publish-notice'}>{previous?<TriangleAlert size={19}/>:<CheckCircle2 size={19}/>}<p>{previous?'This will replace the current published timetable for the entire week. Its previous version will be archived and remain immutable.':'There is no published timetable for this week; this will create the first publication.'}</p></div>
   {fewer.length>0&&<p className="easy-publish-coverage-warning" role="status">Active session count decreased in {fewer.map(b=>b.name).join(', ')}. Any missing sessions in those branches will not remain on the public timetable.</p>}
   <details className="easy-publish-branches" open={fewer.length>0||undefined}><summary>Branch coverage ({preview.branches.length})</summary><div className="easy-publish-branch-list">{preview.branches.map(b=><div key={b.branchId}><strong>{b.name}</strong><span>{b.sessions} planned · {b.activeSessions} active{previous?' · previously '+b.previousActiveSessions+' active':''}</span></div>)}</div></details>
   <small className="easy-publish-footnote">Conflict validation does not prove that weekly lesson targets are fulfilled. Review lesson coverage before publishing. The server will recheck permissions, revision, conflicts and the publication being replaced in a single transaction.</small>
  </>}
  {err&&<p className="error" role="alert">{err}</p>}
  {succeeded&&<p role="status">Timetable published successfully.</p>}
  <div className="easy-publish-actions"><button className="secondary" type="button" disabled={busy} onClick={onClose}>{succeeded?'Close':'Cancel'}</button>{!succeeded&&<><button className="secondary" disabled={busy||loading||stale} type="button" onClick={()=>setReload(n=>n+1)}><RefreshCw size={15}/> Recheck</button><button type="button" disabled={!canPublish} onClick={()=>void publish()}><ArrowUpFromLine size={17}/> {busy?'Publishing…':version.state==='approved'?'Publish timetable':'Approve & publish timetable'}</button></>}</div>
 </div></div>;
}
