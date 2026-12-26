import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarClock,CheckCircle2,ClipboardCheck,Filter,SlidersHorizontal,AlertTriangle,Search} from 'lucide-react';
import {rpc,type Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {SectionHero,PanelHeader,Pill} from './secondary-ui';
import {buildRulePatch,changedRuleFields,DAYS,displayRuleValue,filterRuleTargets,initialRuleForm,LIMITS,RULE_FIELD_LABELS,RULE_TYPES,ruleTargets,type RuleForm,type RuleKind,type RulePatch,type RulePreview} from './v7Rules';
import './v7Rules.css';

type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
export default function V7Rules({o,m,refresh,report,role}:Props){
 const canManage=role==='owner'||role==='academic_manager';
 const [kind,setKind]=useState<RuleKind>('batch');
 const [form,setForm]=useState<RuleForm>(()=>initialRuleForm(kind));
 const [branch,setBranch]=useState(''),[course,setCourse]=useState(''),[search,setSearch]=useState('');
 const [selected,setSelected]=useState<string[]>([]);
 const [preview,setPreview]=useState<RulePreview|null>(null),[patch,setPatch]=useState<RulePatch|null>(null);
 const [ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const seq=useRef(0);
 const targets=useMemo(()=>ruleTargets(m,kind),[m,kind]);
 const visible=useMemo(()=>filterRuleTargets(targets,branch,course,search),[targets,branch,course,search]);
 const labels=new Map(targets.map(t=>[t.id,t.label+(t.code?' ('+t.code+')':'')]));
 const choice=RULE_TYPES.find(x=>x.id===kind)!;
 useEffect(()=>{
  seq.current++;setKind('batch');setForm(initialRuleForm('batch'));setSelected([]);setPreview(null);setPatch(null);setBranch('');setCourse('');setSearch('');setAck(false);setError('');setBusy(false);
  return ()=>{seq.current++};
 },[o]);
 const invalidate=()=>{seq.current++;setPreview(null);setPatch(null);setAck(false);setError('')};
 function chooseKind(next:RuleKind){invalidate();setKind(next);setForm(initialRuleForm(next));setSelected([]);setBranch('');setCourse('');setSearch('')}
 function updateForm(part:Partial<RuleForm>){invalidate();setForm(v=>({...v,...part}))}
 function toggle(id:string,checked:boolean){
  invalidate();setSelected(s=>checked?(s.includes(id)?s:[...s,id].slice(0,100)):s.filter(x=>x!==id));
 }
 function chooseVisible(){
  invalidate();setSelected(s=>[...new Set([...s,...visible.map(v=>v.id)])].slice(0,100));
 }
 async function review(){
  setError('');setPatch(null);setPreview(null);setAck(false);
  if(!selected.length||selected.length>100){setError('Choose 1–100 rule targets.');return;}
  if(selected.some(id=>!labels.has(id))){setError('One of the selected records has changed. Clear and select again.');return;}
  let change:RulePatch;try{change=buildRulePatch(kind,form)}catch(e){setError(String(e instanceof Error?e.message:e));return}
  const id=++seq.current;setBusy(true);
  try{
   const result=await rpc<RulePreview>('cp_v7_operating_rule',{o,kind,target_ids:selected,change,preview_token:null,confirm_impact:false});
   if(seq.current!==id)return;
   setPreview(result);setPatch(change);
  }catch(e){if(seq.current===id)setError(String(e instanceof Error?e.message:e))}
  finally{if(seq.current===id)setBusy(false)}
 }
 async function apply(){
  if(!preview||!patch||preview.changed===0||(preview.needsConfirmation&&!ack)||!canManage)return;
  const id=++seq.current;setBusy(true);setError('');
  try{
   const result=await rpc<RulePreview>('cp_v7_operating_rule',{o,kind,target_ids:selected,change:patch,preview_token:preview.token,confirm_impact:ack});
   if(seq.current!==id)return;
   setPreview(null);setPatch(null);setAck(false);
   report('Applied '+result.changed+' operating rule changes. Published schedules were not modified.');
   try{await refresh()}catch(e){if(seq.current===id)setError('Rules saved, but refreshing master data failed. Reload before scheduling.')}
  }catch(e){if(seq.current===id){setError(String(e instanceof Error?e.message:e));setPreview(null);setPatch(null);setAck(false)}}
  finally{if(seq.current===id)setBusy(false)}
 }
 if(!canManage)return <div className="card"><h2>Operating rules</h2><p>Only an organisation owner or academic manager may review and apply rules.</p></div>;
 return <section className="sec-page v7-rules">
  <SectionHero eyebrow="ACADEMIC CONTROL" title="Operating rules" description="Build recurring academic constraints without writing code. Preview real master-data changes and their timetable impact before applying." icon={SlidersHorizontal}/>
  <div className="sec-panel">
   <PanelHeader title="1. Choose the rule" description="Rules update actual scheduling constraints." icon={CalendarClock}/>
   <div className="v7-rule-kinds">{RULE_TYPES.map(t=><button key={t.id} disabled={busy} className={'secondary '+(kind===t.id?'v7-rule-active':'')} aria-pressed={kind===t.id} onClick={()=>chooseKind(t.id)}><strong>{t.name}</strong><small>{t.description}</small></button>)}</div>
  </div>
  <div className="sec-panel">
   <PanelHeader title="2. Select records" description="Select up to 100 records in the same organisation. Multi-branch teachers retain their existing assignments." icon={Filter}/>
   <div className="v7-rule-controls">
    <label>Search name or code<div className="v7-rule-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} disabled={busy} placeholder="Find a record"/></div></label>
    {kind!=='branch'&&<label>Branch<select value={branch} onChange={e=>setBranch(e.target.value)} disabled={busy}><option value="">All branches</option>{m.branches.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></label>}
    {kind==='batch'&&<label>Course<select value={course} onChange={e=>setCourse(e.target.value)} disabled={busy}><option value="">All courses</option>{m.courses.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>}
   </div>
   <div className="v7-rule-selection"><Pill tone="violet">{selected.length} selected</Pill><button className="secondary" disabled={busy||selected.length>=100||!visible.length} onClick={chooseVisible}>Select visible (up to 100)</button><button className="secondary" disabled={busy||!selected.length} onClick={()=>{invalidate();setSelected([])}}>Clear selection</button></div>
   {selected.length>0&&<p className="v7-rule-selected-list">Selected: {selected.map(id=>labels.get(id)??'Unavailable record').join(', ')}</p>}
   <div className="v7-rule-targets" role="group" aria-label="Rule targets">
    {visible.length===0&&<p>No matching records. Add the master data before creating rules.</p>}
    {visible.map(t=><label key={t.id} className="v7-rule-target"><input type="checkbox" checked={selected.includes(t.id)} disabled={busy||(!selected.includes(t.id)&&selected.length>=100)} onChange={e=>toggle(t.id,e.target.checked)}/><span><strong>{t.label}</strong><small>{[t.code,...t.branchIds.map(id=>m.branches.find(b=>b.id===id)?.name),t.active?'':'Inactive'].filter(Boolean).join(' · ')}</small></span></label>)}
   </div>
  </div>
  <div className="sec-panel">
   <PanelHeader title="3. Configure rule values" description={choice.description} icon={SlidersHorizontal}/>
   <p className="v7-rule-note">Unselected or empty fields remain unchanged. Weekday selection replaces the previous weekly pattern for the selected records.</p>
   {kind!=='branch'&&<div className="v7-rule-field">
    <label className="v7-rule-check"><input type="checkbox" checked={form.daysEnabled} disabled={busy} onChange={e=>updateForm({daysEnabled:e.target.checked})}/> {kind==='teacher'?'Change weekly offs':kind==='slot'?'Change slot operating days':'Change batch operating days'}</label>
    {form.daysEnabled&&<div className="v7-rule-days" role="group" aria-label={kind==='teacher'?'Weekly off days':'Operating weekdays'}>{DAYS.map(d=><label key={d.id} className={form.days.includes(d.id)?'selected':''}><input type="checkbox" checked={form.days.includes(d.id)} disabled={busy} onChange={e=>updateForm({days:e.target.checked?[...form.days,d.id]:form.days.filter(x=>x!==d.id)})}/>{d.label}</label>)}</div>}
    {kind==='teacher'&&form.daysEnabled&&!form.days.length&&<p className="v7-rule-note">No days selected: clear recurring weekly offs.</p>}
   </div>}
   {kind==='slot'&&<label className="v7-rule-check"><input type="checkbox" checked={form.timesEnabled} disabled={busy} onChange={e=>updateForm({timesEnabled:e.target.checked})}/> Change slot times</label>}
   {(kind==='branch'||kind==='slot'&&form.timesEnabled)&&<div className="v7-rule-controls">
    <label>{kind==='branch'?'Opening time':'Slot start'}<input type="time" required value={form.start} disabled={busy} onChange={e=>updateForm({start:e.target.value})}/></label>
    <label>{kind==='branch'?'Closing time':'Slot end'}<input type="time" required value={form.end} disabled={busy} onChange={e=>updateForm({end:e.target.value})}/></label>
   </div>}
   <div className="v7-rule-controls">{LIMITS[kind].map(f=><label key={f.key}>{f.label}<input type="number" min={f.min} max={f.max} step="1" placeholder="Keep current" value={form.limits[f.key]??''} disabled={busy} onChange={e=>updateForm({limits:{...form.limits,[f.key]:e.target.value}})}/></label>)}</div>
   {kind==='slot'&&<p className="v7-rule-note">Slots govern automatic generation candidates. They do not forbid an otherwise valid manually scheduled time. Branch hours are hard constraints.</p>}
   <div className="v7-rule-actions"><button disabled={busy||!selected.length} onClick={()=>void review()}><ClipboardCheck size={17}/>{busy?'Working…':'Preview rule changes'}</button></div>
  </div>
  {error&&<div className="card error" role="alert">{error}</div>}
  {preview&&<div className="sec-panel">
   <PanelHeader title="4. Review and apply" description="These values and impacts were checked by PostgreSQL; the preview did not save any changes." icon={ClipboardCheck}/>
   <div className="v7-rule-selection"><Pill tone={preview.changed?'mint':'neutral'}>{preview.changed} changed records</Pill><Pill tone="neutral">{preview.reviewedVersions}/{preview.versionCount} current or future affected versions checked</Pill></div>
   <div className="v7-rule-table-wrap"><table><thead><tr><th>Record</th><th>Field</th><th>Current</th><th>Proposed</th></tr></thead>
    <tbody>{preview.before.flatMap(before=>{const after=preview.after.find(a=>a.id===before.id)!;if(!after)return [];const fields=changedRuleFields(before,after);return fields.length?fields.map((k,i)=><tr key={before.id+k}><td>{i===0?before.label:''}</td><td>{RULE_FIELD_LABELS[k]}</td><td>{displayRuleValue(before[k])}</td><td><strong>{displayRuleValue(after[k])}</strong></td></tr>):[<tr key={before.id}><td>{before.label}</td><td colSpan={3}>No change</td></tr>]})}</tbody>
   </table></div>
   {preview.impacts.length>0&&<div className="v7-rule-table-wrap"><h3>Timetable impact</h3><table><thead><tr><th>Week</th><th>Status</th><th>Current findings</th><th>Proposed findings</th><th>New findings</th></tr></thead><tbody>{preview.impacts.map(v=><tr key={v.id}><td>{v.week}</td><td>{v.state.replaceAll('_',' ')}</td><td>{v.before}</td><td>{v.after}</td><td>{v.newIssues}<small>{v.newCodes.join(', ').replaceAll('_',' ')}</small></td></tr>)}</tbody></table></div>}
   {preview.versionCount>preview.reviewedVersions&&<p className="v7-rule-warning"><AlertTriangle size={17}/> More than 20 affected versions exist. The first 20 current/future versions were inspected. Review all remaining versions in Timetable Studio.</p>}
   {preview.slotWarnings.length>0&&<div className="v7-rule-warning"><AlertTriangle size={17}/><div><strong>Generation slots outside branch hours</strong><ul>{preview.slotWarnings.map(w=><li key={w.id}>{w.branch}: {w.label} ({w.start}–{w.end}) does not fit {w.open}–{w.close}.</li>)}</ul></div></div>}
   <p className="v7-rule-note">No draft or published schedule will be edited. Existing publications remain unchanged; revalidate affected drafts and create authorised revisions for published changes. The next scheduling run uses the new master constraints.</p>
   {preview.needsConfirmation&&<label className="v7-rule-check v7-rule-confirm"><input type="checkbox" checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/> I understand the listed impacts and will review affected versions and generation slots.</label>}
   <div className="v7-rule-actions"><button disabled={busy||preview.changed===0||preview.needsConfirmation&&!ack} onClick={()=>void apply()}><CheckCircle2 size={17}/> Apply reviewed rule changes</button><button className="secondary" disabled={busy} onClick={invalidate}>Discard preview</button></div>
  </div>}
 </section>
}
