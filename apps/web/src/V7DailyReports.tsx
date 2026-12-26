import {useState} from 'react';
import {CalendarCheck2,CalendarClock,CheckCircle2,FileDown,Printer,XCircle} from 'lucide-react';
import type {Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {currentVersion,label} from './studioUtils';
import {actualStates,dailyCounts,dailyRows,dayInWeek,defaultDay,downloadCsv,type ActualState} from './v7FinderReports';
import {EmptyState,Metric,PanelHeader,Pill,SectionHero} from './secondary-ui';
type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(message:string)=>void;role?:string};
const headers=['Time from','Time to','Branch','Class','Session type','Subject','Batches','Teachers','Classrooms','Latest reported status'];
function tone(state:ActualState):'mint'|'rose'|'peach'|'neutral'{return state==='Confirmed completed'?'mint':state.includes('cancellation')?'rose':state==='Awaiting confirmation'||state==='Timing change requested'?'peach':'neutral'}
export default function V7DailyReports({m,versions,role}:Props){
 const published=[...versions].filter(v=>v.state==='published').sort((a,b)=>b.weekStart.localeCompare(a.weekStart)||b.revision-a.revision)[0];
 const [id,setId]=useState(published?.id??''),v=currentVersion(versions,id);
 const [day,setDay]=useState(v?defaultDay(v,m.timezone):''),[branch,setBranch]=useState(''),[filter,setFilter]=useState<ActualState|''>('');
 const actual=role==='owner'||role==='academic_manager';
 const date=v&&dayInWeek(day,v)?day:'';
 const data=v&&date?dailyRows(m,v,date,branch,Date.now(),actual):[];
 const counts=dailyCounts(data),visible=filter?data.filter(r=>r.state===filter):data;
 function setVersion(value:string){setId(value);const next=versions.find(x=>x.id===value);setDay(next?defaultDay(next,m.timezone):'');setFilter('')}
 function csv(){if(!v||!date)return;downloadCsv('daily-classes-'+date+'.csv',[
  ['ChronoPlan daily class report',date,'Version',v.state,'Week',v.weekStart,'Revision',v.revision,'Branch',label(m.branches,branch||null),'Filter',filter||'All statuses'],
  ['Actual status scope',actual?'Latest visible teacher reports; session-level, not attendance':'Schedule only: actual teacher reports not visible'],
  headers,...visible.map(r=>[r.from,r.to,r.branch,r.title,r.type,r.subject,r.batches,r.teachers,r.rooms,r.state])
 ]);}
 return <section className="cp-secondary">
  <SectionHero title="Daily class completion report" eyebrow="Academic analytics" description="Distinguish scheduled cancellations from teacher-reported status. Review actual completion and unresolved reports by branch and date." icon={CalendarCheck2} actions={<><button className="secondary" disabled={!date} onClick={csv}><FileDown size={16}/> CSV</button><button className="secondary" disabled={!date} onClick={()=>window.print()}><Printer size={16}/> Print / PDF</button></>}>
   {v&&<><span>{date||'Choose a day'} · {branch?label(m.branches,branch):'All branches'}</span><Pill tone={v.state==='published'?'mint':'violet'}>{v.state} · r{v.revision}</Pill></>}
  </SectionHero>
  {!v?<div className="sec-panel"><EmptyState icon={CalendarCheck2} title="No timetable versions" description="Create a timetable before preparing daily reports."/></div>:<>
  <div className="sec-panel"><PanelHeader title="Report scope" description="One row per normalised class, including combined batches and multiple teachers. A teacher report is not an attendance record or managerial approval." icon={CalendarClock}/><div className="sec-filters">
   <label>Timetable version<select value={v.id} onChange={e=>setVersion(e.target.value)}>{versions.map(x=><option value={x.id} key={x.id}>{x.weekStart} · {x.state} · r{x.revision}</option>)}</select></label>
   <label>Date<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label><label>Branch<select value={branch} onChange={e=>setBranch(e.target.value)}><option value="">All branches</option>{m.branches.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label>
   <label>Status filter<select value={filter} onChange={e=>setFilter(e.target.value as ActualState|'')}><option value="">All statuses</option>{actualStates.filter(x=>actual?x!=='Scheduled only':x==='Scheduled cancellation'||x==='Scheduled only').map(x=><option value={x} key={x}>{x}</option>)}</select></label>
  </div>{!date&&<p className="error" role="alert">Choose a date within the selected timetable’s week.</p>}{!actual&&<p>Schedule-only view: teacher status logs are visible to authorised academic managers, not this role.</p>}{v.state!=='published'&&<p>Draft/review/archived version selected. This may not represent the active published schedule; reported actual statuses may be absent.</p>}</div>
  {date&&<><div className="sec-metrics"><Metric icon={CalendarCheck2} label="Timetabled classes" value={data.length} caption="One row per combined session" tone="violet"/>{actual&&<Metric icon={CheckCircle2} label="Confirmed completed" value={counts['Confirmed completed']} caption="Latest reported session status" tone="mint"/>}<Metric icon={XCircle} label="Scheduled cancellations" value={counts['Scheduled cancellation']} caption="Cancelled in selected version" tone="rose"/>{actual&&<><Metric icon={XCircle} label="Reported cancellations" value={counts['Reported cancellation']} caption="Reported, not an approved timetable change" tone="peach"/><Metric icon={CalendarClock} label="Awaiting confirmation" value={counts['Awaiting confirmation']} caption="Time elapsed without latest completion report" tone="blue"/><Metric icon={CalendarClock} label="Timing change requested" value={counts['Timing change requested']} caption="Reported change, not a revised schedule" tone="peach"/></>}</div>
   <div className="sec-panel"><PanelHeader title={visible.length+' classes in selected status filter'} description="Times use the organisation’s configured timezone. Metrics above reflect date/branch scope, independent of the status filter." icon={CalendarCheck2}/>
   {visible.length?<div className="sec-table-wrap"><table className="sec-table" aria-label="Daily class completion and cancellation report"><thead><tr><th>Time</th><th>Class</th><th>Branch / Batches</th><th>Teachers / Rooms</th><th>Status</th></tr></thead><tbody>{visible.map(r=><tr key={r.id}><td data-label="Time">{r.from} – {r.to}</td><td data-label="Class"><strong>{r.title}</strong><small>{r.type} · {r.subject}</small></td><td data-label="Branch / Batches"><strong>{r.branch}</strong><small>{r.batches||'—'}</small></td><td data-label="Teachers / Rooms"><strong>{r.teachers||'—'}</strong><small>{r.rooms||'—'}</small></td><td data-label="Status"><Pill tone={tone(r.state)}>{r.state}</Pill></td></tr>)}</tbody></table></div>:<EmptyState icon={CalendarClock} title="No matching classes" description="Choose another day, branch or status filter."/>}</div></>}
  </>}
 </section>
}
