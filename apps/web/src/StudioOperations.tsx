import {useState,useEffect} from 'react';
import {CalendarCheck,UserRoundCog,AlertTriangle,CalendarClock,Clock3,CheckCircle2,RefreshCw} from 'lucide-react';
import type {Master} from './api';
import {rows,rpc,type Row} from './api';
import type {ScheduleVersion,Session,Conflict} from '../../../packages/shared-types';
import {currentVersion,teachersFor,makeRequest,label,names,isoDay,formatTime,overlaps} from './studioUtils';
import {commitDraft,previewDraft} from './draftEditing';
import './studio.css';
type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
export default function StudioOperations({o,m,versions,refresh,report,role}:Props){
 const [vid,setVid]=useState(''),[sid,setSid]=useState(''),[old,setOld]=useState(''),[busy,setBusy]=useState(false),[candidate,setCandidate]=useState<{entry:Session;version:string;revision:number;old:string;teacher:string}|null>(null),[issues,setIssues]=useState<Conflict[]>([]);
 const drafts=versions.filter(v=>v.state==='draft');const v=currentVersion(drafts,vid);const sessions=v?.entries.filter(s=>s.status!=='cancelled'&&s.teacherIds.length)??[];
 const s=sessions.find(x=>x.id===sid);const assigned=old&&s?.teacherIds.includes(old)?old:s?.teacherIds[0];
 useEffect(()=>{setCandidate(null);setIssues([])},[o,v?.id,v?.revision,sid,assigned]);
 const editable=!role||['owner','academic_manager','branch_manager','operator'].includes(role);
 const manager=!role||['owner','academic_manager'].includes(role);
 const [leaveRows,setLeaveRows]=useState<Row[]>([]),[leaveError,setLeaveError]=useState('');
 async function loadLeave(){if(!manager)return;try{setLeaveRows(await rows('teacher_leave_requests',o));setLeaveError('')}catch(e){setLeaveError(String(e))}}
 useEffect(()=>{setLeaveRows([]);void loadLeave()},[o,manager]);
 async function decide(id:string,approve:boolean){if(!confirm(approve?'Approve this leave? Published sessions will not be cancelled automatically.':'Reject this leave request?'))return;setBusy(true);try{const count=await rpc<number>('cp_decide_leave',{o,l:id,approve});await loadLeave();await refresh();report(approve?`Leave approved. ${count} published sessions affected; create a revision and assign replacements where needed.`:'Leave rejected.')}catch(e){report(String(e))}finally{setBusy(false)}}
 const unavailable=sessions.filter(e=>m.availability.some(a=>e.teacherIds.includes(a.teacherId)&&(!a.branchId||a.branchId===e.branchId)&&['unavailable','approved_leave','reserved'].includes(a.state)&&overlaps(e,a)));
 async function check(id:string){
  if(!s||!v||!assigned)return;setBusy(true);setCandidate(null);setIssues([]);
  const entry={...s,teacherIds:s.teacherIds.map(t=>t===assigned?id:t)};
  try{const r=await previewDraft(o,v,{upserts:[entry],delete_ids:[]});const conflicts=(r.conflicts??[]) as Conflict[];const critical=conflicts.filter(c=>c.severity==='critical');setIssues(conflicts);
   if(!r.valid||critical.length){report(r.message||'The proposed draft still has critical conflicts. Resolve these before applying.');return}
   setCandidate({entry,version:v.id,revision:v.revision,old:assigned,teacher:id});report('Replacement passed the current scheduling validator. Review and apply.');
  }catch(e){report('Cannot verify substitute: '+String(e))}finally{setBusy(false)}
 }
 async function apply(){if(!candidate||!v||candidate.version!==v.id||candidate.revision!==v.revision){report('Draft changed. Re-check your substitute.');return}setBusy(true);try{await commitDraft(o,v,{upserts:[candidate.entry],delete_ids:[]});setCandidate(null);await refresh();report('Replacement saved to the draft. Publish the approved revision to notify timetable viewers.')}catch(e){report(String(e))}finally{setBusy(false)}}
 const examTypes=m.sessionTypes.filter(t=>/test|exam|crt|mrts|pre.board|olympiad/i.test(`${t.name} ${t.code}`));const examSet=new Set(examTypes.map(t=>t.id));
 const exams=v?.entries.filter(e=>examSet.has(e.typeId))??[];
 const candidates=s&&v&&!s.locked?teachersFor(s,m,v):[];
 const pending=leaveRows.filter(l=>l.state==='pending').length;
 const leaveDate=(x:string)=>isoDay(x,m.timezone)+' · '+formatTime(x,m.timezone);
 return <section className="academic-ops">
 <div className="page-head"><div><span className="planner-kicker">ACADEMIC SCHEDULING</span><h1>Academic operations</h1><p>Coordinate teacher coverage, leave requests and examinations.</p></div></div>
 <div className="ops-summary" aria-label="Academic operations overview">
  <div className="ops-summary-card ops-summary-amber"><span className="ops-icon ops-icon-amber"><AlertTriangle size={20}/></span><div><strong>{unavailable.length}</strong><span>Draft sessions affected</span></div></div>
  <div className="ops-summary-card ops-summary-mint"><span className="ops-icon ops-icon-mint"><CalendarClock size={20}/></span><div><strong>{manager?(leaveError?'—':pending):'—'}</strong><span>{manager?'Leave requests pending':'Leave approvals · Manager'}</span></div></div>
  <div className="ops-summary-card ops-summary-lilac"><span className="ops-icon"><CalendarCheck size={20}/></span><div><strong>{exams.length}</strong><span>Draft examinations</span></div></div>
 </div>
 {manager&&<div className="card ops-card"><div className="ops-card-head"><div><span className="ops-icon ops-icon-mint"><CalendarClock size={20}/></span><div><h2>Teacher leave approval</h2><p>Changes availability without silently cancelling published classes.</p></div></div><button className="secondary" onClick={()=>void loadLeave()}><RefreshCw size={15}/> Refresh</button></div>{leaveError&&<p className="error">{leaveError}</p>}
   <div className="ops-list">{[...leaveRows].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).map(l=><article className="ops-item" key={l.id}><div className="ops-item-copy"><span className={'ops-status ops-status-'+l.state}>{l.state}</span><strong>{label(m.teachers,l.teacher_id)}</strong><small>Start: {leaveDate(l.starts_at)}</small><small>End: {leaveDate(l.ends_at)}</small><p>{l.reason}</p></div>{l.state==='pending'&&<div className="ops-item-actions"><button disabled={busy} onClick={()=>void decide(l.id,true)}>Approve</button><button className="secondary" disabled={busy} onClick={()=>void decide(l.id,false)}>Reject</button></div>}</article>)}</div>{!leaveRows.length&&!leaveError&&<div className="ops-empty">No leave requests yet.</div>}
 </div>}
 <div className="card ops-card ops-draft-picker"><div><span className="planner-kicker">DRAFT WORKSPACE</span><h2>Choose the active draft</h2><p>Substitutions are reviewed in drafts. Published timetable versions stay unchanged.</p></div><label>Draft<select aria-label="Draft" value={v?.id??''} onChange={e=>{setVid(e.target.value);setSid('');setOld('')}}><option value="">Select draft</option>{drafts.map(x=><option key={x.id} value={x.id}>{x.weekStart} · revision {x.revision}</option>)}</select></label></div>
 {!v?<div className="card empty">Create a draft in Timetable Studio, or clone a published version before changing it.</div>:<>
 <div className="card ops-card"><div className="ops-card-head"><div><span className="ops-icon ops-icon-amber"><AlertTriangle size={20}/></span><div><h2>Sessions affected by recorded unavailability</h2><p>Review coverage for every affected draft session.</p></div></div></div>
   {unavailable.length?<div className="ops-list">{unavailable.map(e=><article className="ops-item" key={e.id}><div className="ops-item-copy"><span className="ops-status ops-status-pending">Review coverage</span><strong>{e.title||label(m.subjects,e.subjectId)}</strong><small>{isoDay(e.start,m.timezone)} · {formatTime(e.start,m.timezone)} – {formatTime(e.end,m.timezone)}</small><p>{names(m.teachers,e.teacherIds)} · {names(m.batches,e.batchIds)}</p></div><div className="ops-item-actions"><button className="secondary" onClick={()=>{setSid(e.id);setOld('')}}>Review</button></div></article>)}</div>:<div className="ops-empty">No overlapping recorded leave or unavailability in this draft. Weekly offs, travel and eligibility are checked in Timetable Studio's validation.</div>}
 </div>
 <div className="card ops-card"><div className="ops-card-head"><div><span className="ops-icon"><UserRoundCog size={20}/></span><div><h2>Substitute teacher finder</h2><p>Screen replacements for eligibility, availability, branch travel and workload. The authoritative server validates the complete proposed draft before applying.</p></div></div></div>
   <div className="form-grid"><label>Session<select aria-label="Session" value={sid} onChange={e=>{setSid(e.target.value);setOld('')}}><option value="">Choose session</option>{sessions.map(e=><option key={e.id} value={e.id}>{isoDay(e.start,m.timezone)} · {formatTime(e.start,m.timezone)} · {e.title||label(m.subjects,e.subjectId)} · {names(m.batches,e.batchIds)}</option>)}</select></label>{s&&<label>Teacher to replace<select aria-label="Teacher to replace" value={assigned??''} onChange={e=>setOld(e.target.value)}>{s.teacherIds.map(t=><option key={t} value={t}>{label(m.teachers,t)}</option>)}</select></label>}</div>
   {s?.locked?<div className="ops-empty error">This session is locked. An academic manager must unlock the draft entry first.</div>:s&&<><div className="ops-list" style={{marginTop:15}}>{candidates.map(c=><article className="ops-item" key={c.teacher.id}><div className="ops-item-copy"><strong>{c.teacher.name} <small>{c.teacher.code}</small></strong><span className="ops-score">Screening <progress max={100} value={c.score}/> {c.score}/100</span><p>{c.why.join(' · ')}</p></div><div className="ops-item-actions"><button className="secondary" disabled={busy||!editable} onClick={()=>void check(c.teacher.id)}>Validate</button></div></article>)}</div>{!candidates.length&&<div className="ops-empty">No candidates pass local screening. Consider alternative times or review the academic eligibility rules.</div>}
   {issues.length>0&&<div className="ops-validation" role="status">{issues.map((x,i)=><p key={i} className={x.severity==='critical'?'error':''}>{x.severity} · {x.message}</p>)}</div>}{candidate&&<div className="ops-validation"><strong><CheckCircle2 size={17}/> Replace {label(m.teachers,candidate.old)} with {label(m.teachers,candidate.teacher)}?</strong><div className="ops-item-actions"><button disabled={busy||!editable} onClick={()=>void apply()}>Apply to draft</button><button className="secondary" onClick={()=>setCandidate(null)}>Discard</button></div></div>}</>}
 </div>
 <div className="card ops-card"><div className="ops-card-head"><div><span className="ops-icon ops-icon-rose"><CalendarCheck size={20}/></span><div><h2>Examination schedule</h2><p>Examination blocks reserve their selected batches, teachers and rooms in the same conflict engine. Add examination-type sessions in the Studio with resource blocking enabled.</p></div></div></div>
   {!examTypes.length&&<div className="ops-empty">No examination categories are configured. Create session types such as MRTS, Major test or Pre-board in Master Data.</div>}
   <div className="ops-list">{exams.map(e=><article className="ops-item" key={e.id}><div className="ops-item-copy"><span className="ops-status">Examination · {e.status.replaceAll('_',' ')}</span><strong>{e.title||label(m.sessionTypes,e.typeId)}</strong><small><Clock3 size={13}/> {isoDay(e.start,m.timezone)} · {formatTime(e.start,m.timezone)} – {formatTime(e.end,m.timezone)}</small><div className="ops-exam-meta"><span>Batches: {names(m.batches,e.batchIds)||'—'}</span><span>Rooms: {names(m.rooms,e.roomIds)||'—'}</span><span>Invigilators: {names(m.teachers,e.teacherIds)||'—'}</span></div></div></article>)}</div>{!exams.length&&<div className="ops-empty">No examinations in this draft.</div>}
 </div>
 </>}
 </section>
}
