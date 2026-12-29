import {useMemo,useRef,useState} from 'react';
import {FileUp,FileSpreadsheet,FileText,Download,CheckCircle,AlertTriangle,ChevronLeft,ChevronRight,RefreshCw,FolderInput,Columns3,ClipboardCheck,Check,Layers,MousePointerClick,ListChecks,Search,SlidersHorizontal,ShieldCheck,ArrowRight,ChevronDown,Inbox} from 'lucide-react';
import {db,rpc,scheduler,type Master} from './api';
import type {ScheduleVersion,Session,GenerationRequest} from '../../../packages/shared-types';
import {autoMap,checkMaster,checkTimetable,csvText,mapRows,masterKinds,timetableColumns,type ImportKind,type MasterKind,type ReviewRow,type Sheet,type Column} from './importCore';
import {readPdf,readWorkbook} from './readImports';
import {extractMatrix} from './pdfLayout';
import {smartMap,proposeWeekDates,applyMappingRules,rememberRule,unresolvedTimeGroup,applyTimeGroup,type MappingRule} from './smartImport';
import ImportSourceEvidence from './ImportSourceEvidence';
import './import.css';

const kindLabels:Record<ImportKind,string>={timetable:'Timetable sessions',teachers:'Teachers',batches:'Batches',classrooms:'Classrooms',subjects:'Subjects',courses:'Courses',branches:'Branches',teacher_availability:'Teacher availability',batch_lecture_requirements:'Weekly lecture requirements'};
const download=(name:string,text:string)=>{const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const pageSize=20;
type Props={o:string;data:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
export default function ImportCenter({o,data,versions,refresh,report,role}:Props){
 const [kind,setKind]=useState<ImportKind>('timetable'),[sourceMode,setSourceMode]=useState<'rows'|'matrix'|'pdf'>('rows'),[fileName,setFileName]=useState(''),[sheets,setSheets]=useState<Sheet[]>([]),[sheetIndex,setSheetIndex]=useState(0),[header,setHeader]=useState(0),[mapping,setMapping]=useState<Record<string,string>>({}),[preview,setPreview]=useState<ReviewRow[]>([]),[warnings,setWarnings]=useState<string[]>([]),[draftId,setDraftId]=useState(''),[busy,setBusy]=useState(false),[stage,setStage]=useState<'upload'|'map'|'review'|'done'>('upload'),[page,setPage]=useState(0),[onlySelected,setOnlySelected]=useState(false),[search,setSearch]=useState(''),[replace,setReplace]=useState({key:'batch',from:'',to:''}),[defaults,setDefaults]=useState({branch:'',subject:'',type:''}),[serverIssues,setServerIssues]=useState<string[]>([]),[result,setResult]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [timeGroup,setTimeGroup]=useState(''),[groupStart,setGroupStart]=useState(''),[groupEnd,setGroupEnd]=useState('');
 const [sourceFiles,setSourceFiles]=useState<Record<string,File>>({}),[saveReplacement,setSaveReplacement]=useState(false),[markerFilter,setMarkerFilter]=useState('all'),[focusId,setFocusId]=useState(''),[reviewFilter,setReviewFilter]=useState<'all'|'pending'|'correction'|'ready'>('all');
 const inspectorRef=useRef<HTMLDivElement>(null);
 const columns:Column[]=kind==='timetable'?timetableColumns:masterKinds[kind];
 const sheet=sheets[sheetIndex];const headers=sheet?.rows[header]??[];
 const draft=versions.find(v=>v.id===draftId&&v.state==='draft');
 const checked=useMemo(()=>kind==='timetable'?checkTimetable(preview,data,draft):checkMaster(preview,kind,data),[preview,kind,data,draft]);
 const selected=checked.filter(x=>x.row.included),invalid=selected.filter(x=>x.errors.length),valid=selected.filter(x=>x.record!==null&&!x.errors.length);
 const displayed=checked.filter(x=>(markerFilter==='all'||(markerFilter==='regular'?!x.row.marker:x.row.marker===markerFilter))&&(reviewFilter==='all'||(reviewFilter==='pending'&&!x.row.included)||(reviewFilter==='correction'&&x.row.included&&!!x.errors.length)||(reviewFilter==='ready'&&x.row.included&&!!x.record&&!x.errors.length))&&(!onlySelected||x.row.included)&&(!search||JSON.stringify(x.row).toLowerCase().includes(search.toLowerCase())||x.errors.join(' ').toLowerCase().includes(search.toLowerCase())));
 const pages=Math.max(1,Math.ceil(displayed.length/pageSize)),currentPage=Math.min(page,pages-1);
 const dateProposal=useMemo(()=>draft&&sourceMode!=='rows'?proposeWeekDates(preview,draft.weekStart):undefined,[draft,preview,sourceMode]);
 const replacementKey='chronoplan-v9-import-mappings-'+o;
 function loadRules():MappingRule[]{try{const stored=JSON.parse(localStorage.getItem(replacementKey)||'[]');return Array.isArray(stored)?stored.filter(r=>r&&typeof r.key==='string'&&typeof r.from==='string'&&typeof r.to==='string').slice(0,500):[]}catch{return []}}
 const fileInput=(files:File[])=>void load(files);
 function reset(){setTimeGroup('');setGroupStart('');setGroupEnd('');setSourceFiles({});setSaveReplacement(false);setMarkerFilter('all');setFocusId('');setReviewFilter('all');setOnlySelected(false);setSearch('');setSheets([]);setPreview([]);setWarnings([]);setFileName('');setServerIssues([]);setResult('');setConfirmed(false);setStage('upload');setPage(0)}
 function updateRows(fn:(x:ReviewRow)=>ReviewRow){setPreview(xs=>xs.map(fn));setConfirmed(false);setServerIssues([])}
 function edit(id:string,key:string,val:string){updateRows(r=>r.id===id?{...r,fields:{...r.fields,[key]:val},reviewed:sourceMode==='rows',included:sourceMode==='rows'?r.included:false}:r)}
 function chooseSheet(i:number,h=0){setSheetIndex(i);setHeader(h);setMapping(autoMap(sheets[i]?.rows[h]??[],columns));setStage('map')}
 async function load(files:File[]){
  if(!files.length)return;
  const file=files[0];
  setBusy(true);reset();setFileName(files.map(f=>f.name).join(' · '));
  try{
   const isPdf=(f:File)=>f.name.toLowerCase().endsWith('.pdf');
   if(files.some(isPdf)){
    if(kind!=='timetable'||!files.every(isPdf)||files.length>2)throw Error('Select one or two PDFs for a timetable review; spreadsheets are imported separately.');
    if(files.reduce((a,f)=>a+f.size,0)>20*1024*1024)throw Error('Combined PDF size may not exceed 20 MB.');
    setSourceMode('pdf');const results=[];const fileMap:Record<string,File>={};
    for(const [i,f] of files.entries()){
     const key='file-'+i;fileMap[key]=f;const r=await readPdf(f);
     results.push({name:f.name,r,rows:r.rows.map(row=>({...row,id:key+'-'+row.id,source:f.name+' · '+row.source,evidence:row.evidence?.kind==='pdf'?{...row.evidence,fileKey:key}:row.evidence}))});
    }
    const rows=results.flatMap(x=>x.rows);
    if(rows.length>3000)throw Error('Combined PDF review exceeds 3,000 items. Split the review.');
    setSourceFiles(fileMap);setPreview(rows);setWarnings(results.flatMap(({name,r})=>[name+': '+r.pages+' page(s), '+r.cellCount+' detected text cells; '+r.rows.length+' review items.',...r.warnings.map(w=>name+': '+w)]));setStage('review');
   }else{
    if(files.length!==1)throw Error('Select one spreadsheet at a time.');
    const result=await readWorkbook(file);if(!result.length)throw Error('No worksheets found');
    setSheets(result);setSheetIndex(0);setHeader(0);setMapping(autoMap(result[0].rows[0]??[],columns));setSourceMode('rows');setStage('map');setWarnings(result[0].notes)
   }
  }catch(e){report(String(e));setWarnings([String(e)])}finally{setBusy(false)}
 }
 function makePreview(){
  if(!sheet)return;setFocusId('');setReviewFilter('all');setPage(0);setConfirmed(false);setServerIssues([]);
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
 const activeStep=stage==='upload'?0:stage==='map'?1:stage==='review'?2:3;
 const steps=[{label:'Upload',icon:FileUp,caption:'Choose source'},{label:'Map',icon:Columns3,caption:'Assign columns'},{label:'Review',icon:ClipboardCheck,caption:'Check entries'},{label:'Import',icon:CheckCircle,caption:'Save safely'}];
 const mapped=columns.filter(c=>mapping[c.key]!==undefined).length;
 const reviewStats=[{label:'Extracted',value:preview.length,tone:'blue',icon:Layers},{label:'Selected',value:selected.length,tone:'lilac',icon:MousePointerClick},{label:'Ready',value:valid.length,tone:'green',icon:ListChecks},{label:'Needs correction',value:invalid.length,tone:'pink',icon:AlertTriangle}];
 const visibleRows=displayed.slice(currentPage*pageSize,(currentPage+1)*pageSize);
 const toggleIncluded=(id:string,c:boolean)=>updateRows(r=>r.id===id?{...r,included:c,reviewed:isManual?c:r.reviewed}:r);
 function verifyCurrentPage(){
  if(kind!=='timetable'||!draft)return;
  // The button certifies the currently visible page only, never hidden pages or exceptional source markers.
  const candidates=visibleRows.map(x=>x.row).filter(r=>!r.included&&!r.marker).map(r=>({...r,included:true,reviewed:true}));
  const proposed=checkTimetable([...preview.filter(r=>r.included),...candidates],data,draft);
  const candidateIds=new Set(candidates.map(r=>r.id)),approved=new Set(proposed.filter(x=>candidateIds.has(x.row.id)&&!!x.record&&!x.errors.length).map(x=>x.row.id));
  updateRows(r=>approved.has(r.id)?{...r,included:true,reviewed:true}:r);
  report(approved.size+' locally valid, visible non-marker items included after your page review. Other items remain unchecked; server validation is still required.');
 }

 const confidenceText=(row:ReviewRow)=>row.confidence==='high'?'Mapped columns':row.confidence==='low'?'Low confidence':'Manual review';
 const inputFor=(row:ReviewRow,c:Column,prefix='')=><input aria-label={prefix+c.label+' '+row.source} value={row.fields[c.key]??''} disabled={busy} list={kind==='timetable'&&['branch','batch','subject','teacher','room','type'].includes(c.key)?'review-code-'+c.key:undefined} onChange={e=>edit(row.id,c.key,e.target.value)} placeholder={c.required?'Required':''}/>;
 const codeOptions={branch:data.branches,batch:data.batches,subject:data.subjects,teacher:data.teachers,room:data.rooms,type:data.sessionTypes};
 const focused=preview.find(r=>r.id===focusId);
 const timeGroups=[...new Set(preview.map(unresolvedTimeGroup).filter((x):x is string=>!!x))];
 const focusedFile=focused?.evidence?.kind==='pdf'?sourceFiles[focused.evidence.fileKey??'file-0']??null:null;
 // Inspect prospective errors before inclusion (does not modify user selections).
 const prospective=focused?(kind==='timetable'?checkTimetable([...preview.filter(r=>r.included&&r.id!==focused.id),{...focused,included:true,reviewed:true}],data,draft).at(-1):checkMaster([...preview.filter(r=>r.included&&r.id!==focused.id),{...focused,included:true,reviewed:true}],kind,data).at(-1)):undefined;
 function focusSource(id:string){setFocusId(id);requestAnimationFrame(()=>{inspectorRef.current?.scrollIntoView({block:'start',behavior:'auto'});inspectorRef.current?.focus()})}
 function navigateSource(delta:number){const rows=displayed.length?displayed:checked;const index=rows.findIndex(x=>x.row.id===focusId);const next=rows[index+delta];if(next){setFocusId(next.row.id);setPage(Math.floor((index+delta)/pageSize));}}

 return <section className="import-center">
  <header className="page-head import-page-head"><div><span className="import-kicker">DATA WORKFLOW</span><h1>Import Centre</h1><p>Map, review and validate source data before making any changes.</p></div><button className="secondary" onClick={template}><Download size={16}/> CSV template</button></header>
  <nav className="import-steps card" aria-label="Import progress">
   {steps.map((s,i)=>{const StepIcon=s.icon;const completed=i<activeStep;return <div key={s.label} className={'step'+(i===activeStep?' current':'')+(completed?' completed':'')} aria-current={i===activeStep?'step':undefined}>
    <span className="step-icon">{completed?<Check size={16}/>:<StepIcon size={17}/>}</span><div><strong>{s.label}</strong><small>{s.caption}</small></div>{i<3&&<ChevronRight className="step-chevron" size={15}/>}
   </div>})}
  </nav>
  <section className="card import-setup">
   <div className="import-section-heading"><span className="import-panel-icon tone-lilac"><SlidersHorizontal size={21}/></span><div><span className="import-kicker">DESTINATION</span><h2>Import settings</h2><p>Choose which records to bring into this workspace.</p></div></div>
   <div className="import-settings">
    <label>Import destination<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as ImportKind);reset()}}>{Object.entries(kindLabels).filter(([k])=>role!=='operator'||k==='timetable').map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    {kind==='timetable'&&<label>Editable weekly draft<select value={draftId} onChange={e=>{setDraftId(e.target.value);setConfirmed(false);setServerIssues([])}}><option value="">Choose a draft in Timetable Studio</option>{versions.filter(v=>v.state==='draft').map(v=><option key={v.id} value={v.id}>{v.weekStart} · r{v.revision}</option>)}</select></label>}
    <button className="secondary" onClick={reset} disabled={busy}><RefreshCw size={16}/> Start over</button>
   </div>
  </section>
  {stage==='upload'&&<section className="card import-upload">
   <div className="import-section-heading"><span className="import-panel-icon tone-blue"><FolderInput size={21}/></span><div><span className="import-kicker">STEP 1</span><h2>Upload your source</h2><p>Use a spreadsheet or supported timetable PDF.</p></div></div>
   <div className="drop-zone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy&&e.dataTransfer.files[0])fileInput(Array.from(e.dataTransfer.files))}}>
    <span className="import-upload-icon"><FileUp size={30}/></span><h3>{busy?'Reading file…':'Drop a spreadsheet or both timetable PDFs'}</h3><p>XLSX, CSV{kind==='timetable'?', selectable-text PDF':''} · 20 MB combined maximum</p>
    <label className="import-file-label"><input type="file" aria-label="Browse files" multiple={kind==='timetable'} accept={kind==='timetable'?'.xlsx,.xls,.csv,.pdf':'.xlsx,.xls,.csv'} disabled={busy} onChange={e=>{if(e.target.files?.[0])fileInput(Array.from(e.target.files))}}/><span>Browse files <ArrowRight size={15}/></span></label>
   </div>
   <div className="import-upload-guidance">
    <div className="import-guidance-card tone-green"><span><FileSpreadsheet size={19}/></span><div><h3>Spreadsheet</h3><p>Prefer original spreadsheets. Use one row per record with the column template. Legacy XLS should be saved as XLSX.</p></div></div>
    {kind==='timetable'&&<div className="import-guidance-card tone-blue"><span><FileText size={19}/></span><div><h3>Timetable PDF</h3><p>Select both Momentum morning/evening and pre-foundation PDFs together for one combined review. Each candidate retains its exact original source and page. Every PDF or matrix item requires explicit review. Scanned PDFs are not supported.</p></div></div>}
    {kind==='teachers'&&<div className="import-guidance-card tone-lilac"><span><ShieldCheck size={19}/></span><div><h3>Verify eligibility</h3><p>Teacher imports create the directory only. Subject, batch and branch eligibility must be verified separately in Master Data before scheduling.</p></div></div>}
   </div>
  </section>}
  {stage==='map'&&sheet&&<section className="card import-map-card">
   <div className="import-section-heading"><span className="import-panel-icon tone-lilac"><Columns3 size={21}/></span><div><span className="import-kicker">STEP 2</span><h2>Map columns</h2><p className="import-filename"><FileSpreadsheet size={14}/>{fileName}</p></div>{sourceMode==='rows'&&<span className="import-meta-chip">{mapped}/{columns.length} mapped</span>}</div>
   <div className="import-settings">
    <label>Worksheet<select value={sheetIndex} onChange={e=>chooseSheet(Number(e.target.value))}>{sheets.map((s,i)=><option key={s.name} value={i}>{s.name} ({s.rows.length} rows)</option>)}</select></label>
    <label>Header row<select value={header} onChange={e=>chooseSheet(sheetIndex,Number(e.target.value))}>{sheet.rows.slice(0,50).map((r,i)=><option value={i} key={i}>{i+1}: {r.slice(0,5).join(' · ').slice(0,95)}</option>)}</select></label>
    {kind==='timetable'&&<label>Timetable layout<select value={sourceMode} onChange={e=>setSourceMode(e.target.value as 'rows'|'matrix')}><option value="rows">Normalized rows</option><option value="matrix">Weekly matrix (TIME columns)</option></select></label>}
   </div>
   {sourceMode==='rows'?<div className="import-map-grid">{columns.map(c=><label key={c.key}>{c.label}{c.required?' *':''}<select value={mapping[c.key]??''} onChange={e=>setMapping(old=>{const n={...old};if(e.target.value==='')delete n[c.key];else n[c.key]=e.target.value;return n})}><option value="">Not mapped</option>{headers.map((h,i)=><option key={i} value={i}>{i+1}: {h||'(blank)'}</option>)}</select></label>)}</div>:<p className="import-inline-note">Choose the row containing the actual batch codes and TIME headers. The matrix extractor reads both time sections and preserves merged labels as review suggestions.</p>}
   <div className="import-preview-heading"><h3>Worksheet preview</h3><span className="import-meta-chip">First 5 rows</span></div>
   <div className="table-wrap import-sheet-preview" tabIndex={0} role="region" aria-label="Worksheet preview, scroll to see more columns"><table><thead><tr>{headers.map((h,i)=><th scope="col" key={i}>{h||'(blank)'}</th>)}</tr></thead><tbody>{sheet.rows.slice(header+1,header+6).map((row,i)=><tr key={i}>{headers.map((_,j)=><td key={j}>{row[j]??''}</td>)}</tr>)}</tbody></table></div>
   <button className="import-primary-action" onClick={makePreview}>Build review preview <ArrowRight size={16}/></button>
  </section>}
  {(warnings.length>0||serverIssues.length>0)&&<section className="card import-warning" aria-live="polite"><div className="import-section-heading"><span className="import-panel-icon tone-amber"><AlertTriangle size={20}/></span><div><h2>Review notes</h2><p>Check the source before proceeding.</p></div><span className="import-meta-chip">{warnings.length+serverIssues.length}</span></div><div className="import-warning-list">{[...warnings,...serverIssues].map((w,i)=><p key={i}>{w}</p>)}</div></section>}
  {stage==='review'&&<>
   <div className="import-stats" aria-label="Review summary">{reviewStats.map(stat=>{const StatIcon=stat.icon;return <div className={'import-stat tone-'+stat.tone} key={stat.label}><span className="import-stat-icon"><StatIcon size={17}/></span><div><small>{stat.label}</small><strong>{stat.value}</strong></div></div>})}</div>
   {isManual&&<section className="card import-mapping-tools"><div className="import-section-heading"><span className="import-panel-icon tone-lilac"><SlidersHorizontal size={21}/></span><div><h2>Smart mapping tools</h2><p>Apply verified defaults only to blank values. Replace raw headings/aliases with exact master codes. Editing clears the item's review confirmation.</p></div></div>
    <div className="import-tool-block">
     <h3>Suggest dates and exact master mappings</h3>
     <p>Choose the actual destination week above. Date proposals use the weekday printed in the source, never an invented day. Check the week and the original date; applying proposals does not include any record.</p>
     {!draft?<p className="import-inline-note">Choose an editable weekly draft to preview dates.</p>:dateProposal?.changes.length?<><p>{dateProposal.changes.length} source dates differ from the selected week {draft.weekStart}.</p><div className="import-date-changes">{[...new Map(dateProposal.changes.map(x=>[x.from+'|'+x.to,{from:x.from,to:x.to,source:x.source}])).values()].map(x=><div key={x.from+'|'+x.to}><strong>{x.from} → {x.to}</strong><small>{x.source}</small></div>)}</div><button className="secondary" disabled={busy} onClick={()=>{setPreview(dateProposal.rows);setConfirmed(false);setServerIssues([])}}>Apply reviewed date proposals</button></>:<p>No printed weekday corrections proposed.</p>}
     <div className="toolbar"><button className="secondary" disabled={busy} onClick={()=>{const mapped=smartMap(preview,data);setPreview(mapped.rows);setConfirmed(false);setServerIssues([]);report(mapped.changed+' candidates mapped to exact verified master records; review before including.')}}>Suggest exact mappings</button>
     <button className="secondary" disabled={busy} onClick={()=>{const rules=loadRules();if(!rules.length){report('No saved replacements for this organisation');return;}setPreview(applyMappingRules(preview,rules));setConfirmed(false);setServerIssues([]);report('Saved exact replacements applied as review suggestions.')}}>Apply saved mappings</button>
     <button className="secondary" disabled={busy} onClick={()=>{try{localStorage.removeItem(replacementKey);report('Saved import mappings cleared for this browser and organisation.')}catch{report('Local storage unavailable')}}}>Clear saved mappings</button></div>
     <p>Only unique active master codes, exact aliases, explicit batch heading codes and an already-verified single common subject are suggested. Ambiguities remain for manual review. Saved mappings are browser/organisation-specific.</p>
    </div>
    {timeGroups.length>0&&<div className="import-tool-block"><h3>Resolve matching ambiguous times</h3><p>Only use this when every matching source cell truly shares the same start and end. The original printed label and grid times are shown. Each edited row still requires source review.</p><div className="import-settings"><label>Original label and grid times<select value={timeGroup} onChange={e=>{setTimeGroup(e.target.value);setGroupStart('');setGroupEnd('')}}><option value="">Choose ambiguous group</option>{timeGroups.map(g=><option key={g} value={g}>{g}</option>)}</select></label><label>Start (IST)<input type="time" value={groupStart} onChange={e=>setGroupStart(e.target.value)}/></label><label>End (IST)<input type="time" value={groupEnd} onChange={e=>setGroupEnd(e.target.value)}/></label><button className="secondary" disabled={busy||!timeGroup||!groupStart||!groupEnd||groupStart>=groupEnd} onClick={()=>{setPreview(applyTimeGroup(preview,timeGroup,groupStart,groupEnd));setConfirmed(false);setServerIssues([]);setTimeGroup('')}}>Apply verified times to matching cells</button></div></div>}
    <div className="import-tool-block"><h3>Fill missing values in filtered review</h3><p>Filter by filename, source text or classification below first. This affects all matching filtered items, not just this page. Existing values are retained.</p><div className="import-settings">{(['branch','subject','type'] as const).map(k=><label key={k}>{k}<select value={defaults[k]} onChange={e=>setDefaults(d=>({...d,[k]:e.target.value}))}><option value="">Leave blank</option>{(k==='branch'?data.branches:k==='subject'?data.subjects:data.sessionTypes).map(x=><option key={x.id} value={x.code}>{x.code} · {x.name}</option>)}</select></label>)}<button className="secondary" onClick={()=>{const visible=new Set(displayed.map(x=>x.row.id));updateRows(r=>{if(!visible.has(r.id))return r;const fields={...r.fields};let changed=false;for(const [key,val]of Object.entries(defaults))if(val&&!fields[key]&&(!r.marker||key==='branch')){fields[key]=val;changed=true}return changed?{...r,fields,reviewed:false,included:false}:r})}}>Fill empty lecture fields</button></div></div>
    <div className="import-tool-block"><h3>Replace matching source values</h3><div className="import-settings"><label>Field<select value={replace.key} onChange={e=>setReplace(s=>({...s,key:e.target.value,from:''}))}>{columns.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label><label>Exact source value<select value={replace.from} onChange={e=>setReplace(s=>({...s,from:e.target.value}))}><option value="">Select source text</option>{[...new Set(preview.map(x=>x.fields[replace.key]??'').filter(Boolean))].map(x=><option key={x} value={x}>{x}</option>)}</select></label><label>Verified replacement<input value={replace.to} onChange={e=>setReplace(s=>({...s,to:e.target.value}))} placeholder="Enter exact code"/></label><label className="import-check"><input type="checkbox" checked={saveReplacement} onChange={e=>setSaveReplacement(e.target.checked)}/> Remember mapping</label><button className="secondary" disabled={!replace.from||!replace.to.trim()} onClick={()=>{updateRows(r=>r.fields[replace.key]===replace.from?{...r,fields:{...r.fields,[replace.key]:replace.to},reviewed:false,included:false}:r);if(saveReplacement){try{const rules=rememberRule(loadRules(),replace);localStorage.setItem(replacementKey,JSON.stringify(rules));report('Exact replacements saved when eligible; date and time corrections are not retained.')}catch{report('Local storage unavailable; replacement still applied.')}}}}>Replace exact matches</button></div></div>
   </section>}
   <section className="card import-review-card">
    <div className="import-section-heading"><span className="import-panel-icon tone-blue"><ClipboardCheck size={21}/></span><div><span className="import-kicker">STEP 3</span><h2>Review entries</h2><p>{isManual?'Review each source item, edit its fields, then select it for import.':'Verify the mapped fields and select only the records you want to save.'}</p></div><span className="import-meta-chip">{displayed.length} shown</span></div>
    <div className="import-review-toolbar">{isManual&&<label>Source classification<select value={markerFilter} onChange={e=>{setMarkerFilter(e.target.value);setPage(0)}}><option value="all">All source items</option><option value="regular">Other / lecture candidates</option><option value="blocked">X / blocked markers</option><option value="free">Free periods</option><option value="special">Exams and special cells</option><option value="cancelled">Cancelled entries</option></select></label>}<label className="import-search"><span>Search preview</span><span className="import-search-box"><Search size={17}/><input placeholder="Source, code, or error" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></span></label><label>Review status<select aria-label="Review status filter" value={reviewFilter} onChange={e=>{setReviewFilter(e.target.value as typeof reviewFilter);setOnlySelected(false);setPage(0)}}><option value="all">All records</option><option value="pending">Not selected</option><option value="correction">Selected with errors</option><option value="ready">Selected and ready</option></select></label><label className="import-check"><input type="checkbox" checked={onlySelected} onChange={e=>{setOnlySelected(e.target.checked);setPage(0)}}/> Selected only</label><button className="secondary" onClick={errorsCsv}><Download size={16}/> Review report</button>{!isManual&&<button className="secondary" onClick={()=>updateRows(r=>({...r,included:false}))}>Deselect all</button>}</div>
    {kind==='timetable'&&<div className="import-inline-note"><ShieldCheck size={17}/> <span>Use exact codes or names from Master Data. Separate multiple batches, teachers, or rooms with + or ;. Dates are DD-MM-YYYY or YYYY-MM-DD; times are IST. No subject is guessed from teacher codes.</span></div>}
    {kind==='timetable'&&Object.entries(codeOptions).map(([key,options])=><datalist id={'review-code-'+key} key={key}>{options.filter(x=>!('active' in x)||x.active!==false).map(x=><option key={x.id} value={x.code}>{x.name}</option>)}</datalist>)}
    {focused&&<div ref={inspectorRef} tabIndex={-1} className="import-source-inspector" aria-label="Visual source review">
      <div className="import-section-heading"><div><h3>Compare original with corrected fields</h3><p>{focused.source} · {confidenceText(focused)}</p></div><div className="toolbar"><button className="secondary" disabled={displayed.findIndex(x=>x.row.id===focusId)<=0} onClick={()=>navigateSource(-1)}>Previous source</button><button className="secondary" disabled={displayed.findIndex(x=>x.row.id===focusId)<0||displayed.findIndex(x=>x.row.id===focusId)>=displayed.length-1} onClick={()=>navigateSource(1)}>Next source</button><button className="secondary" onClick={()=>setFocusId('')}>Close source review</button></div></div>
      <div className="import-inspector-grid"><ImportSourceEvidence file={focusedFile} row={focused} sheet={sheet}/><div className="import-inspector-fields">
       {focused.raw&&<p className="import-entry-raw">{focused.raw}</p>}
       {focused.notes.map((n,i)=><p className="import-inspector-note" key={i}>{n}</p>)}
       <div className="import-entry-field-grid">{columns.map(c=><label key={c.key}>{c.label}{c.required?' *':''}{inputFor(focused,c,'Source review: ')}</label>)}</div>
       {prospective?.errors.length?<div role="status">{prospective.errors.map((e,i)=><p className="error" key={i}>{e}</p>)}</div>:<p className="import-ready">Fields pass current local checks. Server validation is still required.</p>}
       <div className="toolbar"><button disabled={busy||!prospective?.record||!!prospective.errors.length} onClick={()=>toggleIncluded(focused.id,true)}>{isManual?'Verify source & include':'Include corrected record'}</button>{focused.included&&<button className="secondary" onClick={()=>toggleIncluded(focused.id,false)}>Exclude record</button>}</div>
      </div></div>
    </div>}
    {isManual&&kind==='timetable'&&<div className="import-inline-note"><p>After comparing every visible ordinary candidate to the source, you can confirm this page at once. Special, free, cancelled and X items always need individual review.</p><button className="secondary" disabled={busy||!draft||!visibleRows.some(x=>!x.row.included&&!x.row.marker)} onClick={verifyCurrentPage}>I reviewed this page · include locally valid ordinary items</button></div>}
    <div className="table-wrap import-review-table" role="region" tabIndex={0} aria-label="Import entries table, scroll for all columns"><table><thead><tr><th scope="col">{isManual?'Verified & include':'Include'}</th><th scope="col">Source / review</th>{columns.map(c=><th scope="col" key={c.key}>{c.label}{c.required?' *':''}</th>)}<th scope="col">Validation</th></tr></thead><tbody>
     {visibleRows.map(x=><tr key={x.row.id}><td><input type="checkbox" aria-label={'Include '+x.row.source} checked={x.row.included&&(!isManual||x.row.reviewed)} onChange={e=>toggleIncluded(x.row.id,e.target.checked)}/></td><td className="import-source"><strong>{x.row.source}</strong>{x.row.raw&&<p>{x.row.raw}</p>}<span className={'confidence '+x.row.confidence}>{confidenceText(x.row)}</span>{x.row.notes.map((n,i)=><small key={i}>{n}</small>)}<button className="secondary import-compare-button" onClick={()=>focusSource(x.row.id)}>Compare source</button></td>{columns.map(c=><td key={c.key}>{inputFor(x.row,c)}</td>)}<td className="import-validation">{x.errors.length?x.errors.map((e,i)=><p className="error" key={i}>{e}</p>):x.row.included?<span className="import-ready">Ready for validation</span>:<span>Not selected</span>}</td></tr>)}
    </tbody></table></div>
    <div className="import-review-mobile" aria-label="Import entries cards">
     {visibleRows.map(x=><article key={x.row.id} className={'import-entry-card'+(x.errors.length?' has-errors':'')}>
      <div className="import-entry-head"><span className={'import-entry-icon '+(x.errors.length?'tone-pink':x.row.included?'tone-green':'tone-blue')}>{x.errors.length?<AlertTriangle size={17}/>:x.row.included?<CheckCircle size={17}/>:<FileText size={17}/>}</span><div><strong>{x.row.source}</strong><span className={'confidence '+x.row.confidence}>{confidenceText(x.row)}</span></div></div>
      {x.row.raw&&<p className="import-entry-raw">{x.row.raw}</p>}
      {x.row.notes.length>0&&<details className="import-entry-notes"><summary>Review notes ({x.row.notes.length})<ChevronDown size={16}/></summary><div>{x.row.notes.map((n,i)=><p key={i}>{n}</p>)}</div></details>}
      <button className="secondary import-compare-button" onClick={()=>focusSource(x.row.id)}>Compare source</button>
      <details className="import-entry-fields"><summary>Edit fields <ChevronDown size={16}/></summary><div className="import-entry-field-grid">{columns.map(c=><label key={c.key}>{c.label}{c.required?' *':''}{inputFor(x.row,c)}</label>)}</div></details>
      <div className="import-entry-validation">{x.errors.length?<><h3><AlertTriangle size={15}/> Needs correction ({x.errors.length})</h3>{x.errors.map((e,i)=><p className="error" key={i}>{e}</p>)}</>:x.row.included?<span className="import-ready"><CheckCircle size={15}/> Ready for validation</span>:<span>Not selected</span>}</div>
      <label className="import-entry-select"><input type="checkbox" aria-label={'Include '+x.row.source} checked={x.row.included&&(!isManual||x.row.reviewed)} onChange={e=>toggleIncluded(x.row.id,e.target.checked)}/><span>{isManual?'Verified & include':'Include'}</span></label>
     </article>)}
    </div>
    {!!displayed.length&&<div className="import-pagination"><button className="secondary" disabled={currentPage===0} onClick={()=>setPage(p=>Math.max(0,p-1))}><ChevronLeft size={16}/> Previous</button><span>Page {currentPage+1} of {pages} · {displayed.length} items</span><button className="secondary" disabled={currentPage>=pages-1} onClick={()=>setPage(p=>p+1)}>Next <ChevronRight size={16}/></button></div>}
    {!preview.length?<div className="empty import-empty"><Inbox size={30}/><h3>No extractable records</h3><p>Try normalized CSV/XLSX and verify the chosen format.</p></div>:!displayed.length&&<div className="empty import-empty"><Search size={30}/><h3>No matching records</h3><p>Adjust your search or selection filter.</p><button className="secondary" onClick={()=>{setSearch('');setOnlySelected(false);setReviewFilter('all');setPage(0)}}>Clear filters</button></div>}
   </section>
   <section className="card import-confirm"><div className="import-section-heading"><span className="import-panel-icon tone-green"><ShieldCheck size={21}/></span><div><span className="import-kicker">STEP 4</span><h2>Confirm import</h2><p>Only selected, valid records will be written. Existing master codes and duplicate draft sessions are rejected. Draft timetables are never published by import.</p></div></div><label className="import-confirm-check"><input type="checkbox" checked={confirmed} disabled={!selected.length||invalid.length>0||busy||(kind==='timetable'&&!draft)} onChange={e=>setConfirmed(e.target.checked)}/> <span>I have verified these {selected.length} selected records and want to save them.</span></label><button className="import-primary-action" disabled={!confirmed||!selected.length||invalid.length>0||busy||(kind==='timetable'&&!draft)} onClick={commit}>{busy?'Validating and saving…':'Import '+selected.length+' records'} <ArrowRight size={16}/></button></section>
  </>}
  {stage==='done'&&<section className="card import-complete"><span className="import-complete-icon tone-green"><CheckCircle size={34}/></span><span className="import-kicker">IMPORT COMPLETE</span><h2>{result}</h2><p>Visit {kind==='timetable'?'Timetable Studio':'Master Data'} to review the saved records. The supplied file was not uploaded to external storage.</p><button onClick={reset}>Start another import <ArrowRight size={16}/></button></section>}
 </section>
}
