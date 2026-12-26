import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeftRight,CalendarDays,CopyPlus,GitCompare,History,RefreshCw,ShieldCheck} from 'lucide-react';
import {rpc,type Master} from './api';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import {compareVersions,type HistoryMeta} from './v7BackupHistory';
import {EmptyState,PanelHeader,Pill,SectionHero,formatInstant} from './secondary-ui';
import './v7-backup-history.css';

type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
export default function V7History({o,m,refresh,report,role}:Props){
 const [items,setItems]=useState<HistoryMeta[]>([]),[left,setLeft]=useState(''),[right,setRight]=useState(''),[pair,setPair]=useState<[ScheduleVersion,ScheduleVersion]|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[page,setPage]=useState(0),[reload,setReload]=useState(0);
 const context=useRef(0);
 const canEdit=['owner','academic_manager','operator'].includes(role??'');
 const manager=role==='owner'||role==='academic_manager';
 useEffect(()=>{const count=++context.current;setItems([]);setPair(null);setLoading(true);setBusy(false);setErr('');setLeft('');setRight('');setPage(0);
  if(!canEdit){setLoading(false);return}
  void rpc<HistoryMeta[]>('cp_v7_history_list',{o}).then(rows=>{if(context.current!==count)return;setItems(rows);setLeft(rows[1]?.id??'');setRight(rows[0]?.id??'');}).catch(e=>{if(context.current===count)setErr(e instanceof Error?e.message:String(e))}).finally(()=>{if(context.current===count)setLoading(false)});
  return()=>{context.current++};
 },[o,canEdit,reload]);
 function select(set:(id:string)=>void,v:string){set(v);setPair(null);setPage(0);setErr('')}
 async function compare(){
  const a=items.find(x=>x.id===left),b=items.find(x=>x.id===right);if(!a||!b||a.id===b.id||busy)return;
  const req=context.current;setBusy(true);setErr('');setPair(null);setPage(0);
  try{const data=await Promise.all([rpc<ScheduleVersion>('cp_v7_history_entries',{o,v:a.id,expected:a.revision}),rpc<ScheduleVersion>('cp_v7_history_entries',{o,v:b.id,expected:b.revision})]);
   if(req===context.current)setPair(data as [ScheduleVersion,ScheduleVersion]);
  }catch(e){if(req===context.current)setErr(e instanceof Error?e.message:String(e))}finally{if(req===context.current)setBusy(false)}
 }
 async function restore(v:HistoryMeta){
  if(!manager||!['published','archived'].includes(v.state)||busy)return;
  if(!confirm('Create a new editable draft for '+v.weekStart+' from this immutable '+v.state+' version? Current drafts and published timetables will not be overwritten. All current scheduling constraints will be rechecked.'))return;
  const req=context.current;setBusy(true);setErr('');
  try{await rpc<string>('cp_clone_draft',{o,v:v.id,w:v.weekStart,expected:v.revision});if(req!==context.current)return;try{await refresh()}catch{report('Version restored. Workspace refresh failed; reload to see the new draft.');return}report('Version restored as a new draft. Open Timetable Studio and select week '+v.weekStart+'.');setReload(n=>n+1)}
  catch(e){if(req===context.current)setErr(e instanceof Error?e.message:String(e))}finally{if(req===context.current)setBusy(false)}
 }
 const labels=useMemo(()=>({
  branchId:new Map(m.branches.map(x=>[x.id,x.name])),subjectId:new Map(m.subjects.map(x=>[x.id,x.name])),typeId:new Map(m.sessionTypes.map(x=>[x.id,x.name])),
  batchIds:new Map(m.batches.map(x=>[x.id,x.name])),teacherIds:new Map(m.teachers.map(x=>[x.id,x.name])),roomIds:new Map(m.rooms.map(x=>[x.id,x.name])),
 }),[m]);
 const name=(kind:string,id:string)=>(labels as Record<string,Map<string,string>>)[kind]?.get(id)??id;
 const diff=useMemo(()=>pair?compareVersions(pair[0].entries,pair[1].entries,(kind,id)=>(labels as Record<string,Map<string,string>>)[kind]?.get(id)??id):null,[pair,labels]);
 const summary=(e:Session)=>[e.title||name('typeId',e.typeId),name('branchId',e.branchId),formatInstant(e.start,m.timezone)+' → '+formatInstant(e.end,m.timezone),
   'Batches: '+(e.batchIds.map(id=>name('batchIds',id)).join(', ')||'None'),'Teachers: '+(e.teacherIds.map(id=>name('teacherIds',id)).join(', ')||'None'),'Rooms: '+(e.roomIds.map(id=>name('roomIds',id)).join(', ')||'None')].join(' · ');
 if(!canEdit)return <div className="card">Version comparison requires timetable editor access.</div>;
 function versionLabel(v:HistoryMeta){return v.weekStart+' · '+v.state.replaceAll('_',' ')+' · r'+v.revision+' · '+v.entryCount+' sessions · '+v.id.slice(0,8)}
 const chosenA=items.find(x=>x.id===left),chosenB=items.find(x=>x.id===right),shown=diff?.changes.slice(page*80,(page+1)*80)??[];
 return <section className="cp-secondary v7-history">
  <SectionHero eyebrow="Version control" title="Version history & comparison" description="Inspect immutable publications or other saved versions without changing them. Recover an old timetable into a new validated draft." icon={History} actions={<button className="secondary" disabled={busy||loading} onClick={()=>setReload(n=>n+1)}><RefreshCw size={16}/> Refresh list</button>}/>
  <div className="sec-panel"><PanelHeader title="Select two saved versions" description="Latest 300 versions. Comparison reads complete session snapshots directly from the server, not paginated browser records." icon={GitCompare}/>
   {loading?<p role="status">Loading versions…</p>:items.length===0?<EmptyState icon={CalendarDays} title="No saved versions" description="Create a timetable first in Timetable Studio."/>:<>
   <div className="v7-history-selects"><label>From version<select value={left} disabled={busy} onChange={e=>select(setLeft,e.target.value)}><option value="">Select source</option>{items.map(x=><option key={x.id} value={x.id}>{versionLabel(x)}</option>)}</select></label><label>To version<select value={right} disabled={busy} onChange={e=>select(setRight,e.target.value)}><option value="">Select comparison</option>{items.map(x=><option key={x.id} value={x.id}>{versionLabel(x)}</option>)}</select></label></div>
   <div className="sec-actions"><button disabled={busy||!left||!right||left===right} onClick={()=>void compare()}><ArrowLeftRight size={16}/> {busy?'Working…':'Compare versions'}</button><button className="secondary" disabled={busy||!left||!right||left===right} onClick={()=>{setLeft(right);setRight(left);setPair(null);setPage(0)}}>Swap sides</button></div>
   {manager&&<div className="sec-actions" style={{marginTop:12}}>{[chosenA,chosenB].map((v,i)=>v&&['published','archived'].includes(v.state)?<button key={i} className="secondary" disabled={busy} onClick={()=>void restore(v)}><CopyPlus size={16}/> Restore {i===0?'From':'To'} as new draft</button>:null)}</div>}
   </>}
   {err&&<p className="error" role="alert">{err}</p>}
  </div>
  {diff&&<div className="sec-panel"><PanelHeader title="Comparison results" description="Stable IDs, exact content and uniquely matched sessions. Ambiguous duplicates are added/removed rather than assumed to be moves. Resource labels use current master names."/>
   <div className="sec-actions"><Pill tone="mint">{diff.added} added</Pill><Pill tone="rose">{diff.removed} removed</Pill><Pill tone="peach">{diff.modified} modified</Pill><Pill tone="neutral">{diff.unchanged} unchanged</Pill></div>
   {diff.changes.length===0?<EmptyState icon={ShieldCheck} title="No timetable changes" description="The normalized planned sessions are identical."/>:<div className="v7-history-list">{shown.map((c,i)=><article className="v7-compare-row" key={page*80+i}><div className="v7-compare-top"><Pill tone={c.kind==='added'?'mint':c.kind==='removed'?'rose':'peach'}>{c.kind}</Pill><strong>{(c.after??c.before)?.title||name('typeId',(c.after??c.before)!.typeId)}</strong></div>{c.kind==='modified'?<div className="v7-compare-fields">{c.fields.map(f=><div className="v7-field" key={f.field}><strong>{f.field}</strong><span><small>Before</small>{['Starts','Ends'].includes(f.field)?formatInstant(f.before,m.timezone):f.before}</span><span><small>After</small>{['Starts','Ends'].includes(f.field)?formatInstant(f.after,m.timezone):f.after}</span></div>)}</div>:<p>{summary((c.after??c.before)!)}</p>}</article>)}</div>}
   {diff.changes.length>80&&<div className="sec-actions"><button className="secondary" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><span>{page*80+1}–{Math.min((page+1)*80,diff.changes.length)} of {diff.changes.length}</span><button className="secondary" disabled={(page+1)*80>=diff.changes.length} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
  </div>}
  <aside className="sec-callout"><ShieldCheck size={18}/><p>Restoration copies the old planned timetable as a separate draft. It does not republish, change any previous version or restore teacher confirmation logs. Draft edits within a version remain available through the existing undo/redo workflow.</p></aside>
 </section>;
}
