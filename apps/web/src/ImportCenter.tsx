import {useMemo,useState} from 'react';
import {FileUp,FileSpreadsheet,FileText,Download,CheckCircle,AlertTriangle,ChevronLeft,ChevronRight,RefreshCw} from 'lucide-react';
import {db,rpc,scheduler,type Master} from './api';
import type {ScheduleVersion,Session,GenerationRequest} from '../../../packages/shared-types';
import {autoMap,checkMaster,checkTimetable,csvText,mapRows,masterKinds,timetableColumns,type ImportKind,type MasterKind,type ReviewRow,type Sheet,type Column} from './importCore';
import {readPdf,readWorkbook} from './readImports';
import {extractMatrix} from './pdfLayout';
import './import.css';

const kindLabels:Record<ImportKind,string>={timetable:'Timetable sessions',teachers:'Teachers',batches:'Batches',classrooms:'Classrooms',subjects:'Subjects',courses:'Courses',branches:'Branches',teacher_availability:'Teacher availability',batch_lecture_requirements:'Weekly lecture requirements'};
const download=(name:string,text:string)=>{const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const pageSize=20;
type Props={o:string;data:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
export default function ImportCenter({o,data,versions,refresh,report,role}:Props){
 const [kind,setKind]=useState<ImportKind>('timetable'),[sourceMode,setSourceMode]=useState<'rows'|'matrix'|'pdf'>('rows'),[fileName,setFileName]=useState(''),[sheets,setSheets]=useState<Sheet[]>([]),[sheetIndex,setSheetIndex]=useState(0),[header,setHeader]=useState(0),[mapping,setMapping]=useState<Record<string,string>>({}),[preview,setPreview]=useState<ReviewRow[]>([]),[warnings,setWarnings]=useState<string[]>([]),[draftId,setDraftId]=useState(''),[busy,setBusy]=useState(false),[stage,setStage]=useState<'upload'|'map'|'review'|'done'>('upload'),[page,setPage]=useState(0),[onlySelected,setOnlySelected]=useState(false),[search,setSearch]=useState(''),[replace,setReplace]=useState({key:'batch',from:'',to:''}),[defaults,setDefaults]=useState({branch:'',subject:'',type:''}),[serverIssues,setServerIssues]=useState<string[]>([]),[result,setResult]=useState(''),[confirmed,setConfirmed]=useState(false);
 const columns:Column[]=kind==='timetable'?timetableColumns:masterKinds[kind];
 const sheet=sheets[sheetIndex];const headers=sheet?.rows[header]??[];
 const draft=versions.find(v=>v.id===draftId&&v.state==='draft');
 const checked=useMemo(()=>kind==='timetable'?checkTimetable(preview,data,draft):checkMaster(preview,kind,data),[preview,kind,data,draft]);
 const selected=checked.filter(x=>x.row.included),invalid=selected.filter(x=>x.errors.length),valid=selected.filter(x=>x.record!==null&&!x.errors.length);
 const displayed=checked.filter(x=>(!onlySelected||x.row.included)&&(!search||JSON.stringify(x.row).toLowerCase().includes(search.toLowerCase())||x.errors.join(' ').toLowerCase().includes(search.toLowerCase())));
 const pages=Math.max(1,Math.ceil(displayed.length/pageSize)),currentPage=Math.min(page,pages-1);
 const fileInput=(file:File)=>void load(file);
 function reset(){setSheets([]);setPreview([]);setWarnings([]);setFileName('');setServerIssues([]);setResult('');setConfirmed(false);setStage('upload');setPage(0)}
 function updateRows(fn:(x:ReviewRow)=>ReviewRow){setPreview(xs=>xs.map(fn));setConfirmed(false);setServerIssues([])}
 function edit(id:string,key:string,val:string){updateRows(r=>r.id===id?{...r,fields:{...r.fields,[key]:val},reviewed:sourceMode==='rows',included:sourceMode==='rows'?r.included:false}:r)}
 function chooseSheet(i:number,h=0){setSheetIndex(i);setHeader(h);setMapping(autoMap(sheets[i]?.rows[h]??[],columns));setStage('map')}
 async function load(file:File){
  setBusy(true);reset();setFileName(file.name);
  try{
   if(file.name.toLowerCase().endsWith('.pdf')){
    if(kind!=='timetable')throw Error('PDF import is for timetables only. Use CSV/XLSX for master data.');
    setSourceMode('pdf');const r=await readPdf(file);setPreview(r.rows);setWarnings([r.pages+' page(s), '+r.cellCount+' detected text cells; '+r.rows.length+' review items. Extraction is not a verified timetable.',...r.warnings]);setStage('review');
   }else{
    const result=await readWorkbook(file);if(!result.length)throw Error('No worksheets found');
    setSheets(result);setSheetIndex(0);setHeader(0);setMapping(autoMap(result[0].rows[0]??[],columns));setSourceMode('rows');setStage('map');setWarnings(result[0].notes)
   }
  }catch(e){report(String(e));setWarnings([String(e)])}finally{setBusy(false)}
 }
 function makePreview(){
  if(!sheet)return;setPage(0);setConfirmed(false);setServerIssues([]);
  if(sourceMode==='matrix'){
   const r=extractMatrix(sheet,header);setPreview(r.rows);setWarnings([...sheet.notes,...r.warnings])
  }else{
   if(columns.some(c=>c.required&&mapping[c.key]===undefined)){report('Map every required field before preview.');return}
   setPreview(mapRows(sheet,header,mapping,columns));setWarnings(sheet.notes)
  }setStage('review')
 }
 function template(){
  const h=columns.map(c=>c.key);
  download('chronoplan-'+kind+'-template.csv',csvText([h]))
 }
 function errorsCsv(){
  download('chronoplan-import-review.csv',csvText([['Source','Included','Raw text','Errors','Review notes',...columns.map(c=>c.label)],...checked.filter(x=>x.errors.length||x.row.notes.length).map(x=>[x.row.source,String(x.row.included),x.row.raw??'',x.errors.join('; '),x.row.notes.join('; '),...columns.map(c=>x.row.fields[c.key]??'')])]))
 }
 async function commit(){
  if(!confirmed||!selected.length||invalid.length||valid.length!==selected.length||busy)return;
  setBusy(true);setServerIssues([]);
  try{
   if(kind==='timetable'){
    if(!draft)throw Error('Select an editable draft');
    const entries=valid.map(x=>({...x.record,id:crypto.randomUUID()} as Session));
    const request:GenerationRequest={blockedEvents:data.blockedEvents,weekStart:draft.weekStart,timezone:data.timezone,branches:data.branches,subjects:data.subjects,teachers:data.teachers,batches:data.batches,rooms:data.rooms,slots:data.slots,availability:data.availability,travel:data.travel,requirements:data.requirements,sessionTypes:data.sessionTypes,existing:[...draft.entries,...entries],roomsRequired:data.roomsRequired,timeLimitSeconds:20,revision:draft.revision};
    // Preflight uses the same deterministic validation API as the studio. DB write is transactional and validates again.
    const preflight=await scheduler(o,'validate',request);
    if(preflight?.conflicts?.some((c:any)=>c.severity==='critical')){
     setServerIssues(preflight.conflicts.map((c:any)=>c.code+': '+c.message));throw Error('Validation found critical conflicts. No entries were saved.');
    }
    await rpc<number>('cp_apply_generated',{o,v:draft.id,expected:draft.revision,entries:[...draft.entries,...entries]});
   }else if(kind==='batch_lecture_requirements'){
    await rpc<number>('cp_import_requirements',{o,records:valid.map(x=>x.record)});
   }else{
    if(!db)throw Error('Configure Supabase');
    const {error}=await db.from(kind).insert(valid.map(x=>({...x.record,organization_id:o})));
    if(error)throw Error(error.message)
   }
   const n=valid.length;setResult(n+' '+kindLabels[kind].toLowerCase()+' imported successfully.');setStage('done');report('Imported '+n+' records');setConfirmed(false);
   // If refresh fails the import has still committed; do not encourage duplicate retry.
   try{await refresh()}catch{report('Import saved. Refresh the workspace to load the changes.')}
  }catch(e){report(String(e));setServerIssues(old=>[...old,String(e)]);setConfirmed(false)}
  finally{setBusy(false)}
 }
 const isManual=sourceMode!=='rows';
 return <section className="import-center">
  <div className="page-head"><div><h1>Import Centre</h1><p>Map, review and validate source data before making any changes.</p></div><button className="secondary" onClick={template}><Download size={16}/> CSV template</button></div>
  <div className="import-steps card">{['Upload','Map','Review','Import'].map((s,i)=><div key={s} className={(stage==='upload'?0:stage==='map'?1:stage==='review'?2:3)>=i?'step current':'step'}><span>{i+1}</span>{s}</div>)}</div>
  <div className="card import-settings">
   <label>Import destination<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as ImportKind);reset()}}>{Object.entries(kindLabels).filter(([k])=>role!=='operator'||k==='timetable').map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   {kind==='timetable'&&<label>Editable weekly draft<select value={draftId} onChange={e=>{setDraftId(e.target.value);setConfirmed(false);setServerIssues([])}}><option value="">Choose a draft in Timetable Studio</option>{versions.filter(v=>v.state==='draft').map(v=><option key={v.id} value={v.id}>{v.weekStart} · r{v.revision}</option>)}</select></label>}
   <button className="secondary" onClick={reset} disabled={busy}><RefreshCw size={16}/> Start over</button>
  </div>
  {stage==='upload'&&<div className="card">
   <div className="drop-zone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy&&e.dataTransfer.files[0])fileInput(e.dataTransfer.files[0])}}>
    <FileUp size={32}/><h2>{busy?'Reading file…':'Drop a source file'}</h2><p>XLSX, CSV{kind==='timetable'?', selectable-text PDF':''} · 20 MB max</p>
    <label className="import-file-label"><input type="file" accept={kind==='timetable'?'.xlsx,.xls,.csv,.pdf':'.xlsx,.xls,.csv'} disabled={busy} onChange={e=>{if(e.target.files?.[0])fileInput(e.target.files[0])}}/><span>Browse files</span></label>
   </div>
   <p className="import-help"><FileSpreadsheet size={16}/> Prefer original spreadsheets. Use one row per record with the column template. Legacy XLS should be saved as XLSX.</p>
   {kind==='timetable'&&<p className="import-help"><FileText size={16}/> Structured morning/evening and foundation timetable PDFs are parsed into editable candidates. Every PDF or matrix item requires explicit review. Scanned PDFs are not supported.</p>}
   {kind==='teachers'&&<p>Teacher imports create the directory only. Subject, batch and branch eligibility must be verified separately in Master Data before scheduling.</p>}
  </div>}
  {stage==='map'&&sheet&&<div className="card">
    <h2>Map columns <small>{fileName}</small></h2>
    <div className="import-settings"><label>Worksheet<select value={sheetIndex} onChange={e=>chooseSheet(Number(e.target.value))}>{sheets.map((s,i)=><option key={s.name} value={i}>{s.name} ({s.rows.length} rows)</option>)}</select></label><label>Header row<select value={header} onChange={e=>chooseSheet(sheetIndex,Number(e.target.value))}>{sheet.rows.slice(0,50).map((r,i)=><option value={i} key={i}>{i+1}: {r.slice(0,5).join(' · ').slice(0,95)}</option>)}</select></label>{kind==='timetable'&&<label>Timetable layout<select value={sourceMode} onChange={e=>setSourceMode(e.target.value as 'rows'|'matrix')}><option value="rows">Normalized rows</option><option value="matrix">Weekly matrix (TIME columns)</option></select></label>}</div>
    {sourceMode==='rows'?<div className="import-map-grid">{columns.map(c=><label key={c.key}>{c.label}{c.required?' *':''}<select value={mapping[c.key]??''} onChange={e=>setMapping(old=>{const n={...old};if(e.target.value==='')delete n[c.key];else n[c.key]=e.target.value;return n})}><option value="">Not mapped</option>{headers.map((h,i)=><option key={i} value={i}>{i+1}: {h||'(blank)'}</option>)}</select></label>)}</div>:<p>Choose the row containing the actual batch codes and TIME headers. The matrix extractor reads both time sections and preserves merged labels as review suggestions.</p>}
    <div className="table-wrap"><table><thead><tr>{headers.map((h,i)=><th key={i}>{h||'(blank)'}</th>)}</tr></thead><tbody>{sheet.rows.slice(header+1,header+6).map((row,i)=><tr key={i}>{headers.map((_,j)=><td key={j}>{row[j]??''}</td>)}</tr>)}</tbody></table></div>
    <button onClick={makePreview}>Build review preview</button>
  </div>}
  {(warnings.length>0||serverIssues.length>0)&&<div className="card import-warning"><h3><AlertTriangle size={16}/> Review notes</h3>{[...warnings,...serverIssues].map((w,i)=><p key={i}>{w}</p>)}</div>}
  {stage==='review'&&<><div className="import-stats"><div className="card"><small>Extracted</small><strong>{preview.length}</strong></div><div className="card"><small>Selected</small><strong>{selected.length}</strong></div><div className="card"><small>Ready</small><strong>{valid.length}</strong></div><div className="card"><small>Needs correction</small><strong>{invalid.length}</strong></div></div>
    {isManual&&<div className="card"><h3>Mapping tools</h3><p>Apply verified defaults only to blank values. Replace raw headings/aliases with exact master codes. Editing clears the item's review confirmation.</p>
    <div className="import-settings">{(['branch','subject','type'] as const).map(k=><label key={k}>{k}<select value={defaults[k]} onChange={e=>setDefaults(d=>({...d,[k]:e.target.value}))}><option value="">Leave blank</option>{(k==='branch'?data.branches:k==='subject'?data.subjects:data.sessionTypes).map(x=><option key={x.id} value={x.code}>{x.code} · {x.name}</option>)}</select></label>)}<button className="secondary" onClick={()=>updateRows(r=>{const fields={...r.fields};let changed=false;for(const [key,val]of Object.entries(defaults))if(val&&!fields[key]){fields[key]=val;changed=true}return changed?{...r,fields,reviewed:false,included:false}:r})}>Fill empty fields</button></div>
    <div className="import-settings"><label>Field<select value={replace.key} onChange={e=>setReplace(s=>({...s,key:e.target.value,from:''}))}>{columns.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label><label>Exact source value<select value={replace.from} onChange={e=>setReplace(s=>({...s,from:e.target.value}))}><option value="">Select source text</option>{[...new Set(preview.map(x=>x.fields[replace.key]??'').filter(Boolean))].map(x=><option key={x} value={x}>{x}</option>)}</select></label><label>Verified replacement<input value={replace.to} onChange={e=>setReplace(s=>({...s,to:e.target.value}))} placeholder="Enter exact code"/></label><button className="secondary" disabled={!replace.from||!replace.to.trim()} onClick={()=>updateRows(r=>r.fields[replace.key]===replace.from?{...r,fields:{...r.fields,[replace.key]:replace.to},reviewed:false,included:false}:r)}>Replace exact matches</button></div></div>}
    <div className="card"><div className="import-settings"><label>Search preview<input placeholder="Source, code, or error" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label><label className="import-check"><input type="checkbox" checked={onlySelected} onChange={e=>{setOnlySelected(e.target.checked);setPage(0)}}/> Selected only</label><button className="secondary" onClick={errorsCsv}><Download size={16}/> Review report</button>{!isManual&&<button className="secondary" onClick={()=>updateRows(r=>({...r,included:false}))}>Deselect all</button>}</div>
    {kind==='timetable'&&<div className="import-help">Use exact codes or names from Master Data. Separate multiple batches, teachers, or rooms with + or ;. Dates are DD-MM-YYYY or YYYY-MM-DD; times are IST. No subject is guessed from teacher codes.</div>}
    <div className="table-wrap import-review-table"><table><thead><tr><th>{isManual?'Verified & include':'Include'}</th><th>Source / review</th>{columns.map(c=><th key={c.key}>{c.label}{c.required?' *':''}</th>)}<th>Validation</th></tr></thead><tbody>
    {displayed.slice(currentPage*pageSize,(currentPage+1)*pageSize).map(x=><tr key={x.row.id}><td><input type="checkbox" aria-label={'Include '+x.row.source} checked={x.row.included&&(!isManual||x.row.reviewed)} onChange={e=>{const c=e.target.checked;updateRows(r=>r.id===x.row.id?{...r,included:c,reviewed:isManual?c:r.reviewed}:r)}}/></td><td className="import-source"><strong>{x.row.source}</strong>{x.row.raw&&<p>{x.row.raw}</p>}<span className={'confidence '+x.row.confidence}>{x.row.confidence==='high'?'Mapped columns':x.row.confidence==='low'?'Low confidence':'Manual review'}</span>{x.row.notes.map((n,i)=><small key={i}>{n}</small>)}</td>{columns.map(c=><td key={c.key}><input aria-label={c.label+' '+x.row.source} value={x.row.fields[c.key]??''} onChange={e=>edit(x.row.id,c.key,e.target.value)} placeholder={c.required?'Required':''}/></td>)}<td className="import-validation">{x.errors.length?x.errors.map((e,i)=><p className="error" key={i}>{e}</p>):x.row.included?<span className="import-ready">Ready for validation</span>:<span>Not selected</span>}</td></tr>)}</tbody></table></div>
    <div className="import-pagination"><button className="secondary" disabled={currentPage===0} onClick={()=>setPage(p=>Math.max(0,p-1))}><ChevronLeft size={16}/> Previous</button><span>Page {currentPage+1} of {pages} · {displayed.length} items</span><button className="secondary" disabled={currentPage>=pages-1} onClick={()=>setPage(p=>p+1)}>Next <ChevronRight size={16}/></button></div>
    {!preview.length&&<div className="empty">No extractable records. Try normalized CSV/XLSX and verify the chosen format.</div>}</div>
    <div className="card import-confirm"><h3>Confirm import</h3><p>Only selected, valid records will be written. Existing master codes and duplicate draft sessions are rejected. Draft timetables are never published by import.</p><label className="import-check"><input type="checkbox" checked={confirmed} disabled={!selected.length||invalid.length>0||busy||(kind==='timetable'&&!draft)} onChange={e=>setConfirmed(e.target.checked)}/> I have verified these {selected.length} selected records and want to save them.</label><button disabled={!confirmed||!selected.length||invalid.length>0||busy||(kind==='timetable'&&!draft)} onClick={commit}>{busy?'Validating and saving…':'Import '+selected.length+' records'}</button></div>
  </>}
  {stage==='done'&&<div className="card import-complete"><CheckCircle size={34}/><h2>{result}</h2><p>Visit {kind==='timetable'?'Timetable Studio':'Master Data'} to review the saved records. The supplied file was not uploaded to external storage.</p><button onClick={reset}>Start another import</button></div>}
 </section>
}
