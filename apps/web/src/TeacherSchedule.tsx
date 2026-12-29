import {useLocale} from './v7Locale';
import {useEffect,useState,useRef} from 'react';
import {Printer,Send,WifiOff,BookOpen,CalendarDays,CheckCircle2,CalendarX2} from 'lucide-react';
import {rpc} from './api';
import {safeBranding,brandingStyle,type Branding} from './branding';
import {addDay,formatTime,monday,utcFromLocal,localTime} from './studioUtils';
import {PortalAgenda,PortalHero,PortalWeekNav,usePlannerClock} from './PortalPlanner';
import type {PortalLesson} from './portalPlannerUtils';
import {compareRevision,type RevisionDelta} from './v9Revision';
import {teacherWeekSummary} from './boardUtils';
import TeacherBatchDirectory from './TeacherBatchDirectory';
import './board.css';

type Entry={id:string;title:string;start:string;end:string;status:string;branch:string;subject:string|null;batches:string[];rooms:string[];actual:string|null};
type Leave={id:string;start:string;end:string;reason:string;state:string};
type Portal={teacher:string;teacherId:string;weekStart:string;entries:Entry[];leaves:Leave[];branding?:Branding};
export default function TeacherSchedule({o,week}:{o:string;week?:string}){
 const {t}=useLocale();
 const [w,setW]=useState(week??monday()),[data,setData]=useState<Portal|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[online,setOnline]=useState(navigator.onLine),[fetchedAt,setFetchedAt]=useState('');
 const [s,setS]=useState(''),[e,setE]=useState(''),[reason,setReason]=useState(''),[reporting,setReporting]=useState<Entry|null>(null),[status,setStatus]=useState('confirmed_completed'),[note,setNote]=useState('');
 const [changes,setChanges]=useState<RevisionDelta|null>(null);
 const previous=useRef<Portal|null>(null);
 const generation=useRef(0);const now=usePlannerClock();
 const [tab,setTab]=useState<'personal'|'batches'>('personal');
 useEffect(()=>{setTab('personal')},[o]);
 async function load(){
  const id=++generation.current;
  if(!navigator.onLine){setData(null);setFetchedAt('');setLoading(false);setError('A connection is required to verify your teacher account and fetch your timetable.');return;}
  setLoading(true);
  try{const result=await rpc<Portal>('cp_teacher_portal',{o,w});if(id===generation.current&&navigator.onLine){const old=previous.current;if(old&&old.weekStart===result.weekStart&&old.teacherId===result.teacherId){const delta=compareRevision(old.entries,result.entries);if(delta.addedOrChanged.length||delta.removedOrChanged)setChanges(delta)}else setChanges(null);previous.current=result;setData(result);setFetchedAt(new Date().toISOString());setError('')}}catch(x){if(id===generation.current){setData(null);setFetchedAt('');setError(String(x))}}finally{if(id===generation.current)setLoading(false)}
 }
 useEffect(()=>{
  previous.current=null;setChanges(null);setData(null);setFetchedAt('');setReporting(null);void load();
  const t=setInterval(()=>void load(),60000);
  const onOffline=()=>{setOnline(false);generation.current++;previous.current=null;setChanges(null);setData(null);setFetchedAt('');setReporting(null);setLoading(false);setError('A connection is required to verify your teacher account and fetch your timetable.')};
  const onOnline=()=>{setOnline(true);void load()};
  window.addEventListener('offline',onOffline);window.addEventListener('online',onOnline);
  return()=>{clearInterval(t);window.removeEventListener('offline',onOffline);window.removeEventListener('online',onOnline);generation.current++};
 },[o,w]);
 async function leave(){
  if(!online)return;
  const start=utcFromLocal(s),end=utcFromLocal(e);if(!start||!end||Date.parse(start)>=Date.parse(end)||!reason.trim()){setError('Enter a valid leave period and reason.');return}
  setBusy(true);try{await rpc('cp_request_leave',{o,s:start,e:end,reason:reason.trim()});setS('');setE('');setReason('');setNotice('Leave request submitted for academic manager approval.');await load()}catch(x){setError(String(x))}finally{setBusy(false)}
 }
 async function confirmStatus(){
  if(!reporting||!online)return;setBusy(true);
  try{await rpc('cp_confirm_session',{o,e:reporting.id,s:status,n:note.trim()});setReporting(null);setNote('');setNotice('Session status recorded. Published timetable is unchanged.');await load()}catch(x){setError(String(x))}finally{setBusy(false)}
 }
 const lessons:PortalLesson[]=(data?.entries??[]).map(x=>({id:x.id,title:x.title,subject:x.subject,start:x.start,end:x.end,status:x.status,actual:x.actual,updated:!!changes?.addedOrChanged.includes(x.id),detail:[[x.batches.join(', '),x.branch].filter(Boolean).join(' · '),x.rooms.length?'Room: '+x.rooms.join(', '):'']}));
 const totals=teacherWeekSummary(data?.entries??[],now);
 function beginReport(item:PortalLesson){const entry=data?.entries.find(x=>x.id===item.id);if(!entry||entry.status==='cancelled'||!online)return;setReporting(entry);setStatus(Date.parse(entry.start)<=now?'confirmed_completed':'timing_change_requested');setNote('')}
 const brand=safeBranding(data?.branding);
 return <section className="portal-scope teacher-portal-print" data-brand-accent={brand.accent?'true':undefined} style={brandingStyle(brand)}>
  <PortalHero branding={brand} title={t("My timetable")} subtitle={[brand.appName,data?.teacher??'Teacher portal','Published schedule and personal leave requests'].filter(Boolean).join(' · ')} entries={lessons} now={now} available={!!data} status={data?t('Published timetable'):t('Teacher workspace')}>{!!data&&tab==='personal'&&<button className="secondary" onClick={()=>window.print()}><Printer size={16}/>{t("Print / PDF")}</button>}</PortalHero>
  <div className="teacher-portal-tabs teacher-print-hide" role="group" aria-label="Teacher workspace views"><button type="button" className={tab==='personal'?'teacher-tab-selected':'secondary'} aria-pressed={tab==='personal'} onClick={()=>setTab('personal')}><CalendarDays size={17}/>{t("My timetable")}</button><button type="button" className={tab==='batches'?'teacher-tab-selected':'secondary'} aria-pressed={tab==='batches'} onClick={()=>setTab('batches')}><BookOpen size={17}/>{t("Batch timetables")}</button></div>
  {tab==='batches'?<TeacherBatchDirectory o={o} online={online}/>:<>
  <PortalWeekNav value={w} weekStart={data?.weekStart??w} onWeek={setW} onCurrent={()=>setW(monday())} disabled={!online} meta={<><strong>{data?'Published week of '+data.weekStart:'Personal published timetable'}</strong>{fetchedAt&&<span>Last fetched {new Date(fetchedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} (IST)</span>}</>}/>
  {error&&<div className="portal-alert error" role="alert">{!online&&<WifiOff size={18}/>}<span>{error}</span></div>}{notice&&<p className="portal-alert" role="status">{notice}</p>}
  {data&&changes&&<div className="portal-alert teacher-print-hide" role="status"><span>Schedule changed since your last check: {changes.addedOrChanged.length} added or changed sessions, {changes.removedOrChanged} previous sessions removed or changed.</span><button className="secondary" onClick={()=>setChanges(null)}>Dismiss</button></div>}
  {!!data&&<div className="teacher-summary teacher-print-hide" aria-label="Selected published week summary"><div className="portal-card"><CalendarDays size={19}/><span>{t("Today")}</span><strong>{totals.today}</strong><small>{t("Scheduled")}</small></div><div className="portal-card"><CalendarDays size={19}/><span>{t("Selected week")}</span><strong>{totals.weekly}</strong><small>{t("Assigned sessions")}</small></div><div className="portal-card"><CheckCircle2 size={19}/><span>{t("Confirmed")}</span><strong>{totals.confirmed}</strong><small>{t("Actual completed")}</small></div><div className="portal-card"><CalendarX2 size={19}/><span>{t("Cancelled")}</span><strong>{totals.cancelled}</strong><small>{t("Published sessions")}</small></div></div>}
  {loading&&!data?<div className="portal-card empty">Loading your schedule…</div>:data&&<>
   <div className="portal-workspace"><div><PortalAgenda weekStart={data.weekStart} entries={lessons} now={now} onReport={online?beginReport:undefined}/>{data.entries.length===0&&<p className="portal-alert">{t("No published sessions for this week.")}</p>}</div>
   <aside className="portal-side teacher-print-hide">
    <div className="portal-card"><h2>Request leave</h2><p>Choose a start and end in India time. Approval is managed independently of published schedule changes.</p><form className="portal-leave-fields" onSubmit={x=>{x.preventDefault();void leave()}}><label>Starts (IST)<input required type="datetime-local" value={s} onChange={x=>setS(x.target.value)}/></label><label>Ends (IST)<input required type="datetime-local" value={e} onChange={x=>setE(x.target.value)}/></label><label>Reason<textarea required maxLength={500} value={reason} onChange={x=>setReason(x.target.value)}/></label><button disabled={busy||!online}><Send size={16}/> Submit leave request</button></form></div>
    <div className="portal-card"><h2>Leave history</h2><p>Your own recorded requests and their current approval state.</p>{data.leaves.map(x=><article className="portal-leave-record" key={x.id}><small>{localTime(x.start).replace('T',' ')} – {localTime(x.end).replace('T',' ')}</small><span>{x.reason}</span><span className="portal-leave-state">{x.state}</span></article>)}{!data.leaves.length&&<p>No leave requests yet.</p>}</div>
   </aside></div>
  </>}
  </>}
  {reporting&&<div className="overlay teacher-print-hide portal-report-overlay"><div className="modal card"><div className="page-head"><h2>Report session status</h2><button className="secondary" onClick={()=>setReporting(null)}>Close</button></div><p>{reporting.subject??reporting.title} · {formatTime(reporting.start)}</p><label>Status<select value={status} onChange={x=>setStatus(x.target.value)}>{Date.parse(reporting.start)<=now&&<option value="confirmed_completed">Confirm completed</option>}<option value="reported_cancelled">Report cancellation</option><option value="timing_change_requested">Request timing change</option></select></label><label>Note<textarea value={note} maxLength={500} onChange={x=>setNote(x.target.value)}/></label><button disabled={busy||!online} onClick={()=>void confirmStatus()}>Submit status</button></div></div>}
 </section>
}
