import {roomDisplay,labeledRooms} from './roomDirectory';
import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CalendarPlus,Clock3,Edit3,Info,Plus,Search,ShieldAlert,Trash2,X} from 'lucide-react';
import {saveRow,removeRow,type Master,type Row} from './api';
import type {AcademicEvent} from '../../../packages/shared-types';
import {EmptyState,formatInstant,humanize,Metric,PanelHeader,Pill,SectionHero} from './secondary-ui';

type Filter='all'|'blocking'|'info';
const categories=['holiday','examination','orientation','revision','special_event','admission','classroom_maintenance'];
const ist='Asia/Kolkata';
const dayKey=(s:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:ist,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));
const dayText=(s:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-IN',{timeZone:ist,...options}).format(new Date(s));
const local=(s:string)=>new Date(new Date(s).getTime()+330*60000).toISOString().slice(0,16);
export function eventScopes(e:AcademicEvent,m:Master){
 const list:string[]=[];
 if(e.branchId)list.push(m.branches.find(b=>b.id===e.branchId)?.name??'Unknown branch');
 else list.push('All branches');
 for(const id of e.teacherIds??[])list.push(m.teachers.find(t=>t.id===id)?.name??'Unknown teacher');
 for(const id of e.batchIds??[])list.push(m.batches.find(b=>b.id===id)?.name??'Unknown batch');
 for(const id of e.roomIds??[]){const room=m.rooms.find(r=>r.id===id);list.push(room?roomDisplay(room):'Unknown room')};
 return list;
}
export function calendarGroups(events:AcademicEvent[]){const groups=new Map<string,AcademicEvent[]>();for(const e of [...events].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))){const key=dayKey(e.start);groups.set(key,[...(groups.get(key)??[]),e]);}return [...groups.values()];}

export default function CalendarEvents({o,m,report,refresh,readOnly=false}:{o:string;m:Master;report:(s:string)=>void;refresh:()=>Promise<void>;readOnly?:boolean}){
 const [form,setForm]=useState<Row|null>(null),[saving,setSaving]=useState(false),[deleting,setDeleting]=useState(''),[search,setSearch]=useState(''),[filter,setFilter]=useState<Filter>('all');
 const editRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{setForm(null);setSearch('');setFilter('all')},[o]);
 function reveal(f:Row){setForm(f);requestAnimationFrame(()=>editRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));}
 const create=()=>reveal({id:crypto.randomUUID(),title:'',category:'holiday',starts_at:'',ends_at:'',branch_id:'',teacher_id:'',batch_id:'',room_id:'',blocks_scheduling:true});
 const edit=(e:AcademicEvent)=>reveal({id:e.id,title:e.title,category:e.category??'special_event',starts_at:local(e.start),ends_at:local(e.end),branch_id:e.branchId??'',teacher_id:e.teacherIds?.[0]??'',batch_id:e.batchIds?.[0]??'',room_id:e.roomIds?.[0]??'',blocks_scheduling:e.blocksScheduling});
 const update=(key:string,val:string|boolean)=>setForm(f=>f?{...f,[key]:val}:f);
 async function save(){
  if(!form||readOnly||saving)return;
  setSaving(true);
  try{
   const data:Row={...form,title:String(form.title).trim()};
   for(const k of ['branch_id','teacher_id','batch_id','room_id'])data[k]=data[k]||null;
   for(const k of ['starts_at','ends_at'])if(String(data[k]??'').length===16)data[k]+=':00+05:30';
   if(!data.title||!Number.isFinite(Date.parse(data.starts_at))||!Number.isFinite(Date.parse(data.ends_at))||Date.parse(data.starts_at)>=Date.parse(data.ends_at))throw Error('Enter a title and valid start/end');
   await saveRow('academic_events',o,data);await refresh();setForm(null);report('Academic event saved; affected drafts are revalidated before approval. Published schedules are not silently modified.');
  }catch(e){report(String(e));}finally{setSaving(false)}
 }
 async function remove(e:AcademicEvent){if(readOnly||deleting||!confirm('Remove academic event?'))return;setDeleting(e.id);try{await removeRow('academic_events',o,e.id);await refresh();if(form?.id===e.id)setForm(null);report('Event removed')}catch(err){report(String(err))}finally{setDeleting('')}}
 const blocking=m.blockedEvents.filter(e=>e.blocksScheduling).length;
 const visible=m.blockedEvents.filter(e=>(filter==='all'||(filter==='blocking'?e.blocksScheduling:!e.blocksScheduling))&&(!search.trim()||[e.title,humanize(e.category??'special_event'),...eventScopes(e,m)].join(' ').toLowerCase().includes(search.trim().toLowerCase())));
 const groups=calendarGroups(visible);
 const editing=!!form&&m.blockedEvents.some(e=>e.id===form.id);
 return <section className="cp-secondary">
  <SectionHero eyebrow="Academic planning" title="Academic calendar" description="Plan holidays, examinations and temporary resource restrictions around your timetable." icon={CalendarDays} actions={!readOnly&&<button onClick={create}><Plus size={17}/> Add event</button>}/>
  <div className="sec-metrics"><Metric icon={CalendarDays} tone="violet" label="Calendar events" value={m.blockedEvents.length} caption="Recorded events"/><Metric icon={ShieldAlert} tone="peach" label="Schedule blocks" value={blocking} caption="Can affect draft scheduling"/><Metric icon={Info} tone="mint" label="Informational" value={m.blockedEvents.length-blocking} caption="Notes and academic dates"/></div>
  {!readOnly&&form&&<div className="sec-panel" ref={editRef}><PanelHeader title={editing?'Edit event':'New academic event'} description="Choose the interval and who or what it affects. Times are in IST." icon={CalendarPlus} actions={<button className="sec-icon-button" aria-label="Close event editor" onClick={()=>setForm(null)} disabled={saving}><X size={18}/></button>}/>
   <form className="sec-form" onSubmit={e=>{e.preventDefault();void save()}}>
    <label>Event title<input autoFocus required value={form.title} onChange={e=>update('title',e.target.value)} placeholder="Examination, holiday or another event"/></label>
    <label>Category<select value={form.category} onChange={e=>update('category',e.target.value)}>{categories.map(x=><option key={x} value={x}>{humanize(x)}</option>)}</select></label>
    <label>Start (IST)<input required type="datetime-local" value={form.starts_at} onChange={e=>update('starts_at',e.target.value)}/></label>
    <label>End (IST)<input required type="datetime-local" value={form.ends_at} onChange={e=>update('ends_at',e.target.value)}/></label>
    {[{key:'branch_id',name:'Branch',options:m.branches},{key:'teacher_id',name:'Teacher',options:m.teachers},{key:'batch_id',name:'Batch',options:m.batches},{key:'room_id',name:'Room',options:labeledRooms(m.rooms)}].map(f=><label key={f.key}>{f.name}<select value={form[f.key]} onChange={e=>update(f.key,e.target.value)}><option value="">{f.key==='branch_id'?'All branches':'Any'}</option>{f.options.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>)}
    <label className="sec-switch sec-span"><input type="checkbox" checked={form.blocks_scheduling} onChange={e=>update('blocks_scheduling',e.target.checked)}/><span><strong>Blocks scheduling</strong><small>Turn off for informational dates that do not restrict lessons.</small></span></label>
    <div className="sec-callout"><Info size={17}/><p>With no resource selected, the selected branch or all branches are blocked. Otherwise the event blocks any selected resource in scope. Published timetables remain unchanged.</p></div>
    <div className="sec-actions"><button disabled={saving}>{saving?'Saving event…':'Save event'}</button><button className="secondary" type="button" disabled={saving} onClick={()=>setForm(null)}>Cancel</button></div>
   </form>
  </div>}
  <div className="sec-panel">
   <PanelHeader title="Event agenda" description="Events arranged in date order, with their resource scope and time interval." icon={CalendarDays} actions={<Pill tone="neutral">{visible.length} {visible.length===1?'event':'events'}</Pill>}/>
   <div className="sec-filter-line"><div className="sec-tabs" aria-label="Filter calendar events">{([['all','All'],['blocking','Blocks'],['info','Information']] as const).map(([k,n])=><button key={k} type="button" className="sec-tab" aria-pressed={filter===k} onClick={()=>setFilter(k)}>{n}</button>)}</div><div className="sec-search"><Search size={17} aria-hidden="true"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find an event…" aria-label="Search calendar events"/></div></div>
   {!groups.length?<EmptyState icon={CalendarDays} title={m.blockedEvents.length?'No matching events':'No events yet'} description={m.blockedEvents.length?'Try another search or choose all events.':'Add holidays or special academic events as needed.'} action={!readOnly&&!m.blockedEvents.length?<button onClick={create}><Plus size={16}/> Add first event</button>:undefined}/>:<div className="sec-agenda">{groups.map(g=><section className="sec-day" key={dayKey(g[0].start)} aria-label={dayText(g[0].start,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}><div className="sec-day-label"><strong>{dayText(g[0].start,{day:'numeric',month:'short'})}</strong><span>{dayText(g[0].start,{weekday:'short'})}, {dayText(g[0].start,{year:'numeric'})}</span></div><div className="sec-events">{g.map(e=><article className="sec-event" key={e.id}><span className={'sec-event-dot'+(!e.blocksScheduling?' info':'')} aria-hidden="true"/><div className="sec-event-main"><strong>{e.title}</strong><p><Clock3 size={13} aria-hidden="true"/> {formatInstant(e.start)} – {formatInstant(e.end)}</p><p>{eventScopes(e,m).join(' · ')}</p><div className="sec-event-meta"><Pill tone="violet">{humanize(e.category??'special_event')}</Pill><Pill tone={e.blocksScheduling?'peach':'mint'}>{e.blocksScheduling?'Blocks scheduling':'Informational'}</Pill></div></div>{!readOnly&&<div className="sec-actions"><button className="secondary" onClick={()=>edit(e)} disabled={saving||!!deleting}><Edit3 size={15}/> Edit</button><button className="danger" aria-label={'Remove '+e.title} disabled={saving||!!deleting} onClick={()=>void remove(e)}><Trash2 size={15}/> {deleting===e.id?'Removing…':'Remove'}</button></div>}</article>)}</div></section>)}</div>}
  </div>
 </section>
}
