import {useEffect,useState} from 'react';
import {CalendarClock,ClipboardList,RefreshCw,Send} from 'lucide-react';
import {rpc} from './api';
import {PanelHeader,Pill,formatInstant,humanize} from './secondary-ui';
import {addDay,localTime,monday,utcFromLocal} from './studioUtils';
import type {FormEvent} from 'react';

export type StaffRequest={id:string;requesterId?:string|null;kind:'availability'|'session_change';teacherId:string|null;teacher:string|null;branchId:string|null;branch:string|null;entryId:string|null;session:string|null;subject:string|null;sessionStart:string|null;sessionEnd:string|null;availabilityState:string|null;changeType:string|null;start:string|null;end:string|null;reason:string;state:'pending'|'approved'|'rejected'|'cancelled';createdAt:string;decidedAt:string|null;decisionNote:string|null;availabilityApplied:boolean};
export type DeskSession={id:string;branchId:string;branch:string;title:string;type:string;subject:string|null;start:string;end:string;status:string;teacherNames:string[];batchNames:string[];roomNames:string[]};
export type DeskBranch={id:string;name:string;code?:string};
export type TeacherDesk={timezone:string;teacher:string;branches:DeskBranch[];availability:{id:string;branch:string|null;state:string;start:string;end:string}[];sessions:DeskSession[];requests:StaffRequest[]};
export type BranchResource={id:string;name:string;code:string;branchId:string;strength?:number;capacity?:number;active?:boolean};
export type BranchDesk={timezone:string;branches:DeskBranch[];teachers:BranchResource[];batches:BranchResource[];rooms:BranchResource[];sessions:DeskSession[];requests:StaffRequest[]};
export type StaffManager={requests:StaffRequest[];branchManagers:{userId:string;branchIds:string[]}[]};

export function useV7Load<T>(name:string,o:string,w?:string){
 const [tick,setTick]=useState(0),[data,setData]=useState<T|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;setData(null);setLoading(true);setError('');
 rpc<T>(name,w===undefined?{o}:{o,w}).then(x=>{if(active)setData(x)}).catch(e=>{if(active)setError(e instanceof Error?e.message:String(e))}).finally(()=>{if(active)setLoading(false)});
 return()=>{active=false}},[name,o,w,tick]);
 return {data,error,loading,reload:()=>setTick(t=>t+1)};
}
export function StaffLoad({loading,error,reload}:{loading:boolean;error:string;reload:()=>void}){
 return loading?<p className="sec-panel" role="status">Loading scoped records…</p>:error?<div className="sec-panel"><p className="error" role="alert">{error}</p><button type="button" className="secondary" onClick={reload}><RefreshCw size={16}/> Retry</button></div>:null;
}
export function useWeek(){const [week,setWeek]=useState(monday());return {week,setWeek}}
export function WeekChooser({week,setWeek,zone}:{week:string;setWeek:(w:string)=>void;zone:string}){
 return <div className="sec-panel toolbar"><button className="secondary" type="button" onClick={()=>setWeek(addDay(week,-7))}>Previous week</button><label>Week starting Monday<input type="date" step="7" min="2000-01-03" max="2099-12-28" value={week} onChange={e=>{if(!e.target.value)return;const day=e.target.value;const d=new Date(day+'T12:00:00Z');if(Number.isFinite(d.getTime()))setWeek(addDay(day,-((d.getUTCDay()+6)%7)))}}/></label><button className="secondary" type="button" onClick={()=>setWeek(addDay(week,7))}>Next week</button><button className="secondary" type="button" onClick={()=>setWeek(monday(zone))}>This week</button></div>;
}
export function sessionLabel(s:DeskSession,zone:string){return formatInstant(s.start,zone)+' · '+(s.subject||s.type||s.title)+' · '+s.batchNames.join(', ')+' · '+s.branch}
export function RequestCard({r,zone,children}:{r:StaffRequest;zone:string;children?:React.ReactNode}){
 const status=r.state==='approved'?(r.kind==='availability'?'Approved availability':'Accepted for follow-up'):humanize(r.state);
 return <article className="sec-panel" style={{marginBlock:10}}><div className="toolbar"><strong>{r.kind==='availability'?humanize(r.availabilityState??'availability')+' availability':humanize(r.changeType??'change')+' request'}</strong><Pill tone={r.state==='pending'?'peach':r.state==='approved'?'mint':'neutral'}>{status}</Pill></div>
 <p>{r.teacher??(r.kind==='session_change'?'Branch manager'+(r.requesterId?' ('+r.requesterId+')':''):'Teacher')} · {r.branch??'All assigned branches'}</p>
 {r.sessionStart&&<p>{r.subject??r.session??'Session'} · {formatInstant(r.sessionStart,zone)} – {formatInstant(r.sessionEnd??r.sessionStart,zone)}</p>}
 {r.start&&<p>{r.kind==='availability'?'Requested interval':'Proposed timing'}: {formatInstant(r.start,zone)} – {formatInstant(r.end??r.start,zone)}</p>}
 <p style={{overflowWrap:'anywhere'}}>{r.reason}</p><small>Submitted {formatInstant(r.createdAt,zone)}</small>
 {r.decisionNote&&<p style={{overflowWrap:'anywhere'}}><strong>Review note:</strong> {r.decisionNote}</p>}
 {r.state==='approved'&&<p className="draft-note">{r.kind==='availability'?'Availability recorded in master data; published classes are unchanged.':'Approved for manager follow-up; this does not change the published timetable.'}</p>}
 {children}</article>
}
export function ChangeRequestForm({o,sessions,zone,reload,report}:{o:string;sessions:DeskSession[];zone:string;reload:()=>void;report:(s:string)=>void}){
 const active=sessions.filter(s=>s.status==='scheduled'&&Date.parse(s.end)>Date.now());
 const [entry,setEntry]=useState(''),[kind,setKind]=useState('timing'),[start,setStart]=useState(''),[end,setEnd]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const selected=active.find(s=>s.id===entry);
 useEffect(()=>{if(!selected)setEntry('')},[entry,selected]);
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setError('');
 const s=kind==='timing'?utcFromLocal(start,zone):null, t=kind==='timing'?utcFromLocal(end,zone):null;
 if(!selected||!note.trim()||(kind==='timing'&&(!s||!t||Date.parse(s)>=Date.parse(t)))){setError('Select an upcoming class and valid proposed times; enter the reason.');return}
 setBusy(true);try{await rpc('cp_v7_request_change',{o,x:selected.id,c:kind,s,e:t,n:note.trim()});setEntry('');setNote('');setStart('');setEnd('');report('Change request submitted for manager review. Published classes are unchanged.');reload()}catch(err){setError(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 }
 return <section className="sec-panel"><PanelHeader title="Request a timetable change" description="Choose an assigned upcoming published class. Approval is a review decision, not an automatic timetable edit." icon={CalendarClock}/>
 {!active.length?<p>No upcoming scheduled classes in the selected week.</p>:<form className="sec-form" onSubmit={submit}>
 <label className="sec-span">Published session<select required value={entry} onChange={e=>{setEntry(e.target.value);const x=active.find(s=>s.id===e.target.value);setStart(x?localTime(x.start,zone):'');setEnd(x?localTime(x.end,zone):'')}}><option value="">Select a class</option>{active.map(x=><option key={x.id} value={x.id}>{sessionLabel(x,zone)}</option>)}</select></label>
 <label>Request type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="timing">Change timing</option><option value="coverage">Arrange another teacher</option><option value="cancellation">Review cancellation</option><option value="other">Other schedule concern</option></select></label>
 {kind==='timing'&&<><label>Proposed start ({zone})<input required type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Proposed end ({zone})<input required type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
 <label className="sec-span">Reason<textarea required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
 {error&&<p className="error" role="alert">{error}</p>}<button disabled={busy||!selected}><Send size={16}/> {busy?'Submitting…':'Submit change request'}</button>
 </form>}</section>
}
export function OwnRequests({o,requests,zone,reload,report}:{o:string;requests:StaffRequest[];zone:string;reload:()=>void;report:(s:string)=>void}){
 const [busy,setBusy]=useState('');
 async function cancel(id:string){if(busy)return;setBusy(id);try{await rpc('cp_v7_cancel_request',{o,k:id});report('Pending request withdrawn');reload()}catch(e){report(String(e))}finally{setBusy('')}}
 return <section className="sec-panel"><PanelHeader title="My request history" description="Most recent 250 requests; pending first." icon={ClipboardList}/>{requests.length?requests.map(r=><RequestCard key={r.id} r={r} zone={zone}>{r.state==='pending'&&<button className="secondary" disabled={!!busy} onClick={()=>void cancel(r.id)}>{busy===r.id?'Withdrawing…':'Withdraw pending request'}</button>}</RequestCard>):<p>No requests yet.</p>}</section>
}
