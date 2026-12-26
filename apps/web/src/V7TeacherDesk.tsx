import {useState,type FormEvent} from 'react';
import {CalendarClock,Send} from 'lucide-react';
import {rpc} from './api';
import {PanelHeader,SectionHero,Pill,formatInstant,humanize} from './secondary-ui';
import {utcFromLocal,TZ} from './studioUtils';
import {type TeacherDesk,useV7Load,useWeek,StaffLoad,WeekChooser,ChangeRequestForm,OwnRequests} from './v7StaffUi';

type Props={o:string;report:(s:string)=>void};
export default function V7TeacherDesk(props:Props){return <TeacherDeskPage key={props.o} {...props}/>}
function TeacherDeskPage({o,report}:Props){
 const {week,setWeek}=useWeek(),{data,error,loading,reload}=useV7Load<TeacherDesk>('cp_v7_teacher_desk',o,week);
 const [branch,setBranch]=useState(''),[state,setState]=useState('unavailable'),[start,setStart]=useState(''),[end,setEnd]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[submitError,setSubmitError]=useState('');
 const zone=data?.timezone??TZ;
 async function submit(event:FormEvent){event.preventDefault();if(busy||!data)return;setSubmitError('');
 const s=utcFromLocal(start,zone),e=utcFromLocal(end,zone);
 if(!s||!e||Date.parse(s)>=Date.parse(e)||!note.trim()){setSubmitError('Enter a valid start, end and reason.');return}
 setBusy(true);try{await rpc('cp_v7_request_availability',{o,b:branch||null,s,e,a:state,n:note.trim()});setNote('');setStart('');setEnd('');report('Availability request submitted for review');reload()}catch(err){setSubmitError(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 }
 return <section className="cp-secondary">
 <SectionHero eyebrow="Teacher self-service" title="Availability & requests" description={(data?.teacher?data.teacher+' · ':'')+'Submit availability for approval and request changes to your own published classes. Leave and actual class completion remain in My timetable.'} icon={CalendarClock}/>
 <WeekChooser week={week} setWeek={setWeek} zone={zone}/>
 <StaffLoad loading={loading} error={error} reload={reload}/>
 {data&&<>
 <section className="sec-panel"><PanelHeader title="Submit availability" description="A manager must approve each interval before it becomes a scheduling rule. Approved leave is handled separately in My timetable." icon={CalendarClock}/>
 <form className="sec-form" onSubmit={submit}>
 <label>Availability state<select value={state} onChange={e=>setState(e.target.value)}><option value="available">Available</option><option value="preferred">Preferred</option><option value="unavailable">Unavailable</option><option value="reserved">Reserved</option></select></label>
 <label>Branch<select value={branch} onChange={e=>setBranch(e.target.value)}><option value="">All assigned branches</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <label>Starts ({zone})<input required type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Ends ({zone})<input required type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label>
 <label className="sec-span">Reason<textarea required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
 {submitError&&<p className="error" role="alert">{submitError}</p>}<button disabled={busy}><Send size={16}/> {busy?'Submitting…':'Submit for manager approval'}</button>
 </form></section>
 <section className="sec-panel"><PanelHeader title="Approved availability for this week" description="Scheduling uses these recorded intervals; pending requests are not active." icon={CalendarClock}/>
 {data.availability.length?data.availability.map(a=><div className="toolbar" key={a.id}><Pill tone="blue">{humanize(a.state)}</Pill><span>{a.branch??'All branches'} · {formatInstant(a.start,zone)} – {formatInstant(a.end,zone)}</span></div>):<p>No date-specific availability for this week.</p>}</section>
 <ChangeRequestForm o={o} sessions={data.sessions} zone={zone} reload={reload} report={report}/>
 <OwnRequests o={o} requests={data.requests} zone={zone} reload={reload} report={report}/>
 </>}
 </section>
}
