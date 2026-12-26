import {CalendarDays,ChevronLeft,ChevronRight,Clock3,GraduationCap,LockKeyhole,MapPin,Moon,Plus,Sun,Sunrise,Users,Building2,CheckSquare,Square,ChevronRight as OpenIcon} from 'lucide-react';
import type {DragEvent} from 'react';
import type {Session,ScheduleVersion} from '../../../packages/shared-types';
import type {Master} from './api';
import {isoDay,localTime,mins,label,names} from './studioUtils';
import SessionGestureHandles from './SessionGestureHandles';
import type {GestureMode} from './draftEditing';
import {quickAdjustments} from './mobileAdjustments';

type PeriodId='morning'|'afternoon'|'evening';
const periods=[{id:'morning' as const,title:'Morning',Icon:Sunrise,description:'Before noon'},{id:'afternoon' as const,title:'Afternoon',Icon:Sun,description:'12:00 – 17:00'},{id:'evening' as const,title:'Evening',Icon:Moon,description:'From 17:00'}];
const palettes=['indigo','sky','mint','lilac','peach'] as const;
export function agendaPeriod(e:Session,zone:string):PeriodId {
 const hour=Number(localTime(e.start,zone).slice(11,13));
 return hour<12?'morning':hour<17?'afternoon':'evening';
}
export function groupAgenda(entries:Session[],day:string,zone:string) {
 const sorted=entries.filter(e=>isoDay(e.start,zone)===day).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||Date.parse(a.end)-Date.parse(b.end)||a.id.localeCompare(b.id));
 return periods.map(p=>({...p,entries:sorted.filter(e=>agendaPeriod(e,zone)===p.id)}));
}
export const dayLabel=(day:string)=>new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
const shortWeekday=(day:string)=>new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
const toneFor=(e:Session,exam:boolean)=>{
 if(exam)return 'rose';
 const key=e.subjectId||e.typeId||e.id;
 const hash=[...key].reduce((h,c)=>((h*31+c.charCodeAt(0))>>>0),0);
 return palettes[hash%palettes.length];
};
const displayDuration=(minutes:number)=>minutes>=60?`${Math.floor(minutes/60)}h${minutes%60?' '+Math.round(minutes%60)+'m':''}`:`${Math.round(minutes)}m`;
type Props={
 m:Master;version:ScheduleVersion;day:string;days:string[];entries:Session[];canEdit:boolean;
 teacherText:(s:Session)=>string;isExam:(s:Session)=>boolean;
 onSelectDay:(day:string)=>void;onPrevious:()=>void;onNext:()=>void;canPrevious:boolean;canNext:boolean;
 onOpen:(s:Session)=>void;onCreate:(day:string,time?:string)=>void;
 onDrop:(ev:DragEvent,day:string)=>void;
 selecting?:boolean;selectedIds?:Set<string>;arranging?:boolean;onGesture?:(session:Session,mode:GestureMode)=>void;
};
export default function AcademicPlanner({m,version,day,days,entries,canEdit,teacherText,isExam,onSelectDay,onPrevious,onNext,canPrevious,canNext,onOpen,onCreate,onDrop,selecting=false,selectedIds,arranging=false,onGesture}:Props){
 const groups=groupAgenda(entries,day,m.timezone);
 const dayEntries=groups.flatMap(g=>g.entries);
 const scheduled=dayEntries.filter(e=>e.status!=='cancelled');
 const now=new Date().toISOString();
 const today=isoDay(now,m.timezone);
 const next=day===today?scheduled.find(e=>Date.parse(e.start)>=Date.parse(now)):scheduled[0];
 const current=day===today?scheduled.filter(e=>Date.parse(e.start)<=Date.parse(now)&&Date.parse(e.end)>Date.parse(now)):[];
 const counts=new Map<string,number>();
 for(const e of entries){const d=isoDay(e.start,m.timezone);counts.set(d,(counts.get(d)??0)+1);}
 return <div className="academic-planner">
  <section className="planner-calendar card" aria-label="Planner calendar">
   <div className="planner-calendar-heading">
    <div className="planner-date-title"><span className="planner-kicker"><CalendarDays size={14}/> ACADEMIC PLANNER</span><h2>{dayLabel(day).replace(/,? \d{4}$/,'')}</h2><p>{day===today?'Today · ':''}{dayEntries.length?dayEntries.length+' '+(dayEntries.length===1?'session':'sessions')+' on your timetable':'No sessions on this day'}</p></div>
    <div className="planner-date-controls">
     <button className="secondary planner-date-arrow" aria-label="Previous day" title="Previous day" disabled={!canPrevious} onClick={onPrevious}><ChevronLeft size={20}/></button>
     <label className="planner-date-field"><span>Choose date</span><input aria-label="Planner date" type="date" value={day} onChange={e=>e.target.value&&onSelectDay(e.target.value)}/></label>
     <button className="secondary planner-date-arrow" aria-label="Next day" title="Next day" disabled={!canNext} onClick={onNext}><ChevronRight size={20}/></button>
    </div>
   </div>
   <div className="planner-week-strip" aria-label="Days in the selected week">
    {days.map(d=><button className={d===day?'planner-date-chip selected':'planner-date-chip'} key={d} type="button" aria-label={dayLabel(d)} aria-pressed={d===day} aria-current={d===today?'date':undefined} onClick={()=>onSelectDay(d)} onDragOver={e=>{if(canEdit)e.preventDefault()}} onDrop={e=>{if(canEdit)onDrop(e,d)}}>
      <span>{shortWeekday(d)}</span><strong>{Number(d.slice(8,10))}</strong><small>{counts.get(d)??0}<span className="planner-count-word"> cls</span></small>
    </button>)}
   </div>
   <div className="planner-calendar-foot"><span><span className="planner-live-dot"/> {version.state.replaceAll('_',' ')} · revision {version.revision}</span><span>{m.timezone.replaceAll('_',' ')}</span></div>
  </section>
  <div className="planner-content-grid">
   <section className="planner-day card" aria-label="Daily academic timeline">
    <div className="planner-section-title"><div><span className="planner-kicker">THE SCHEDULE</span><h2>Your day</h2><p>Classes in start-time order · local time</p></div>{canEdit&&<button type="button" className="secondary planner-add-today" aria-label="Add class to selected day" onClick={()=>onCreate(day)}><Plus size={17}/><span>Add class</span></button>}</div>
    {groups.map(({id,title,description,Icon,entries:groupEntries})=><section className={'planner-period planner-period-'+id} key={id} aria-label={title}>
     <div className="planner-period-heading"><span className="planner-period-icon"><Icon size={18}/></span><div><h3>{title}</h3><small>{description}</small></div><span className="planner-period-count">{groupEntries.length} {groupEntries.length===1?'class':'classes'}</span></div>
     {groupEntries.length?<ol className="planner-timeline">{groupEntries.map(e=>{
      const exam=isExam(e),start=localTime(e.start,m.timezone).slice(11,16),end=localTime(e.end,m.timezone).slice(11,16),type=label(m.sessionTypes,e.typeId);
      const batches=e.batchIds.map(b=>m.batches.find(x=>x.id===b)?.code||m.batches.find(x=>x.id===b)?.name||'Unknown').join(', ');
      const subject=e.subjectId?label(m.subjects,e.subjectId):'No subject';
      const adjustments=canEdit&&!selecting&&!arranging&&onGesture?quickAdjustments(e,version,m):[];
      return <li className="planner-row" key={e.id}>
       <div className="planner-time"><strong>{start}</strong><span>{end}</span></div>
       <div className="planner-session-cell"><button type="button" aria-pressed={selecting?!!selectedIds?.has(e.id):undefined} className={`session planner-event planner-event-${toneFor(e,exam)}${e.status==='cancelled'?' cancelled':''}${selecting&&selectedIds?.has(e.id)?' studio-selected':''}`} draggable={canEdit&&!e.locked&&!selecting} onDragStart={ev=>ev.dataTransfer.setData('text/plain',e.id)} onClick={()=>onOpen(e)}>
        <span className="planner-event-top">{selecting&&<span className="session-select-indicator" aria-label={e.locked?'Locked; cannot select':selectedIds?.has(e.id)?'Selected':'Not selected'}>{e.locked?<LockKeyhole size={15}/>:selectedIds?.has(e.id)?<CheckSquare size={16}/>:<Square size={16}/>}</span>}<span className="planner-event-type">{exam?(type==='—'?'Examination':'Examination · '+type):type==='—'?'Session':type}</span><span className="planner-event-time">{start}–{end}</span></span>
        <span className="planner-event-title">{e.title||subject}</span>
        {e.title&&e.title!==subject&&e.subjectId&&<span className="planner-event-subject">{subject}</span>}
        <span className="planner-event-meta"><span><Users size={14}/>{batches||'Unassigned batch'}</span><span><GraduationCap size={15}/>{teacherText(e)||'Unassigned teacher'}</span><span><MapPin size={14}/>{e.roomIds.length?names(m.rooms,e.roomIds):'Room unassigned'}</span></span>
        <span className="planner-event-foot"><span><Clock3 size={12}/>{displayDuration(mins(e))}</span><span className="planner-event-state">{e.locked&&<span><LockKeyhole size={12}/>Locked</span>}{e.status==='cancelled'?<span>Cancelled</span>:e.actualStatus?<span>{e.actualStatus.replaceAll('_',' ')}</span>:<span>{e.status==='confirmed_completed'?'Confirmed':version.state.replaceAll('_',' ')}</span>}</span><OpenIcon size={15}/></span>
       </button>{arranging&&canEdit&&!e.locked&&onGesture&&<SessionGestureHandles entry={e} version={version} m={m} onPreview={onGesture} onEdit={()=>onOpen(e)}/>}
       {!!adjustments.length&&<div className="planner-mobile-adjust"><label><span>Quick edit</span><select aria-label={'Quick edit '+(e.title||'session')} value="" onChange={ev=>{const choice=adjustments.find(a=>a.key===ev.target.value);if(choice)onGesture?.(choice.entry,choice.mode)}}><option value="">Move or resize…</option>{adjustments.map(a=><option key={a.key} value={a.key}>{a.label}</option>)}</select></label></div>}</div>
      </li>
     })}</ol>:<div className="planner-period-empty"><span>No {title.toLowerCase()} sessions</span>{canEdit&&<button className="text-button" type="button" onClick={()=>onCreate(day,id==='morning'?'08:00':id==='afternoon'?'13:00':'17:00')} aria-label={'Add '+title.toLowerCase()+' session'}><Plus size={14}/> Add</button>}</div>}
    </section>)}
   </section>
   <aside className="planner-summary card" aria-label="Selected day overview">
    <span className="planner-kicker">DAY AT A GLANCE</span><h2>{day===today?'Today’s plan':'Day overview'}</h2><p>{dayLabel(day)}</p>
    <div className="planner-metrics">
      <div className="planner-metric planner-metric-lilac"><CalendarDays size={18}/><strong>{scheduled.length}</strong><span>Scheduled sessions</span></div>
      <div className="planner-metric planner-metric-sky"><Clock3 size={18}/><strong>{displayDuration(scheduled.reduce((n,e)=>n+mins(e),0))}</strong><span>Total session time</span></div>
      <div className="planner-metric planner-metric-mint"><Building2 size={18}/><strong>{new Set(scheduled.map(e=>e.branchId)).size}</strong><span>Branches</span></div>
      <div className="planner-metric planner-metric-peach"><CalendarDays size={18}/><strong>{scheduled.filter(isExam).length}</strong><span>Examinations</span></div>
    </div>
    <div className="planner-next"><span className="planner-kicker">{current.length?'SCHEDULED NOW':day===today?'UP NEXT':'FIRST SESSION'}</span>{current.length?current.map(e=><button className="secondary planner-next-session" key={e.id} onClick={()=>onOpen(e)}><span><strong>{e.title||label(m.subjects,e.subjectId)}</strong><small>{localTime(e.start,m.timezone).slice(11,16)} – {localTime(e.end,m.timezone).slice(11,16)}</small></span><OpenIcon size={16}/></button>):next?<button className="secondary planner-next-session" onClick={()=>onOpen(next)}><span><strong>{next.title||label(m.subjects,next.subjectId)}</strong><small>{localTime(next.start,m.timezone).slice(11,16)} – {localTime(next.end,m.timezone).slice(11,16)}</small></span><OpenIcon size={16}/></button>:<p>No {day===today?'upcoming':'scheduled'} sessions.</p>}</div>
    {!!(dayEntries.length-scheduled.length)&&<p className="planner-cancel-note">{dayEntries.length-scheduled.length} cancelled {dayEntries.length-scheduled.length===1?'session':'sessions'} shown separately in the timeline.</p>}
   </aside>
  </div>
 </div>
}
