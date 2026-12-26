import {useEffect,useMemo,useState} from 'react';
import type {Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {Download,FileSpreadsheet,Printer,SlidersHorizontal,CalendarRange} from 'lucide-react';
import {EmptyState,PanelHeader,Pill,SectionHero} from './secondary-ui';
import {buildExportModel,defaultDesign,fontCss,headerTone,exportWorkbook,type ExportDesign,type ExportTable,type Paper} from './v7Exports';
import './v7Exports.css';
type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
const papers:Paper[]=['A4 portrait','A4 landscape','A3 portrait','A3 landscape'];
function PreviewTable({table,heading,empty=true}:{table:ExportTable;heading?:boolean;empty?:boolean}){
 return <div className="v7-export-table-wrap">{heading&&<h3>{table.name}</h3>}{table.rows.length?<table aria-label={table.name} className="v7-export-table">
   <thead><tr>{table.headers.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
   <tbody>{table.rows.map((r,n)=><tr key={n}>{r.map((cell,i)=><td style={cell.fill?{backgroundColor:cell.fill}:undefined} key={i}>{cell.text}</td>)}</tr>)}</tbody>
  </table>:empty?<p>No sessions match these filters.</p>:null}</div>
}
export default function V7ExportDesigner({o,m,versions,report,role}:Props){
 const [design,setDesign]=useState<ExportDesign>(defaultDesign),[busy,setBusy]=useState(false);
 useEffect(()=>{setDesign({...defaultDesign});setBusy(false)},[o]);
 const weeks=[...new Set(versions.map(v=>v.weekStart))].sort().reverse();
 const versionsForWeek=versions.filter(v=>v.weekStart===(weeks.includes(design.week)?design.week:weeks[0])).sort((a,b)=>Number(b.state==='published')-Number(a.state==='published')||b.revision-a.revision);
 const v=versionsForWeek.find(v=>v.id===design.versionId)||versionsForWeek[0];
 const current={...design,branch:m.branches.some(x=>x.id===design.branch)?design.branch:'',batch:m.batches.some(x=>x.id===design.batch)?design.batch:'',teacher:m.teachers.some(x=>x.id===design.teacher)?design.teacher:''};
 const model=useMemo(()=>v?buildExportModel(m,v,current):null,[m,v,design]);
 function patch<K extends keyof ExportDesign>(key:K,value:ExportDesign[K]){setDesign(d=>({...d,[key]:value}))}
 async function excel(){
  if(!model||!v||busy||!model.count)return;
  setBusy(true);
  try{
   const workbook=await exportWorkbook(model,current),buffer=await workbook.xlsx.writeBuffer();
   const url=URL.createObjectURL(new Blob([buffer as ArrayBuffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
   const a=document.createElement('a');a.href=url;a.download='ChronoPlan-'+v.weekStart+'-'+v.state+'-r'+v.revision+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);report('Editable timetable workbook downloaded.');
  }catch(err){report(err instanceof Error?err.message:String(err))}finally{setBusy(false)}
 }
 if(!['owner','academic_manager','operator'].includes(role||''))return <section className="cp-secondary"><EmptyState icon={FileSpreadsheet} title="Export unavailable" description="This workspace role cannot access internal timetable exports."/></section>;
 return <section className="cp-secondary v7-designer">
  <SectionHero eyebrow="V7 · Export centre" title="Timetable print &amp; Excel designer" description="Create a tailored weekly timetable with live preview, printable pages and an editable Excel workbook." icon={FileSpreadsheet} actions={<><button disabled={!model?.count||busy} className="secondary" onClick={()=>window.print()}><Printer size={16}/> Print / Save as PDF</button><button disabled={!model?.count||busy} onClick={()=>void excel()}><Download size={16}/> {busy?'Preparing workbook…':'Download Excel'}</button></>}><Pill tone="neutral">Internal copy · no contacts exported</Pill></SectionHero>
  <div className="sec-panel v7-designer-controls"><PanelHeader title="Choose the schedule" description="Week and version are explicit; draft and historical records are labelled internal, not published." icon={CalendarRange}/>
  <div className="sec-filters">
   <label>Week<select value={weeks.includes(design.week)?design.week:weeks[0]||''} onChange={e=>setDesign(d=>({...d,week:e.target.value,versionId:''}))}>{weeks.length?weeks.map(w=><option key={w}>{w}</option>):<option>No weeks</option>}</select></label>
   <label>Version<select value={v?.id||''} onChange={e=>patch('versionId',e.target.value)}>{versionsForWeek.length?versionsForWeek.map(x=><option key={x.id} value={x.id}>{x.state} · r{x.revision}</option>):<option>No versions</option>}</select></label>
   <label>Branch<select value={current.branch} onChange={e=>setDesign(d=>({...d,branch:e.target.value,batch:'',teacher:''}))}><option value="">All branches</option>{m.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <label>Batch<select value={current.batch} onChange={e=>patch('batch',e.target.value)}><option value="">All batches</option>{m.batches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>Teacher<select value={current.teacher} onChange={e=>patch('teacher',e.target.value)}><option value="">All teachers</option>{m.teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   <label>Layout<select value={design.layout} onChange={e=>patch('layout',e.target.value as ExportDesign['layout'])}><option value="agenda">Session list</option><option value="matrix">Weekly batch matrix</option></select></label>
  </div></div>
  <div className="sec-panel v7-designer-controls"><PanelHeader title="Design and paper" description="The preview reflects the layout and fields included in your exported document." icon={SlidersHorizontal}/>
   <div className="sec-filters"><label>Paper<select value={design.paper} onChange={e=>patch('paper',e.target.value as Paper)}>{papers.map(p=><option key={p}>{p}</option>)}</select></label>
    <label>Font<select value={design.font} onChange={e=>patch('font',e.target.value as ExportDesign['font'])}><option value="sans">Sans serif</option><option value="serif">Serif</option><option value="mono">Monospace</option></select></label>
    <label>Font size<select value={design.fontSize} onChange={e=>patch('fontSize',Number(e.target.value) as ExportDesign['fontSize'])}>{[8,9,10,11,12].map(n=><option key={n} value={n}>{n} pt</option>)}</select></label>
    <label>Colour theme<select value={design.palette} onChange={e=>patch('palette',e.target.value as ExportDesign['palette'])}><option value="indigo">Indigo</option><option value="forest">Forest green</option><option value="mono">Greyscale</option><option value="session">Session-type colours</option></select></label>
    <label>Display labels<select value={design.names} onChange={e=>patch('names',e.target.value as ExportDesign['names'])}><option value="names">Full names</option><option value="codes">Short codes</option></select></label>
    <label>Header title<input maxLength={120} value={design.title} onChange={e=>patch('title',e.target.value)}/></label>
    <label>Footer text<input maxLength={180} value={design.footer} onChange={e=>patch('footer',e.target.value)} placeholder="Prepared by / institute name"/></label>
   </div>
   <div className="v7-export-toggles">{([
    ['showTeachers','Teacher labels'],['showRooms','Classroom labels'],['showStatus','Schedule and actual status'],['showCancelled','Cancelled sessions'],['legend','Legend'],['includeBranchSheets','Separate branch sheets (Excel)'],
   ] as [keyof Pick<ExportDesign,'showTeachers'|'showRooms'|'showStatus'|'showCancelled'|'legend'|'includeBranchSheets'>,string][]).map(([key,label])=><label key={key}><input type="checkbox" checked={design[key]} onChange={e=>patch(key,e.target.checked)}/> {label}</label>)}</div>
   {design.paper.endsWith('portrait')&&design.layout==='agenda'&&<p className="sec-callout">Portrait may be cramped with many columns. Try a landscape page, smaller font or fewer optional fields.</p>}
  </div>
  {!model?<div className="sec-panel v7-designer-controls"><EmptyState icon={FileSpreadsheet} title="No schedules yet" description="Create a timetable version before designing an export."/></div>:<div className="sec-panel v7-preview-panel">
   <div className="v7-designer-controls"><PanelHeader title="Print preview" description={`${model.count} sessions · ${design.paper} · ${design.fontSize} pt`} icon={Printer}/></div>
   <style media="print">{`@page{size:${design.paper};margin:8mm}`}</style>
   <div className="v7-export-document" style={{fontFamily:fontCss[design.font],fontSize:design.fontSize+'pt','--v7-export-header':headerTone(design)} as React.CSSProperties}>
    {(model.tables.length?model.tables: [{name:'Timetable',headers:[],rows:[],widths:[]}]).map((table,i)=><section className="v7-export-page" key={table.name}>
      <header className="v7-export-heading"><h2>{model.title}</h2><p>{model.subtitle}</p>{design.layout==='matrix'&&model.tables.length>1&&<small>Matrix group {i+1} / {model.tables.length}</small>}</header>
      <PreviewTable table={table}/>{i===model.tables.length-1&&model.legend&&<PreviewTable table={model.legend} heading/>}
      {model.footer&&<footer>{model.footer}</footer>}
    </section>)}
   </div>
  </div>}
 </section>
}
