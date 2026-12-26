import {roomDisplay} from './roomDirectory';
import {useEffect,useRef,useState} from 'react';
import {CalendarCheck,CheckCircle2,ClipboardCheck,FileDown,GraduationCap,Plus,Printer,Users,AlertTriangle} from 'lucide-react';
import type {Master} from './api';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import {addDay,currentVersion,label,localTime,names} from './studioUtils';
import {previewDraft,commitDraft,type EditPreview} from './draftEditing';
import {SectionHero,Metric,PanelHeader,Pill,EmptyState,humanize} from './secondary-ui';
import {buildExamEntry,capacitySummary,draftCanEditExam,examEntries,examInvigilatorEligible,examRow,examStatus,examTypeOptions,examTranslate,examinationHeaders,invigilationHeaders,invigilationRow,invigilationRows,isExamType,openExamForm,safeExamCsv,type ExamForm} from './v7ExamUtils';
import './v7Exams.css';
import {useLocale} from './v7Locale';

type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
type Edit={org:string;vid:string;revision:number;entryId:string;original?:Session;form:ExamForm};
type Proposal={entry:Session;result:EditPreview};
type Choice={id:string;name:string;detail?:string;blocked?:boolean};

function Choices({label:heading,options,values,onChange}:{label:string;options:Choice[];values:string[];onChange:(v:string[])=>void}){
 const {locale}=useLocale();const t=(value:string)=>examTranslate(locale,value);
 // Show missing selections as removable rather than silently discarding preexisting records.
 const listed=new Set(options.map(x=>x.id));
 const all=[...options,...values.filter(id=>!listed.has(id)).map(id=>({id,name:'Previously selected resource unavailable',blocked:true,detail:id}))];
 return <fieldset className="exam-choices"><legend>{t(heading)} ({values.length})</legend>{all.length?<div className="exam-choice-list">{all.map(x=><label key={x.id} className={x.blocked?'exam-option-blocked':''}><input type="checkbox" checked={values.includes(x.id)} disabled={!!x.blocked&&!values.includes(x.id)}
  onChange={e=>onChange(e.target.checked?[...values,x.id]:values.filter(id=>id!==x.id))}/><span>{x.name}{x.detail&&<small>{x.detail}</small>}</span></label>)}</div>:<p>{t('No active options for this branch.')}</p>}</fieldset>;
}
function csvDownload(filename:string,rows:(string|number)[][]){
 const url=URL.createObjectURL(new Blob([safeExamCsv(rows)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function V7Exams({o,m,versions,refresh,report,role}:Props){
 const {locale}=useLocale();const t=(value:string)=>examTranslate(locale,value);
 const [vid,setVid]=useState(''),[branch,setBranch]=useState(''),[day,setDay]=useState(''),[view,setView]=useState<'exams'|'duties'>('exams');
 const [edit,setEdit]=useState<Edit|null>(null),[proposal,setProposal]=useState<Proposal|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const v=currentVersion(versions,vid);
 const latest=useRef({o,vid:v?.id,revision:v?.revision});latest.current={o,vid:v?.id,revision:v?.revision};
 const token=useRef(0);
 function clear(){++token.current;setEdit(null);setProposal(null);setError('');setBusy(false)}
 useEffect(()=>{clear();setDay('')},[o,v?.id]);
 const typeOptions=examTypeOptions(m);
 const entries=v?examEntries(m,v,branch,day):[];
 const duties=invigilationRows(m,entries);
 const stale=!!edit&&(!v||edit.org!==o||edit.vid!==v.id||edit.revision!==v.revision||!draftCanEditExam(v,edit.original,role));
 function open(e?:Session){
  if(!v||!draftCanEditExam(v,e,role)||busy)return;
  const form=openExamForm(m,v,e,branch,day);setEdit({org:o,vid:v.id,revision:v.revision,entryId:e?.id??crypto.randomUUID(),original:e,form});setProposal(null);setError('');
  requestAnimationFrame(()=>document.getElementById('v7-exam-form')?.scrollIntoView({block:'start',behavior:'auto'}));
 }
 function update(p:Partial<ExamForm>){if(!edit||busy)return;setEdit({...edit,form:{...edit.form,...p}});setProposal(null);setError('')}
 async function check(){
  if(!edit||!v||busy||stale)return;
  const t=++token.current;setBusy(true);setProposal(null);setError('');
  try{
   const entry=buildExamEntry(m,v,edit.form,edit.entryId,edit.original,role);
   const result=await previewDraft(o,v,{upserts:[entry],delete_ids:[]});
   if(t!==token.current)return;
   const now=latest.current;if(now.o!==o||now.vid!==v.id||now.revision!==v.revision){setError('Draft changed while checking. Reopen the form.');return;}
   setProposal({entry,result});
  }catch(e){if(t===token.current)setError(String(e))}finally{if(t===token.current)setBusy(false)}
 }
 async function apply(){
  if(!edit||!v||busy||stale||!proposal?.result.valid||proposal.result.conflicts?.some(c=>c.severity==='critical'))return;
  const t=++token.current;setBusy(true);setError('');
  try{
   await commitDraft(o,v,{upserts:[proposal.entry],delete_ids:[]});
   if(t!==token.current)return;
   clear();
   try{await refresh();report('Examination saved to draft. Review and publish the timetable when ready.')}
   catch{report('The examination was saved. Refresh the workspace to load the new draft revision.')}
  }catch(e){if(t===token.current){setError(String(e));setProposal(null);setBusy(false)}}
 }
 const rows=view==='exams'?entries.map(e=>examRow(m,e)):duties.map(d=>invigilationRow(m,d));
 const headers=view==='exams'?examinationHeaders:invigilationHeaders;
 const active=entries.filter(e=>e.status!=='cancelled');
 const flagged=entries.filter(e=>!m.sessionTypes.some(t=>t.id===e.typeId&&t.blocksResources));
 const exportSelected=()=>v&&csvDownload('ChronoPlan-'+(view==='exams'?'exam':'invigilation')+'-'+v.weekStart+'-'+v.state+'-r'+v.revision+'.csv',[headers,...rows]);
 const f=edit?.form;
 const totals=f?capacitySummary(m,f.batchIds,f.roomIds):null;
 const formType=f?m.sessionTypes.find(t=>t.id===f.typeId):null;
 return <section className="cp-secondary v7-exams">
  <SectionHero eyebrow={t('Academic operations')} title={t('Examination planner')} description={t('Schedule combined exams, reserve classrooms and assign invigilators with the same server-side checks as the timetable.')} icon={GraduationCap}
   actions={<><button className="secondary" disabled={!v||!rows.length} onClick={exportSelected}><FileDown size={16}/> {t('Export CSV')}</button><button className="secondary" disabled={!v||!rows.length} onClick={()=>window.print()}><Printer size={16}/> {t('Print / PDF')}</button>{v&&draftCanEditExam(v,undefined,role)&&<button disabled={busy||!typeOptions.length} onClick={()=>open()}><Plus size={16}/> {t('New examination')}</button>}</>}>
   {v&&<><span>Week of {v.weekStart}</span><Pill tone={v.state==='published'?'mint':'violet'}>{t(humanize(v.state))} · r{v.revision}</Pill></>}
  </SectionHero>
  {!v?<div className="sec-panel"><EmptyState icon={CalendarCheck} title={t('No timetable versions')} description={t('Create a weekly draft in Timetable Studio before scheduling examinations.')} action={<a className="secondary" href="#studio">{t('Open Timetable Studio')}</a>}/></div>:<>
   <div className="sec-metrics exam-print-hide"><Metric icon={CalendarCheck} label={t('Scheduled examinations')} value={active.length} caption={t('In the selected scope')} tone="violet"/><Metric icon={Users} label={t('Invigilation assignments')} value={active.reduce((n,e)=>n+new Set(e.teacherIds).size,0)} caption={t('One duty per assigned teacher and exam')} tone="mint"/><Metric icon={ClipboardCheck} label={t('Unassigned invigilators')} value={active.filter(e=>!e.teacherIds.length).length} caption={t('Exams without a teacher assignment')} tone="peach"/></div>
   <div className="sec-panel exam-print-hide">
    <PanelHeader title={t('Examination schedule')} description={t('Select a timetable version, date and branch. Published or approved versions are read-only.')} icon={CalendarCheck}/>
    <div className="sec-filters"><label>{t('Timetable version')}<select value={v.id} disabled={busy} onChange={e=>{clear();setVid(e.target.value);setDay('')}}>{[...versions].sort((a,b)=>b.weekStart.localeCompare(a.weekStart)||b.revision-a.revision).map(x=><option key={x.id} value={x.id}>{x.weekStart} · {t(humanize(x.state))} · r{x.revision}</option>)}</select></label>
    <label>{t('Branch')}<select value={branch} disabled={busy} onChange={e=>setBranch(e.target.value)}><option value="">{t('All branches')}</option>{m.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label>{t('Date')}<select aria-label="Examination date filter" value={day} disabled={busy} onChange={e=>setDay(e.target.value)}><option value="">{t('Entire week')}</option>{Array.from({length:7},(_,i)=>addDay(v.weekStart,i)).map(d=><option value={d} key={d}>{d}</option>)}</select></label>
    <label>{t('View')}<select value={view} onChange={e=>setView(e.target.value as typeof view)}><option value="exams">{t('Examination timetable')}</option><option value="duties">{t('Invigilation duty list')}</option></select></label></div>
    {!draftCanEditExam(v,undefined,role)&&<p className="draft-note">{t('This view is read-only. Use Timetable Studio to create or clone an editable draft to make changes.')}</p>}
    {!typeOptions.length&&<p className="draft-note">{t('Configure an examination session type in Master Data (e.g. Major test or MRTS) with resource blocking enabled before scheduling new exams.')}</p>}
    {flagged.length>0&&<p className="error"><AlertTriangle size={16}/> {flagged.length} examination entries use a non-blocking session type. They do not reserve resources. Review them in an editable draft and select a blocking examination type.</p>}
   </div>
   {edit&&f&&totals&&<div id="v7-exam-form" className="sec-panel exam-print-hide" aria-label="Examination editor">
    <PanelHeader title={t(edit.original?'Edit examination':'Create examination')} description={t('Review capacity and eligibility, then preview and apply. No publication or cancellation occurs without your explicit draft change.')} icon={GraduationCap}
     actions={<button type="button" className="secondary" disabled={busy} onClick={clear}>{t('Close editor')}</button>}/>
    {stale&&<p role="alert" className="error">{t('The draft revision changed or this exam is no longer editable. Close the editor and select it again.')}</p>}
    <fieldset className="exam-form" disabled={busy||stale}>
     <div className="form-grid"><label>{t('Examination name / reference')}<input maxLength={200} value={f.title} onChange={e=>update({title:e.target.value})} placeholder="e.g. MRTS 04"/></label>
      <label>{t('Examination type')}<select value={f.typeId} onChange={e=>update({typeId:e.target.value})}><option value="">{t('Choose blocking type')}</option>{typeOptions.map(t=><option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}</select></label>
      <label>{t('Branch')}<select value={f.branchId} onChange={e=>update({branchId:e.target.value,batchIds:[],teacherIds:[],roomIds:[]})}><option value="">{t('Choose branch')}</option>{m.branches.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><small>{t('Changing branch clears selected resources.')}</small></label>
      <label>{t('Subject')}<select value={f.subjectId} onChange={e=>update({subjectId:e.target.value})}><option value="">{t('Combined / no single subject')}</option>{m.subjects.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>{t('Examination date')}<input type="date" min={v.weekStart} max={addDay(v.weekStart,6)} value={f.day} onChange={e=>update({day:e.target.value})}/></label>
      <label>{t('Start time')}<input type="time" value={f.start} onChange={e=>update({start:e.target.value})}/></label>
      <label>{t('End time')}<input type="time" value={f.end} onChange={e=>update({end:e.target.value})}/></label>
      {edit.original&&<label>{t('Draft schedule status')}<select value={f.status} onChange={e=>update({status:e.target.value as ExamForm['status']})}><option value="scheduled">{t('Scheduled')}</option><option value="cancelled">{t('Cancelled (release reservations)')}</option></select></label>}
     </div>
     <div className="exam-resource-grid">
      <Choices label="Participating batches" values={f.batchIds} onChange={batchIds=>update({batchIds})} options={m.batches.filter(b=>b.active&&b.branchId===f.branchId).map(b=>({id:b.id,name:b.name,detail:b.code+' · '+b.strength+' students',blocked:!!f.subjectId&&!b.subjectIds.includes(f.subjectId)&&f.status!=='cancelled'}))}/>
      <Choices label="Classrooms" values={f.roomIds} onChange={roomIds=>update({roomIds})} options={m.rooms.filter(r=>r.active&&r.branchId===f.branchId).map(r=>({id:r.id,name:roomDisplay(r),detail:r.code+' · '+r.capacity+' seats'}))}/>
      <Choices label="Invigilators" values={f.teacherIds} onChange={teacherIds=>update({teacherIds})} options={m.teachers.filter(t=>t.active&&t.branchIds.includes(f.branchId)).map(t=>({id:t.id,name:t.name,detail:examInvigilatorEligible(t,f)?t.code:t.code+' · check subject/batch eligibility or weekly off',blocked:!examInvigilatorEligible(t,f)&&f.status!=='cancelled'}))}/>
     </div>
     <p className={f.roomIds.length&&totals.shortfall?'error exam-capacity':'draft-note exam-capacity'}><strong>{totals.students}</strong> {t('students')} · <strong>{totals.seats}</strong> {t('selected seats')} {f.roomIds.length&&totals.shortfall?(' · '+totals.shortfall+' '+t('seats short')):''}. {!f.roomIds.length&&(m.roomsRequired||formType?.roomRequired)?t('Room allocation required.'):''}</p>
     <p className="draft-note">{t('All selected rooms and invigilators are reserved for the entire exam. The current eligibility and workload rules apply. Invigilators must be assigned to every selected batch; room-specific seat and duty assignments are not tracked.')}</p>
     {f.status==='cancelled'&&<p className="error">{t('The proposed draft cancellation releases reserved resources. It does not change a published timetable.')}</p>}
    </fieldset>
    <button className="secondary" disabled={busy||stale} onClick={()=>void check()}>{t(busy?'Checking…':'Preview and validate examination')}</button>
    {error&&<p role="alert" className="error">{error}</p>}
    {proposal&&<div className="exam-review" role="status"><strong>{proposal.result.valid?<CheckCircle2 size={18}/>:<AlertTriangle size={18}/>} {t(proposal.result.valid?'Server validation passed':'Server validation blocked this proposal')}</strong>
     <p>{proposal.entry.title} · {label(m.branches,proposal.entry.branchId)} · {localTime(proposal.entry.start,m.timezone).replace('T',' ')} – {localTime(proposal.entry.end,m.timezone).slice(11)} · {t(examStatus(proposal.entry))}</p>
     <p>Batches: {names(m.batches,proposal.entry.batchIds)} · Rooms: {names(m.rooms,proposal.entry.roomIds)||'Unassigned'} · Invigilators: {names(m.teachers,proposal.entry.teacherIds)||'Unassigned'}</p>
     {proposal.result.message&&<p>{proposal.result.message}</p>}{proposal.result.conflicts?.map((c,i)=><p key={i} className={c.severity==='critical'?'error':''}>{c.code} · {c.message}</p>)}
     <button disabled={busy||stale||!proposal.result.valid||proposal.result.conflicts?.some(c=>c.severity==='critical')} onClick={()=>void apply()}>{t('Apply examination to draft')}</button>
    </div>}
   </div>}
   <div className="sec-panel exam-print-results">
    <PanelHeader title={t(view==='exams'?'Examination timetable':'Invigilation duty list')} description={t(view==='exams'?'Each examination is one session with all participating resource associations.':'Each row is a teacher duty for an examination, not a room-specific assignment. Cancelled duties are marked.')} icon={view==='exams'?CalendarCheck:Users}/>
    <p className="exam-scope">{t('Week of')} {v.weekStart} · {t(humanize(v.state))} r{v.revision} · {branch?label(m.branches,branch):t('All branches')} · {day||t('Entire week')}</p>
    {!rows.length?<EmptyState icon={CalendarCheck} title={t('No examinations match')} description={t('Select another date/version or create an examination in an editable draft.')}/>:
     <div className="sec-table-wrap"><table className="sec-table exam-table" aria-label={view==='exams'?'Examination timetable':'Invigilation schedule'}><thead><tr>{headers.map(h=><th key={h} scope="col">{t(h)}</th>)}{view==='exams'&&<th scope="col" className="exam-print-hide">{t('Actions')}</th>}</tr></thead><tbody>{rows.map((r,i)=>{
      const entry=view==='exams'?entries[i]:duties[i].exam;const duty=view==='duties'?duties[i]:null;
      return <tr key={entry.id+(duty?':'+duty.teacherId:'')}>{r.map((s,j)=><td key={headers[j]} data-label={t(headers[j])}>{headers[j]==='Status'||(headers[j]==='Invigilator'&&s==='Unassigned')?t(s):s||'—'}</td>)}{view==='exams'&&<td className="exam-print-hide" data-label={t('Actions')}>{draftCanEditExam(v,entry,role)?<button className="secondary" disabled={busy||!typeOptions.length} onClick={()=>open(entry)} aria-label={'Edit '+entry.title}>{t('Edit')}</button>:<small>{t(entry.locked?'Locked':entry.actualStatus||entry.status==='confirmed_completed'?'Actual status recorded':'Read-only')}</small>}</td>}</tr>
     })}</tbody></table></div>}
   </div>
  </>}
 </section>
}
