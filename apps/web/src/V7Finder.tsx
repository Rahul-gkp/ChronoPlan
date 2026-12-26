import {roomDisplay} from './roomDirectory';
import {useEffect,useRef,useState} from 'react';
import {CalendarSearch,Check,DoorOpen,Search,UserRound} from 'lucide-react';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import type {Master} from './api';
import {EmptyState,PanelHeader,Pill,SectionHero} from './secondary-ui';
import {commitDraft,previewDraft,type EditPreview} from './draftEditing';
import {currentVersion,label,names} from './studioUtils';
import {defaultDay,exactFinderProposal,findSlots,preciseClock,type FindQuery,type FindSlot} from './v7FinderReports';
type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(message:string)=>void;role?:string};
type SearchResult={key:string;master:Master;slots:FindSlot[]};
type Verified={entry:Session;preview:EditPreview;key:string};
export default function V7Finder({o,m,versions,refresh,report,role}:Props){
 const [versionId,setVersionId]=useState(''),v=currentVersion(versions,versionId);
 const [q,setQ]=useState<FindQuery>(()=>({day:v?defaultDay(v,m.timezone):'',branchId:m.branches.find(b=>b.active)?.id??'',subjectId:'',batchIds:[],teacherId:'',roomId:'',duration:60,startTime:'',typeId:m.sessionTypes.find(t=>t.blocksResources&&t.teacherRequired)?.id??m.sessionTypes.find(t=>t.blocksResources)?.id??'',seatCount:0}));
 const [result,setResult]=useState<SearchResult|null>(null),[chosen,setChosen]=useState(''),[teacher,setTeacher]=useState(''),[room,setRoom]=useState(''),[verification,setVerification]=useState<Verified|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef(0);
 const scope=JSON.stringify([o,v?.id,v?.revision,q]);
 const active=result&&result.key===scope&&result.master===m?result:null;
 const selected=active?.slots.find(s=>s.start===chosen);
 const key=JSON.stringify([scope,chosen,teacher,room]);
 const checked=verification&&active&&verification.key===key?verification:null;
 // Clear late validation results if scope or data changes. The exact draft
 // revision is also checked by the authoritative server at commit.
 useEffect(()=>{request.current++;setVerification(null);setBusy(false)},[scope,m,chosen,teacher,room]);
 function change(next:Partial<FindQuery>){
  request.current++;setQ(old=>({...old,...next}));setResult(null);setChosen('');setTeacher('');setRoom('');setVerification(null);setError('');
 }
 function version(next:string){const item=versions.find(x=>x.id===next);setVersionId(next);change({day:item?defaultDay(item,m.timezone):''})}
 function search(){
  if(!v)return;
  request.current++;setError('');setResult(null);setChosen('');setTeacher('');setRoom('');setVerification(null);
  try{const slots=findSlots(m,v,q);setResult({key:scope,master:m,slots})}catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 function select(s:FindSlot){setChosen(s.start);setTeacher(s.teachers[0]?.id??'');setRoom(s.rooms[0]?.id??'');setVerification(null);setError('')}
 async function verify(){
  if(!v||!selected||busy)return;
  let entry:Session;
  try{entry=exactFinderProposal(m,v,q,selected,teacher,room,crypto.randomUUID())}catch(e){setError(String(e));return}
  const token=++request.current;setBusy(true);setError('');setVerification(null);
  try{const preview=await previewDraft(o,v,{upserts:[entry],delete_ids:[]});if(request.current===token)setVerification({key,entry,preview})}
  catch(e){if(request.current===token)setError('Server could not verify this proposal: '+String(e))}
  finally{if(request.current===token)setBusy(false)}
 }
 async function apply(){
  if(!v||!checked?.preview.valid||busy)return;
  const token=++request.current;setBusy(true);setError('');
  try{await commitDraft(o,v,{upserts:[checked.entry],delete_ids:[]});setVerification(null);setResult(null);setChosen('');report('Class added atomically to the editable draft.');try{await refresh()}catch(e){report('Class saved; reload the timetable: '+String(e))}}
  catch(e){if(request.current===token){setVerification(null);setError('No changes applied. Re-run the search: '+String(e))}}
  finally{if(request.current===token)setBusy(false)}
 }
 const allowed=['owner','academic_manager','operator'].includes(role??'');
 return <section className="cp-secondary">
  <SectionHero eyebrow="Scheduling tools" title="Free teacher & classroom finder" description="Find potential free resources at a chosen time or across configured slots. Verify the exact proposed class in an editable draft before adding it." icon={CalendarSearch}/>
  {!v?<div className="sec-panel"><EmptyState icon={CalendarSearch} title="No timetable versions" description="Create a timetable draft or publish a weekly timetable before searching."/></div>:<>
  <div className="sec-panel">
   <PanelHeader title="Search scope" description="Search reads the selected full weekly timetable, including all branches, to consider shared teachers. Published versions are screening-only." icon={Search}/>
   <fieldset disabled={busy} className="sec-filters">
    <label>Timetable version<select value={v.id} onChange={e=>version(e.target.value)}>{versions.map(x=><option value={x.id} key={x.id}>{x.weekStart} · {x.state} · r{x.revision}</option>)}</select></label>
    <label>Date<input aria-label="Finding date" type="date" value={q.day} onChange={e=>change({day:e.target.value})}/></label>
    <label>Branch<select value={q.branchId} onChange={e=>change({branchId:e.target.value,batchIds:[],teacherId:'',roomId:''})}><option value="">Choose branch</option>{m.branches.filter(b=>b.active).map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></label>
    <label>Subject (optional for screening)<select value={q.subjectId} onChange={e=>change({subjectId:e.target.value,batchIds:[],teacherId:''})}><option value="">Any subject</option>{m.subjects.filter(s=>s.active).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
    <label>Session type<select value={q.typeId} onChange={e=>change({typeId:e.target.value})}><option value="">Choose session type</option>{m.sessionTypes.filter(t=>t.blocksResources).map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>
    <label>Duration (minutes)<input type="number" min={5} max={720} step={5} value={q.duration} onChange={e=>change({duration:Number(e.target.value)})}/></label>
    <label>Start time (empty = configured slots)<input type="time" value={q.startTime} onChange={e=>change({startTime:e.target.value})}/></label>
    <label>Teacher filter<select value={q.teacherId} onChange={e=>change({teacherId:e.target.value})}><option value="">Any teacher</option>{m.teachers.filter(t=>t.active&&t.branchIds.includes(q.branchId)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    <label>Classroom filter<select value={q.roomId} onChange={e=>change({roomId:e.target.value})}><option value="">Any classroom</option>{m.rooms.filter(r=>r.active&&r.branchId===q.branchId).map(r=><option value={r.id} key={r.id}>{roomDisplay(r)}</option>)}</select></label>
    <label>Minimum seats (combined batch strength also enforced)<input type="number" min={0} max={10000} value={q.seatCount} onChange={e=>change({seatCount:Number(e.target.value)})}/></label>
   </fieldset>
   <fieldset disabled={busy} className="card"><legend>Batches (optional for screening, select all combined batches for class verification)</legend><div className="toolbar">{m.batches.filter(b=>b.active&&b.branchId===q.branchId&&(!q.subjectId||b.subjectIds.includes(q.subjectId))).map(b=><label key={b.id} className="inline-field"><input type="checkbox" checked={q.batchIds.includes(b.id)} onChange={e=>change({batchIds:e.target.checked?[...q.batchIds,b.id]:q.batchIds.filter(id=>id!==b.id)})}/>{b.name} ({b.strength})</label>)}</div></fieldset>
   <div className="sec-actions"><button disabled={busy} onClick={search}><Search size={16}/> Find free resources</button></div>
  </div>
  {error&&<div className="sec-panel"><p className="error" role="alert">{error}</p></div>}
  {active&&<div className="sec-panel">
   <PanelHeader title={active.slots.length+' screened time windows'} icon={CalendarSearch} description="Screened candidates are not booked or server-verified. A zero teacher/room count means no candidate passed that resource screen. The results use the selected version only."/>
   {active.slots.length?<div className="sec-table-wrap"><table className="sec-table" aria-label="Locally screened resource options"><thead><tr><th>Time</th><th>Teachers</th><th>Classrooms</th><th>Action</th></tr></thead><tbody>{active.slots.map(s=><tr key={s.start}><td data-label="Time"><strong>{preciseClock(s.start,m.timezone)} – {preciseClock(s.end,m.timezone)}</strong><small>{s.label}</small></td><td data-label="Teachers"><strong>{s.teachers.length} candidates</strong><small>{s.teachers.slice(0,8).map(t=>t.name).join(', ')}{s.teachers.length>8?' and more':''}</small></td><td data-label="Classrooms"><strong>{s.rooms.length} candidates</strong><small>{s.rooms.slice(0,8).map(r=>roomDisplay(r)+' ('+r.capacity+')').join(', ')}{s.rooms.length>8?' and more':''}</small></td><td data-label="Action"><button className="secondary" disabled={busy} onClick={()=>select(s)}>{chosen===s.start?'Selected':'Inspect resources'}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={CalendarSearch} title="No matching time window" description="Review date, batch eligibility, branch hours, configured slots, blocked events and current sessions."/>}
  </div>}
  {selected&&<div className="sec-panel"><PanelHeader title="Exact resource proposal" icon={CalendarSearch} description={q.day+' · '+preciseClock(selected.start,m.timezone)+' – '+preciseClock(selected.end,m.timezone)+' · '+label(m.branches,q.branchId)}/>
   <div className="sec-filters"><label><UserRound size={15}/> Teacher<select disabled={busy} value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">No teacher</option>{selected.teachers.map(t=><option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}</select></label><label><DoorOpen size={15}/> Classroom<select disabled={busy} value={room} onChange={e=>setRoom(e.target.value)}><option value="">No room</option>{selected.rooms.map(r=><option key={r.id} value={r.id}>{roomDisplay(r)} ({r.capacity} seats)</option>)}</select></label></div>
   <p>{selected.batchStrength} minimum seating · Batches: {names(m.batches,q.batchIds)||'Not selected'}</p>
   {v.state!=='draft'||!allowed?<p>Read-only screening. Select a draft and sign in as an authorised timetable editor to verify a proposal.</p>:<button disabled={busy} className="secondary" onClick={()=>void verify()}>{busy?'Checking…':'Verify exact class in draft'}</button>}
   {checked&&<div role="status" className="draft-review"><Pill tone={checked.preview.valid?'mint':'rose'}>{checked.preview.valid?'Server verified, not saved':'Server validation blocked proposal'}</Pill>{checked.preview.conflicts?.map((c,i)=><p key={i}>{c.message}</p>)}{checked.preview.message&&<p>{checked.preview.message}</p>}{checked.preview.valid&&<><p>No write has occurred. Applying adds this exact session only; the approved public timetable is unchanged.</p><button disabled={busy} onClick={()=>void apply()}><Check size={16}/> Add verified class to draft</button></>}</div>}
  </div>}
  </>}
 </section>
}
