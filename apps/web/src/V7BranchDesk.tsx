import {useState} from 'react';
import {Building2,CalendarDays,Users} from 'lucide-react';
import {PanelHeader,SectionHero,Pill,formatInstant} from './secondary-ui';
import {TZ} from './studioUtils';
import {type BranchDesk,type BranchResource,useV7Load,useWeek,StaffLoad,WeekChooser,ChangeRequestForm,OwnRequests} from './v7StaffUi';
type Props={o:string;report:(s:string)=>void};
export default function V7BranchDesk(props:Props){return <BranchPage key={props.o} {...props}/>}
function BranchPage({o,report}:Props){
 const {week,setWeek}=useWeek(),{data,loading,error,reload}=useV7Load<BranchDesk>('cp_v7_branch_desk',o,week);
 const [branch,setBranch]=useState(''),zone=data?.timezone??TZ;
 const filter=data?.branches.some(b=>b.id===branch)?branch:'';
 const resources=(r:BranchResource[])=>r.filter(x=>!filter||x.branchId===filter);
 const sessions=(data?.sessions??[]).filter(s=>!filter||s.branchId===filter);
 const branchLabel=(id:string)=>data?.branches.find(b=>b.id===id)?.name??'Assigned branch';
 return <section className="cp-secondary"><SectionHero eyebrow="Scoped branch workspace" title="Branch timetable desk" description="View only your assigned branches. You can review published schedules and request changes, without editing master data, drafts or publications." icon={Building2}/>
 <WeekChooser week={week} setWeek={setWeek} zone={zone}/><StaffLoad loading={loading} error={error} reload={reload}/>
 {data&&(!data.branches.length?<section className="sec-panel"><h2>No assigned branch</h2><p>An organisation owner must assign an active branch from Staff requests. No timetable or master records are available before assignment.</p></section>:<>
 <section className="sec-panel"><PanelHeader title="Assigned branches" icon={Building2}/><label>Branch filter<select value={filter} onChange={e=>setBranch(e.target.value)}><option value="">All assigned branches</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label></section>
 <section className="sec-panel"><PanelHeader title="Published sessions" description="Current published version for the selected week only." icon={CalendarDays}/>
 {sessions.length?<div style={{overflowX:'auto'}}><table><thead><tr><th>Timing</th><th>Class</th><th>Teacher</th><th>Classroom</th><th>Branch</th><th>Status</th></tr></thead><tbody>{sessions.map(s=><tr key={s.id}><td>{formatInstant(s.start,zone)} – {formatInstant(s.end,zone)}</td><td>{s.subject??s.title}<br/>{s.batchNames.join(', ')}</td><td>{s.teacherNames.join(', ')||'—'}</td><td>{s.roomNames.join(', ')||'—'}</td><td>{s.branch}</td><td><Pill tone={s.status==='cancelled'?'rose':'mint'}>{s.status}</Pill></td></tr>)}</tbody></table></div>:<p>No published classes for this selection.</p>}</section>
 <ChangeRequestForm o={o} sessions={sessions} zone={zone} reload={reload} report={report}/>
 <section className="sec-panel"><PanelHeader title="Assigned teachers, batches and classrooms" description="Contact details are not exposed. Ask an academic manager to change master records." icon={Users}/>
 <div className="sec-metrics"><div className="sec-panel"><h3>Teachers</h3>{resources(data.teachers).map(x=><p key={x.id+x.branchId}>{x.name} ({x.code}) · {branchLabel(x.branchId)}</p>)}{!resources(data.teachers).length&&<p>None assigned.</p>}</div><div className="sec-panel"><h3>Batches</h3>{resources(data.batches).map(x=><p key={x.id}>{x.name} ({x.code}) · {branchLabel(x.branchId)} · {x.strength??0} students</p>)}{!resources(data.batches).length&&<p>None assigned.</p>}</div><div className="sec-panel"><h3>Classrooms</h3>{resources(data.rooms).map(x=><p key={x.id}>{x.name} ({x.code}) · {branchLabel(x.branchId)} · {x.capacity??0} seats {x.active===false?'· Inactive':''}</p>)}{!resources(data.rooms).length&&<p>None assigned.</p>}</div></div></section>
 <OwnRequests o={o} requests={data.requests} zone={zone} reload={reload} report={report}/>
 </>)}</section>
}
