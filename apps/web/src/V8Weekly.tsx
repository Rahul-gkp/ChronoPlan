import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarPlus,ArrowRight,CheckCircle2,ClipboardCheck,DoorOpen,RefreshCw,ShieldCheck,StopCircle,TriangleAlert,Users,LockKeyhole,CalendarRange} from 'lucide-react';
import type {Conflict,ScheduleVersion,Session} from '../../../packages/shared-types';
import {rpc,scheduler} from './api';
import {PanelHeader,Pill,SectionHero} from './secondary-ui';
import ReviewPublishDialog,{QuickPublishCard} from './ReviewPublishDialog';
import {addDay,formatTime,isoDay,roomRows,teacherRows,label,names} from './studioUtils';
import {checkPatternSource,previousPattern,reviewPattern,type PatternSource,type TemplateMeta} from './v9WeeklyPattern';
import {compareWeeklyPattern,contextChecked,contextMaster,validPreview,weeklyReadiness,weekMissing,weeklyStages,targetLabel,roomLabel,type RunControl,type StageProgress,type WeeklyContext} from './v8Weekly';
import './v8-weekly.css';

type Props={o:string;role?:string;autoGenerate?:boolean;onAutoConsumed?:()=>void;refresh:()=>Promise<void>;report:(message:string)=>void;onConfigure:()=>void;onStudio:(id?:string,repair?:boolean)=>void};
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
export default function V8Weekly({o,role,autoGenerate,onAutoConsumed,refresh,report,onConfigure,onStudio}:Props){
 const [context,setContext]=useState<WeeklyContext|null>(null),[checks,setChecks]=useState<Conflict[]|null>(null),[status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[lines,setLines]=useState<StageProgress[]>([]),[reasons,setReasons]=useState<Record<string,string>>({}),[acceptMissing,setAcceptMissing]=useState(false),[review,setReview]=useState<ScheduleVersion|null>(null),[confirmRooms,setConfirmRooms]=useState(false);
 const [referenceMode,setReferenceMode]=useState<'rules'|'prior'|'template'>('rules'),[templates,setTemplates]=useState<TemplateMeta[]>([]),[templateId,setTemplateId]=useState(''),[templateReference,setTemplateReference]=useState<PatternSource|null>(null),[referenceLoading,setReferenceLoading]=useState(false),[referenceError,setReferenceError]=useState(''),[patternAck,setPatternAck]=useState('');
 const referenceStamp=useRef(0);
 const active=useRef<RunControl|null>(null),mounted=useRef(false),refreshStamp=useRef(0),autoUsed=useRef(false);
 const manager=role==='owner'||role==='academic_manager',editor=manager||role==='operator';
 const ready=context?weeklyReadiness(context):null,m=context?contextMaster(context):null,v=context?.current??null,entries=v?.entries??[];
 const missing=context?weekMissing(context):[],missingCount=missing.reduce((sum,r)=>sum+r.count,0),target=context?.request.requirements.reduce((sum,r)=>sum+r.count,0)??0;
 const positive=entries.filter(e=>e.status!=='cancelled'),hasRooms=positive.filter(e=>e.roomIds.length>0).length;
 const compare=context?.previous?compareWeeklyPattern(context.previous.entries,entries,context.timezone):null;
 const reference=useMemo(()=>{
  if(!context||referenceMode==='rules')return {review:null,error:''};
  const source=referenceMode==='prior'?previousPattern(context):templateReference;
  if(!source)return {review:null,error:''};
  try{return {review:reviewPattern(context,source),error:''}}catch(e){return {review:null,error:errorText(e)}}
 },[context,referenceMode,templateReference]);
 const pattern=reference.review,referenceConfirmed=referenceMode==='rules'||!!pattern&&pattern.eligible.length>0&&patternAck===pattern.signature&&!referenceLoading&&!referenceError;
 const canStart=referenceConfirmed&&editor&&!!context&&!!ready&&!ready.fatal.length&&!context.activeWork&&context.versions.length<=1&&(!v||v.state==='draft')&&(!v||missingCount>0);
 const allowReview=!!v&&checks!==null&&!checks.some(c=>c.severity==='critical')&&!busy&&!context?.activeWork&&v.entries.length>0&&(!missingCount||acceptMissing);
 const live=()=>mounted.current;
 const say=(s:string)=>{if(live())setStatus(s)};
 const fail=(s:string)=>{if(live())setError(s)};
 async function checkVersion(c:WeeklyContext){
  if(!c.current)return null;
  const findings=await rpc<Conflict[]>('cp_validate_version',{o,v:c.current.id});
  if(!Array.isArray(findings))throw Error('Could not verify conflicts. Reload this review before publishing.');
  return findings;
 }
 async function fetchContext(){return contextChecked(await rpc<WeeklyContext>('cp_v8_weekly_context',{o}));}
 async function load(){
  if(active.current)return;const stamp=++refreshStamp.current;setLoading(true);setError('');setChecks(null);setAcceptMissing(false);setPatternAck('');
  void reloadTemplates();
  try{const c=await fetchContext();if(!live()||stamp!==refreshStamp.current)return;setContext(c);const f=await checkVersion(c);if(live()&&stamp===refreshStamp.current)setChecks(f)}catch(e){if(live()&&stamp===refreshStamp.current)setError(errorText(e))}finally{if(live()&&stamp===refreshStamp.current)setLoading(false)}
 }
 async function reloadTemplates(){
  try{const ts=await rpc<TemplateMeta[]>('cp_list_schedule_templates',{o});if(live()&&Array.isArray(ts))setTemplates(ts.filter(t=>t.active));}catch{/* Weekly generation still works using verified current rules. */}
 }
 function chooseMode(mode:'rules'|'prior'|'template'){referenceStamp.current++;setReferenceMode(mode);setPatternAck('');setReferenceError('');setTemplateId('');setTemplateReference(null);setReferenceLoading(false);}
 async function chooseTemplate(id:string){
  const seq=++referenceStamp.current;setTemplateId(id);setPatternAck('');setTemplateReference(null);setReferenceError('');setReferenceLoading(!!id);
  if(!id)return;
  try{const source=checkPatternSource(await rpc('cp_v9_template_reference',{o,template_id:id}),id);if(live()&&seq===referenceStamp.current)setTemplateReference(source)}catch(e){if(live()&&seq===referenceStamp.current)setReferenceError(errorText(e))}finally{if(live()&&seq===referenceStamp.current)setReferenceLoading(false)}
 }
 async function checkedPreference(c:WeeklyContext){
  if(referenceMode==='rules')return [] as Session[];
  try{
   if(!referenceConfirmed||!pattern)throw Error('Confirm the reviewed optional pattern, or choose current rules only.');
   const source=referenceMode==='prior'?previousPattern(c):checkPatternSource(await rpc('cp_v9_template_reference',{o,template_id:templateId}),templateId);
   if(!source)throw Error('The reviewed source is unavailable.');
   const fresh=reviewPattern(c,source);
   if(fresh.signature!==patternAck||!fresh.eligible.length)throw Error('The source or its active scheduling assignments changed. Reload and review the pattern again.');
   return fresh.eligible;
  }catch(e){if(live())setPatternAck('');throw e}
 }
 useEffect(()=>{mounted.current=true;void reloadTemplates();
  // A Dashboard action is an in-memory, one-use intent. Refreshing a page or
  // reopening from navigation never writes a draft. Deferred tick also makes
  // strict-mode effect replay safe.
  const timer=setTimeout(()=>{if(autoGenerate&&!autoUsed.current){autoUsed.current=true;onAutoConsumed?.();void run(false)}else void load()},0);
  return()=>{clearTimeout(timer);mounted.current=false;refreshStamp.current++;const c=active.current;if(c&&!c.committing){c.stop=true;if(c.job)void scheduler(o,'cancel',undefined,c.job).catch(()=>{})}};
 // Snapshot scope is keyed by the parent App; don't rerun on status changes.
 },[o]);
 async function run(allowWithoutRooms:boolean){
  if(!editor||active.current)return;
  const control:RunControl={stop:false};active.current=control;refreshStamp.current++;setBusy(true);setLoading(false);setStatus('Checking the coming week and current master data…');setError('');setLines([]);setReasons({});setChecks(null);setAcceptMissing(false);setConfirmRooms(false);
  let expectedWeek='',created=false,saveConfirmed=false,loaded:WeeklyContext|null=null;
  const call=(action:string,payload?:Parameters<typeof scheduler>[2],id?:string)=>scheduler(o,action,payload,id);
  try{
   let c=await fetchContext();loaded=c;expectedWeek=c.weekStart;if(control.stop)return;setContext(c);
   if(c.versions.length>1){say('Several versions exist for next week. No changes made; select the intended version in Studio.');return;}
   if(c.activeWork){say('A scheduled or manual generation is already in progress for this week. No duplicate was started.');return;}
   if(c.current&&c.current.state!=='draft'){setChecks(await checkVersion(c));say('This week already has a saved version. Review it; generation did not change it.');return;}
   if(c.current){const findings=await checkVersion(c);if(control.stop)return;setChecks(findings);if(findings?.some(x=>x.severity==='critical')){say('The existing draft has conflicts. Use Studio to repair them before filling missing lessons.');return;}}
   let r=weeklyReadiness(c);
   if(c.current&&weekMissing(c).length===0&&c.request.requirements.length){say('All configured targets are already covered. Review the saved draft.');return;}
   if(r.fatal.length){say('Set up the missing scheduling inputs before generating. No draft was created.');return;}
   if(!r.roomsRequired&&!allowWithoutRooms){setConfirmRooms(true);say('Automatic classroom allocation is off. Enable it after verifying room capacity, or explicitly continue without automatic rooms.');return;}
   let prior=await checkedPreference(c);if(control.stop)return;
   if(!c.current){
    // Authoritative creation locks the organisation and rejects duplicate weeks.
    // A concurrent cron/editor can win; in that case reload and never create another.
    try{const id=await rpc<string>('cp_v7_prepare_week',{o,w:c.weekStart});created=true;
     c=await fetchContext();loaded=c;if(c.current?.id!==id)throw Error('Draft creation was confirmed, but the next-week version changed. Reload before continuing.');
    }catch(e){c=await fetchContext();loaded=c;if(!c.current||c.activeWork||c.versions.length!==1||c.current.state!=='draft'){if(c.current||c.versions.length){if(live())setContext(c);say('An existing version now covers next week. No additional draft was created.');return;}throw e;}
     if(created)throw e; // a confirmed create followed by unexpected state must be reviewed, not adopted
    }
    if(control.stop)return;if(c.weekStart!==expectedWeek)throw Error('The organisation week rolled over during preparation. Review the saved draft in Studio.');setContext(c);
    r=weeklyReadiness(c);if(c.activeWork||c.versions.length!==1||!c.current||c.current.state!=='draft'||r.fatal.length||(!r.roomsRequired&&!allowWithoutRooms))throw Error('Draft or scheduling inputs changed during preparation. Reload before generating.');
    const f=await checkVersion(c);if(control.stop)return;setChecks(f);if(f?.some(x=>x.severity==='critical'))throw Error('A concurrent edit introduced a conflict. Review the current draft.');
    prior=await checkedPreference(c);if(control.stop)return;
   }
   const base=c.current;if(!base||base.state!=='draft')throw Error('No editable next-week draft is available.');
   if(control.stop)return;
   const proposal=await weeklyStages(c,base,r,call,control,l=>{if(live())setLines(xs=>[...xs,l])},say,undefined,undefined,prior);
   if(control.stop){say('Generation stopped. No generated sessions were saved.');return;}
   if(live())setReasons(Object.fromEntries(proposal.reasons));
   const existingIds=new Set(base.entries.map(e=>e.id)),added=proposal.entries.filter(e=>!existingIds.has(e.id));
   if(!added.length){say('No new valid sessions found. The draft was not edited; review missing targets and setup.');return;}
   if(added.length>2000)throw Error('Combined additions exceed the 2,000-session edit limit. Generate a narrower scope in Studio.');
   say('Validating all proposed sessions together against the current database…');
   const args={o,v:base.id,expected:base.revision,upserts:added,delete_ids:[] as string[]};
   const preview=await rpc<{valid:boolean;conflicts:Conflict[]}>('cp_preview_draft_edit',args);
   if(control.stop){say('Generation stopped. No generated sessions were saved.');return;}
   if(!validPreview(preview)){setChecks(preview?.conflicts??null);throw Error('Combined proposal was rejected by the current server validator. No sessions were saved.');}
   // No automatic publish. A single, revision-guarded transaction writes only
   // additions; preserves locks, exams, past manual edits, and full undo history.
   control.committing=true;say('Saving the validated additions as one draft edit…');
   const newRevision=await rpc<number>('cp_edit_draft',args);
   if(!Number.isInteger(newRevision)||newRevision!==base.revision+1)throw Error('The server response did not confirm the draft edit. Reload and check the saved week before retrying.');
   saveConfirmed=true;
   if(live()){say(`${added.length} new sessions saved to the next-week draft. Nothing has been published.`);report(`${added.length} new sessions saved for manager review`);}
   try{
    const latest=await fetchContext();loaded=latest;if(live()){setContext(latest);setChecks(await checkVersion(latest));}
    await refresh();
   }catch{fail('The draft edit was saved, but the review could not refresh. Reload before making any further changes.');if(live())setChecks(null);}
  }catch(e){if(!control.stop){fail(errorText(e));say(saveConfirmed?'Draft was saved; reload to confirm review.':control.committing?'The edit response was interrupted. Reload to determine saved revision before retrying.':created?'Next-week draft exists; no generated sessions were saved.':'No generated sessions were saved.');
    if(live()&&control.committing)setChecks(null); // ambiguous/stale write: require a fresh authoritative review
    if(!control.committing&&loaded&&live())setContext(loaded);
   }}finally{
    if(active.current===control)active.current=null;
    if(live()){if(control.stop)say('Generation stopped. No generated sessions were saved.');setBusy(false);setLoading(false);}
   }
 }
 async function stop(){const c=active.current;if(!c||c.committing)return;c.stop=true;say('Stopping after the current operation…');if(c.job)await scheduler(o,'cancel',undefined,c.job).catch(()=>{});}
 async function submit(){
  if(!v||v.state!=='draft'||!allowReview||(target===0&&!acceptMissing)||role!=='operator')return;
  setBusy(true);setError('');try{await rpc('cp_review',{o,v:v.id,expected:v.revision});say('Draft submitted for manager approval. Nothing has been published.');setAcceptMissing(false);await refresh();const c=await fetchContext();setContext(c);setChecks(await checkVersion(c));}catch(e){fail(errorText(e)+' · Reload to confirm the version state before retrying.');setChecks(null);}finally{setBusy(false)}
 }
 const currentId=v?.id,workloads=m?teacherRows(m,entries).filter(r=>r.scheduled>0):[],rooms=m?roomRows(m,entries,7).filter(r=>r.sessions>0):[];
 const actionableMissing=missing.map(r=>({item:r,issue:ready?.issues.find(x=>x.requirementId===r.requirementId)?.reason??reasons[r.requirementId]}));
 if(!editor)return <div className="card">Timetable editor access is required for weekly generation.</div>;
 return <section className="cp-secondary v8-weekly">
  <SectionHero eyebrow="V9 ACADEMIC AUTOPILOT" title="Generate Next Week" description="Use current lecture requirements, teacher availability, locations and room capacities. Existing classes and examinations are protected; optional reviewed regular patterns are soft preferences only." icon={CalendarPlus} actions={<button className="secondary" disabled={busy||loading} onClick={()=>void load()}><RefreshCw size={16}/> Reload review</button>}><Pill tone="neutral">Draft only until manager approval</Pill>{context&&<Pill>{context.weekStart} – {addDay(context.weekStart,6)}</Pill>}</SectionHero>
  <div className="sec-panel">
   <PanelHeader title="Automatic weekly draft" description="One action prepares the next Monday–Sunday, fills valid missing lectures across all active branches, validates the combined result and saves additions as an undoable draft." icon={CalendarRange}/>
   {loading&&<p role="status">Loading current settings and saved next-week version…</p>}
   {context&&<div className="v8-week-steps"><span><strong>1. Prepare</strong>{context.timezone}</span><span><strong>2. Generate</strong>Teachers · time · rooms</span><span><strong>3. Review</strong>Manager approval only</span></div>}
   {context?.activeWork? <div className="sec-callout"><TriangleAlert size={18}/><p>A generation run is already active for this week. Reload later or view its job in Studio. Neither engine will be started twice here.</p></div>:null}
   {context&&context.versions.length>1&&<p className="error" role="alert">Multiple versions already cover next week. Select the intended version in Studio; no automatic changes are permitted.</p>}
   {ready&&<><p><strong>Classrooms:</strong> {ready.roomsRequired?'Automatic allocation enabled for the configured policy.':'Automatic allocation is off. Start without rooms only by explicit choice.'}</p>
    {context?.previous?<p><strong>Previous published pattern available:</strong> week of {context.previous.weekStart}. Optional use requires review below.</p>:<p>No immediately previous published week. Use current rules or a saved recurring template.</p>}
    {ready.fatal.length>0&&<div className="v8-week-issues"><strong>Setup needed</strong>{ready.fatal.map(x=><p key={x}>• {x}</p>)}{manager&&<button className="secondary" onClick={onConfigure}>Configure master data <ArrowRight size={16}/></button>}</div>}
    {!!ready.issues.length&&<details open><summary>{ready.issues.length} configured targets need attention</summary><ul>{ready.issues.map(x=><li key={x.requirementId}><strong>{targetLabel(m!,m!.requirements.find(r=>r.id===x.requirementId))}</strong><br/>{x.reason}</li>)}</ul></details>}
    {ready.issues.length>0&&!ready.fatal.length&&manager&&<button className="secondary" onClick={onConfigure}>Review missing master data</button>}
   </>}
   {context&&<div className="v8-week-issues v9-week-pattern"><h3>Weekly placement preference</h3><p>Current verified requirements always determine the number of lectures. An old schedule can only suggest placements; it cannot create requirements or force an examination, teacher, classroom or unavailable period into next week.</p>
    <label>Reference source<select value={referenceMode} disabled={busy||loading} onChange={e=>chooseMode(e.target.value as typeof referenceMode)}><option value="rules">Current scheduling rules only (one-click)</option><option value="prior" disabled={!context.previous}>Review previous published week</option><option value="template" disabled={!templates.length}>Review saved weekly template</option></select></label>
    {referenceMode==='template'&&<label>Saved template<select value={templateId} disabled={busy||loading} onChange={e=>void chooseTemplate(e.target.value)}><option value="">Select a template</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name} · {t.weekStart} · {t.entryCount} sessions</option>)}</select></label>}
    {(referenceLoading||referenceError||reference.error)&&<p role="status" className={referenceError||reference.error?'error':''}>{referenceLoading?'Loading exact template snapshot…':referenceError||reference.error}</p>}
    {pattern&&<><p><strong>{pattern.source.name} · {pattern.source.weekStart} · revision {pattern.source.revision}</strong></p><p>{pattern.eligible.length} currently mapped recurring placements may be preferred; {pattern.excluded.length} entries are excluded. Holiday, leave, travel, workload, room and all other current constraints still override preferences.</p>
     {pattern.eligible.length>0&&<details><summary>Review eligible recurring placements ({pattern.eligible.length})</summary><div className="table-wrap"><table><thead><tr><th>Source day / time</th><th>Branch</th><th>Subject / batch</th><th>Teacher</th></tr></thead><tbody>{pattern.eligible.map(e=><tr key={e.id}><td>{isoDay(e.start,context.timezone)} · {formatTime(e.start,context.timezone)}–{formatTime(e.end,context.timezone)}</td><td>{label(context.request.branches,e.branchId)}</td><td>{label(context.request.subjects,e.subjectId)} · {names(context.request.batches,e.batchIds)}</td><td>{names(context.request.teachers,e.teacherIds)}</td></tr>)}</tbody></table></div></details>}
     {pattern.excluded.length>0&&<details open><summary>Review excluded or stale placements ({pattern.excluded.length})</summary><div className="table-wrap"><table><thead><tr><th>Source lesson</th><th>Reason</th></tr></thead><tbody>{pattern.excluded.map(({entry:e,reason},i)=><tr key={i}><td>{e.title||label(context.request.subjects,e.subjectId)} · {names(context.request.batches,e.batchIds)}</td><td>{reason}</td></tr>)}</tbody></table></div></details>}
     <label className="v8-week-ack"><input type="checkbox" disabled={busy||loading||!pattern.eligible.length} checked={patternAck===pattern.signature} onChange={e=>setPatternAck(e.target.checked?pattern.signature:'')}/> I reviewed this reference and want to use its eligible regular placements as preferences only. Never repeat exams, actual attendance, or previous locks automatically.</label></>}
   </div>}
   {confirmRooms&&!busy&&<div className="v8-week-issues"><strong>Room setup is needed for automatic allocation</strong><p>Use verified classroom capacities and batch strengths, grouped by branch and building. Room numbers are not assumed.</p><div className="sec-actions">{manager&&<button className="secondary" onClick={onConfigure}>Configure rooms</button>}<button className="secondary" disabled={!canStart} onClick={()=>void run(true)}>Continue without automatic rooms</button></div></div>}
   <div className="sec-actions"><button disabled={busy||loading||!canStart} onClick={()=>void run(false)}><CalendarPlus size={17}/>{v?.state==='draft'&&v.entries.length?'Fill missing lectures':'Generate Next Week'}</button>{busy&&<button className="secondary" disabled={!!active.current?.committing} onClick={()=>void stop()}><StopCircle size={16}/> Stop generation</button>}<button className="secondary" disabled={busy||loading} onClick={()=>onStudio(currentId)}>Open in Timetable Studio <ArrowRight size={16}/></button></div>
   {status&&<p role="status" className="v8-week-status">{status}</p>}{error&&<p className="error" role="alert">{error}</p>}
   {!!lines.length&&<div className="table-wrap"><table><thead><tr>{['Branch','Pass','Result','New','Missing'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{lines.map((l,i)=><tr key={i}><td>{m?label(m.branches,l.branchId):l.branchId}</td><td>{l.pass}</td><td>{l.status}{l.message?' · '+l.message:''}</td><td>{l.added}</td><td>{l.unmet}</td></tr>)}</tbody></table></div>}
  </div>
  {context&&m&&v&&<>
   <div className="sec-panel v8-week-review"><PanelHeader title="Manager review" description={`Week ${v.weekStart} · ${v.state.replaceAll('_',' ')} · revision ${v.revision}. Counts represent scheduled plans, not completed lessons.`} icon={ClipboardCheck}/>
    <div className="v8-week-metrics"><div><small>Lecture targets covered</small><strong>{Math.max(0,target-missingCount)}/{target}</strong></div><div><small>Missing lectures</small><strong>{missingCount}</strong></div><div><small>Allocated classrooms</small><strong>{hasRooms}/{positive.length}</strong></div><div><small>Locked sessions</small><strong>{entries.filter(e=>e.locked).length}</strong></div></div>
    {checks===null?<p role="status">Current conflict validation is not confirmed. Reload review before approval.</p>:checks.length?<div role="status"><strong>{checks.length} server validation findings</strong><ul>{checks.map((f,i)=><li key={i} className={f.severity==='critical'?'error':''}>{f.code} · {f.message}</li>)}</ul></div>:<p className="v8-week-success"><CheckCircle2 size={18}/> No conflicts found by the current server validator. Publishing will check again.</p>}
    {!!actionableMissing.length&&<><h3>Missing lecture targets</h3><div className="table-wrap"><table><thead><tr><th>Branch / subject / batch</th><th>Missing</th><th>Reason / next action</th></tr></thead><tbody>{actionableMissing.map(({item,issue})=><tr key={item.requirementId}><td>{targetLabel(m,m.requirements.find(r=>r.id===item.requirementId))}</td><td>{item.count}</td><td>{issue??'No current valid placement confirmed. Check availability, workload, blocked events and slots.'}</td></tr>)}</tbody></table></div></>}
    {target===0&&<p className="error">No lecture targets are configured. Coverage is not known, even if there are manually saved classes.</p>}
    {compare&&<p><strong>Compared with previous published week:</strong> {compare.unchanged} same weekly patterns · {compare.newOrChanged} new or changed · {compare.notRepeated} prior patterns not repeated. Exact day/time, batch, subject, teacher and room matching, not a claim of one-to-one moves.</p>}
    {v.state==='draft'&&<div className="sec-actions"><button className="secondary" disabled={busy} onClick={()=>onStudio(v.id)}>Edit or lock classes in Studio <LockKeyhole size={16}/></button><button className="secondary" disabled={busy} onClick={()=>onStudio(v.id,true)}>Review and repair problem slots <TriangleAlert size={16}/></button></div>}
   </div>
   <details className="sec-panel" open><summary><Users size={18}/> Teacher assignments &amp; workload</summary><div className="table-wrap"><table><thead><tr><th>Teacher</th><th>Lectures</th><th>Weekly limit</th><th>Planned hours</th></tr></thead><tbody>{workloads.map(t=><tr key={t.id}><td>{t.name}</td><td>{t.scheduled}</td><td>{t.max}</td><td>{(t.minutes/60).toFixed(1)}</td></tr>)}</tbody></table></div>{!workloads.length&&<p>No assigned teaching workload.</p>}</details>
   <details className="sec-panel" open><summary><DoorOpen size={18}/> Classroom allocation by branch and building</summary><div className="table-wrap"><table><thead><tr><th>Branch</th><th>Building / room</th><th>Capacity</th><th>Sessions</th></tr></thead><tbody>{rooms.map(row=>{const room=context.request.rooms.find(r=>r.id===row.id)!;return <tr key={row.id}><td>{row.branch}</td><td>{roomLabel(room)}</td><td>{room.capacity>0?room.capacity:'Unverified'}</td><td>{row.sessions}</td></tr>})}</tbody></table></div>{!rooms.length&&<p>No classroom assignments.</p>}</details>
   <details className="sec-panel"><summary>Inspect all saved sessions ({entries.length})</summary><div className="table-wrap"><table><thead><tr><th>Date / time</th><th>Branch</th><th>Class</th><th>Batches</th><th>Teachers</th><th>Rooms</th></tr></thead><tbody>{[...entries].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)).map((e:Session)=><tr key={e.id}><td>{isoDay(e.start,m.timezone)} · {formatTime(e.start,m.timezone)}–{formatTime(e.end,m.timezone)}</td><td>{label(m.branches,e.branchId)}</td><td>{e.title||label(m.subjects,e.subjectId)}{e.locked?' · Locked':''}{e.status==='cancelled'?' · Cancelled':''}</td><td>{names(m.batches,e.batchIds)}</td><td>{names(m.teachers,e.teacherIds)}</td><td>{e.roomIds.map(id=>{const room=context.request.rooms.find(r=>r.id===id);return room?roomLabel(room):'Unknown room'}).join(', ')||'Unassigned'}</td></tr>)}</tbody></table></div></details>
   {['draft','under_review','approved'].includes(v.state)&&<div className="sec-panel"><PanelHeader title="Approval and publication" description="An operator submits the draft. A manager reviews and explicitly approves/publishes; generation never performs that action." icon={ShieldCheck}/>
    {(missingCount>0||target===0)&&<label className="v8-week-ack"><input type="checkbox" checked={acceptMissing} onChange={e=>setAcceptMissing(e.target.checked)}/> I reviewed the {target===0?'unconfigured lecture targets':`${missingCount} missing lectures`} and understand this schedule may be incomplete.</label>}
    <QuickPublishCard version={v} role={role} busy={!allowReview||(target===0&&!acceptMissing)} onReview={()=>setReview(v)} onSubmit={()=>void submit()}/>
   </div>}
  </>}
  {review&&manager&&<ReviewPublishDialog o={o} version={review} currentVersion={v??undefined} onClose={()=>setReview(null)} onPublished={async()=>{setReview(null);say('Timetable published for the whole organisation.');report('Timetable published for the whole organisation.');await refresh();await load();}}/>}
 </section>
}
