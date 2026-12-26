import {useState} from 'react';
import {AlertCircle,CheckCircle2,BookOpen} from 'lucide-react';
import type {Master} from './api';
import type {Session} from '../../../packages/shared-types';
import {batchReasons,teacherReasons,missingSubjectLinks,eligibilityIssues} from './sessionEligibility';

type Props={m:Master;e:Session;set:(patch:Partial<Session>)=>void;manager:boolean;readOnly:boolean;busy:boolean;onLink:(branchId:string,subjectId:string,batchIds:string[])=>Promise<void>;onRefresh:()=>Promise<void>};
type Choice={id:string;name:string;code?:string;reasons:string[]};

function ResourceChoices({label,choices,value,onChange,disabled,disableInvalid=false}:{label:string;choices:Choice[];value:string[];onChange:(ids:string[])=>void;disabled:boolean;disableInvalid?:boolean}){
 // Existing selections are always removable, even if archived, no longer
 // visible in the directory, or incompatible after changing subject/branch.
 const [search,setSearch]=useState('');
 const all:Choice[]=[...choices,...value.filter(id=>!choices.some(c=>c.id===id)).map(id=>({id,name:'Unavailable selected record',reasons:['Remove this selection']}))];
 const sorted=[...all].sort((a,b)=>Number(value.includes(b.id))-Number(value.includes(a.id))||Number(!!a.reasons.length)-Number(!!b.reasons.length)||a.name.localeCompare(b.name,'en-IN',{numeric:true}));
 const shown=sorted.filter(r=>value.includes(r.id)||[r.name,r.code??'',...r.reasons].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 return <div>{all.length>6&&<input className="eligibility-search" type="search" aria-label={'Search '+label.toLowerCase()} placeholder={'Find '+label.toLowerCase()+'…'} value={search} onChange={event=>setSearch(event.target.value)} disabled={disabled}/>}<div className="choices eligibility-choices" role="group" aria-label={label}>
  {shown.length?shown.map(r=>{const isSelected=value.includes(r.id);return <label key={r.id} className={r.reasons.length?'eligibility-invalid-choice':''}><input type="checkbox" aria-label={r.name} aria-describedby={r.reasons.length?label+'-reason-'+r.id:undefined} disabled={disabled||(!isSelected&&disableInvalid&&!!r.reasons.length)} checked={isSelected} onChange={event=>onChange(event.target.checked?[...value,r.id]:value.filter(id=>id!==r.id))}/><span><strong>{r.name}</strong>{r.code?<small>{r.code}</small>:null}{r.reasons.length>0&&<small className="eligibility-reason" id={label+'-reason-'+r.id}>{r.reasons.join(' · ')}</small>}</span></label>}):<small>No matching {label.toLowerCase()} in the directory.</small>}
 </div></div>;
}

export default function SessionEligibility({m,e,set,manager,readOnly,busy,onLink,onRefresh}:Props){
 const [showIneligible,setShowIneligible]=useState(false),[confirmation,setConfirmation]=useState(''),[checked,setChecked]=useState(false),[linkError,setLinkError]=useState(''),[linked,setLinked]=useState('');
 const missing=missingSubjectLinks(m,e),subject=m.subjects.find(s=>s.id===e.subjectId);
 const missingIds=missing.map(b=>b.id);
 const key=JSON.stringify([e.branchId,e.subjectId,missingIds]);
 const confirming=confirmation===key;
 const selectable=manager&&!readOnly&&!busy;
 const batchChoices=m.batches.filter(b=>b.branchId===e.branchId&&b.active||e.batchIds.includes(b.id)).map(b=>({...b,reasons:batchReasons(m,e,b)}));
 // Show all same-branch active batches with explicit eligibility reasons, ordered compatible first. Selected invalid or unavailable batches can always be removed.
 const teacherChoices=m.teachers.filter(t=>t.active||e.teacherIds.includes(t.id)).map(t=>({...t,reasons:teacherReasons(m,e,t)}));
 const eligibleTeachers=teacherChoices.filter(t=>!t.reasons.length);
 const hiddenTeachers=teacherChoices.filter(t=>!e.teacherIds.includes(t.id)&&t.reasons.length>0);
 const displayedTeachers=teacherChoices.filter(t=>showIneligible||e.teacherIds.includes(t.id)||!t.reasons.length);
 const issues=eligibilityIssues(m,e);
 async function link(){
  if(!selectable||!confirming||!checked||!e.subjectId||!missingIds.length)return;
  setLinkError('');setLinked('');
  try{await onLink(e.branchId,e.subjectId,missingIds);setConfirmation('');setChecked(false);setLinked('Subject links were saved. Recheck teacher eligibility, then save the session separately.')}
  catch(err){setLinkError(err instanceof Error?err.message:String(err))}
 }
 return <div className="session-eligibility">
  <label className="eligibility-subject">Subject<select aria-label="Subject" value={e.subjectId??''} disabled={readOnly||busy} onChange={event=>{set({subjectId:event.target.value||null});setLinked('');setLinkError('')}}><option value="">None</option>{m.subjects.filter(s=>s.active||s.id===e.subjectId).map(s=>{const absent=e.batchIds.filter(id=>!m.batches.find(b=>b.id===id)?.subjectIds.includes(s.id)).length;return <option key={s.id} value={s.id}>{s.name}{s.active?'':' · Archived'}{absent?' · '+absent+' selected batch'+(absent===1?'':'es')+' missing subject':''}</option>})}{e.subjectId&&!subject&&<option value={e.subjectId}>Unavailable selected subject</option>}</select></label>
  <div className="eligibility-resource"><h3>Batches <small>({e.batchIds.length} selected)</small></h3>
   <p>Each batch in a combined class must offer the selected subject and belong to this branch.</p>
   <ResourceChoices label="Batches" choices={batchChoices} value={e.batchIds} onChange={batchIds=>{set({batchIds});setLinked('');setLinkError('')}} disabled={busy||readOnly}/>
  </div>
  {missing.length>0&&<section aria-label="Missing subject assignments" className="eligibility-issue-panel">
   <h3><AlertCircle size={17}/> Missing subject assignments</h3>
   <p>{subject?.name??'Selected subject'} is not assigned to {missing.map(b=>b.name).join(', ')}.</p>
   {manager?<><p>Confirm the real academic subject for these batches. This adds permanent master-data links only, not a session or timetable.</p>{!confirming?<button type="button" className="secondary" disabled={!selectable} onClick={()=>{setConfirmation(key);setChecked(false);setLinkError('')}}><BookOpen size={16}/> Review adding subject links</button>:<div className="eligibility-confirm" role="group" aria-label="Review subject assignments"><ul>{missing.map(b=><li key={b.id}>{b.name} → {subject?.name}</li>)}</ul><label className="eligibility-check"><input type="checkbox" disabled={!selectable} checked={checked} onChange={ev=>setChecked(ev.target.checked)}/><span>I confirm this subject is taught to every listed batch.</span></label><div className="eligibility-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>{setConfirmation('');setChecked(false)}}>Cancel</button><button type="button" disabled={!selectable||!checked} onClick={()=>void link()}>{busy?'Saving links…':'Confirm subject links'}</button></div></div>}</>:<p>Ask an owner or academic manager to confirm the actual subject in Master data → Batches → select each batch → Subjects. No subject links can be changed by this role.</p>}
  </section>}
  {linkError&&<p className="message error" role="alert">{linkError}</p>}{linked&&<p className="eligibility-success" role="status"><CheckCircle2 size={16}/>{linked}</p>}
  <div className="eligibility-resource"><h3>Teachers <small>({eligibleTeachers.length} eligible)</small></h3><p>Teachers must be eligible for this subject, branch and every selected batch, and not on weekly off or unavailable at this time.</p>
   <ResourceChoices label="Teachers" choices={displayedTeachers} value={e.teacherIds} onChange={teacherIds=>set({teacherIds})} disabled={busy||readOnly} disableInvalid={e.status!=='cancelled'}/>
   {hiddenTeachers.length>0&&<button type="button" className="secondary eligibility-show" disabled={busy} onClick={()=>setShowIneligible(x=>!x)} aria-expanded={showIneligible}>{showIneligible?'Hide ineligible teachers':'See '+hiddenTeachers.length+' ineligible teachers and reasons'}</button>}
   {(hiddenTeachers.length>0||!eligibleTeachers.length||e.teacherIds.some(id=>teacherChoices.find(t=>t.id===id)?.reasons.length))&&<p className="eligibility-guidance">To correct real eligibility: Master data → Teachers → select teacher → Eligible subjects, Eligible batches, Assigned branches. Only managers can change these links. Do not assign unrelated subjects or batches.</p>}
  </div>
  {issues.length>0&&<div className="eligibility-issue-panel" aria-label="Session setup checks"><h3><AlertCircle size={17}/> Before saving</h3><ul>{issues.map((issue,index)=><li key={issue.code+index}>{issue.message}</li>)}</ul><p>The server will still validate overlaps, travel, capacity, workload and every scheduling rule.</p>{!readOnly&&<button type="button" className="secondary" disabled={busy} onClick={async()=>{setLinkError('');try{await onRefresh()}catch(err){setLinkError(err instanceof Error?err.message:String(err))}}}>Refresh eligibility data</button>}</div>}
 </div>;
}
