import {useEffect,useRef,useState} from 'react';
import {CalendarClock,RefreshCw} from 'lucide-react';
import {rpc,type Master} from './api';
import type {GenerationResult,Session,ScheduleVersion} from '../../../packages/shared-types';
import {formatTime,isoDay,names,label} from './studioUtils';
import AlternativeComparison from './AlternativeComparison';
import './automation.css';
type Run={id:string;kind:'weekly'|'leave';weekStart:string;sourceId?:string|null;draftId?:string|null;jobId?:string|null;state:string;jobStatus?:string|null;message?:string|null;createdAt:string};
type Settings={enabled:boolean;weekday:number;hour:number;nextRunAt?:string|null};
type Overview={settings:Settings;runs:Run[]};
type Result=GenerationResult&{repairReplacements?:Record<string,string>;alternativeProfile?:string};
type Detail={runId:string;draftId?:string;jobStatus?:string;result?:Result;sourceEntries:Session[];sourceMap:Record<string,string>;targetIds:string[]};
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export default function AutomationPanel({o,m,versions,refresh,report,onOpenDraft}:{o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(message:string)=>void;onOpenDraft:(id:string)=>void}){
 const [open,setOpen]=useState(false),[overview,setOverview]=useState<Overview|null>(null),[settings,setSettings]=useState<Settings>({enabled:false,weekday:5,hour:17}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<Detail|null>(null),[index,setIndex]=useState(0);
 const epoch=useRef(0);useEffect(()=>{setOpen(false);setOverview(null);setSelected(null);setError('');epoch.current++},[o]);
 async function load(){const key=++epoch.current;setBusy(true);setError('');try{const data=await rpc<Overview>('cp_automation_overview',{o});if(epoch.current===key){setOverview(data);setSettings(data.settings);if(selected){const detail=await rpc<Detail>('cp_automation_detail',{o,rid:selected.runId});if(epoch.current===key)setSelected(detail)}}}catch(e){if(epoch.current===key)setError(String(e))}finally{if(epoch.current===key)setBusy(false)}}
 async function task(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError(String(e))}finally{setBusy(false)}}
 const options=selected?.result?.alternatives?.length?selected.result.alternatives:[...(selected?.result?[selected.result]:[])];
 const candidate=options[index] as Result|undefined;
 const run=overview?.runs.find(r=>r.id===selected?.runId);
 const mapped=Object.entries(candidate?.repairReplacements??{}).map(([oldId,newId])=>({old:selected?.sourceEntries.find(e=>e.id===(selected.sourceMap[oldId]??oldId)),next:candidate?.entries.find(e=>e.id===newId)}));
 const ready=!!(run?.state==='queued'&&candidate&&['optimal','feasible'].includes(candidate.status)&&candidate.conflicts.length===0);
 const entryText=(s:Session)=>`${isoDay(s.start,m.timezone)} · ${formatTime(s.start,m.timezone)}–${formatTime(s.end,m.timezone)} · ${s.title||label(m.subjects,s.subjectId)} · ${names(m.batches,s.batchIds)}`;
 return <details className="card automation-panel print-hide" open={open} onToggle={e=>{const next=e.currentTarget.open;if(next&&!open)void load();setOpen(next)}}><summary><CalendarClock size={18}/> Intelligent scheduling automation <small>Manager review only</small></summary>{open&&<div className="automation-body">
 <div className="automation-heading"><div><h3>Weekly generation</h3><p>Generate next week's proposal from configured lecture requirements. Existing timetables are never overwritten and nothing is automatically published.</p></div><button type="button" className="secondary" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/> Refresh automation</button></div>
 {error&&<p role="alert" className="error">{error}</p>}
 {overview&&<><div className="automation-settings">
 <label className="automation-checkbox"><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable weekly generation</label>
 <label>Day<select value={settings.weekday} onChange={e=>setSettings({...settings,weekday:Number(e.target.value)})}>{days.map((d,i)=><option value={i+1} key={d}>{d}</option>)}</select></label>
 <label>Hour ({m.timezone})<select value={settings.hour} onChange={e=>setSettings({...settings,hour:Number(e.target.value)})}>{Array.from({length:24},(_,i)=><option value={i} key={i}>{String(i).padStart(2,'0')}:00</option>)}</select></label>
 <button disabled={busy} type="button" onClick={()=>void task(async()=>{await rpc('cp_set_automation',{o,enabled:settings.enabled,d:settings.weekday,h:settings.hour});await load();report('Weekly automation settings saved')})}>Save schedule</button></div>
 {overview.settings.nextRunAt&&<p>Next scheduled run: {isoDay(overview.settings.nextRunAt,m.timezone)} · {formatTime(overview.settings.nextRunAt,m.timezone)} local time</p>}
 <p className="automation-small">Automatic dispatch requires the separately configured server cron. Approved leave queues an exact-slot repair proposal for future affected sessions, including published schedules; published entries remain unchanged while you review.</p>
 <h3>Recent automatic proposals</h3>
 {overview.runs.length===0?<p>No automatic proposals have been queued.</p>:<div className="automation-run-list">{overview.runs.map(r=><article key={r.id}><div><strong>{r.kind==='weekly'?'Next-week generation':'Approved leave repair'}</strong><small>{r.weekStart} · {r.state}{r.jobStatus?' · '+r.jobStatus:''}</small>{r.message&&<small>{r.message}</small>}</div><div className="toolbar">{r.jobId&&<button className="secondary" disabled={busy} onClick={()=>void task(async()=>{setSelected(await rpc<Detail>('cp_automation_detail',{o,rid:r.id}));setIndex(0)})}>Review proposal</button>}{r.draftId&&versions.some(v=>v.id===r.draftId)&&<button className="secondary" disabled={busy} onClick={()=>onOpenDraft(r.draftId!)}>Open draft</button>}{['pending','queued','error','skipped'].includes(r.state)&&<button className="secondary" disabled={busy} onClick={()=>{if(confirm('Dismiss this proposal? Any existing draft or published timetable will remain unchanged.'))void task(async()=>{await rpc('cp_dismiss_automation',{o,rid:r.id});setSelected(null);await load()})}}>Dismiss</button>}</div></article>)}</div>}</>}
 {selected&&<div className="automation-review"><div className="automation-heading"><h3>Review automatic proposal</h3><button className="secondary" type="button" onClick={()=>setSelected(null)}>Close review</button></div>{!candidate?<p>{selected.jobStatus==='queued'||selected.jobStatus==='running'?'Generation is pending or running. Use Refresh automation after the server finishes.':'No valid result is ready. Review the job status and master information.'}</p>:<>
 <AlternativeComparison results={options} index={index} onSelect={setIndex}/>
 {run?.kind==='leave'&&mapped.length>0&&<><h4>Exact-slot substitutions</h4><div className="table-wrap"><table><thead><tr><th>Affected session</th><th>Original teacher(s)</th><th>Proposed teacher(s)</th></tr></thead><tbody>{mapped.map(({old,next},i)=><tr key={i}><td>{old?entryText(old):'Source changed; regenerate'}</td><td>{old?names(m.teachers,old.teacherIds):'—'}</td><td>{next?names(m.teachers,next.teacherIds):'—'}</td></tr>)}</tbody></table></div></>}
 {candidate.conflicts.map((c,i)=><p key={i} className="error">{c.message}</p>)}
 {candidate.unmet.map(u=><p key={u.requirementId}>{label(m.subjects,m.requirements.find(x=>x.id===u.requirementId)?.subjectId)}: {u.count} missing</p>)}
 <details className="automation-preview"><summary>Preview all {candidate.entries.length} proposed sessions</summary><div className="table-wrap"><table><thead><tr><th>Session</th><th>Teachers</th><th>Rooms</th></tr></thead><tbody>{[...candidate.entries].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)).map(s=><tr key={s.id}><td>{entryText(s)}</td><td>{names(m.teachers,s.teacherIds)}</td><td>{names(m.rooms,s.roomIds)}</td></tr>)}</tbody></table></div></details>
 <button type="button" disabled={busy||!ready} onClick={()=>{if(confirm('Apply this exact proposal to an editable draft? Published timetables will not change. The normal manager review, approval and publication steps still apply.'))void task(async()=>{await rpc('cp_apply_automation',{o,rid:selected.runId,option_index:index});await refresh();await load();setSelected(null);report('Proposal applied to draft; review and approval still required.')})}}>Apply reviewed proposal to draft</button>
 </>}</div>}
 </div>}</details>
}
