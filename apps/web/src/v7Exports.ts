import {labeledRooms} from './roomDirectory';
import type {PaperSize} from "exceljs";
import type {Master} from './api';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import {isoDay,localTime,addDay} from './studioUtils';
export type Paper='A4 portrait'|'A4 landscape'|'A3 portrait'|'A3 landscape';
export type ExportDesign={
 versionId:string;week:string;branch:string;batch:string;teacher:string;layout:'agenda'|'matrix';
 paper:Paper;fontSize:8|9|10|11|12;font:'sans'|'serif'|'mono';palette:'indigo'|'forest'|'mono'|'session';
 title:string;footer:string;legend:boolean;showTeachers:boolean;showRooms:boolean;showStatus:boolean;
 showCancelled:boolean;names:'names'|'codes';includeBranchSheets:boolean;
};
export const defaultDesign:ExportDesign={
 versionId:'',week:'',branch:'',batch:'',teacher:'',layout:'agenda',paper:'A4 landscape',fontSize:10,font:'sans',palette:'indigo',
 title:'Weekly timetable',footer:'',legend:true,showTeachers:true,showRooms:true,showStatus:true,showCancelled:true,names:'names',includeBranchSheets:false,
};
export const paperColumns:Record<Paper,number>={'A4 portrait':3,'A4 landscape':6,'A3 portrait':5,'A3 landscape':9};
export const fontCss:Record<ExportDesign['font'],string>={sans:'Arial,sans-serif',serif:'Georgia,serif',mono:'Courier New,monospace'};
export const fontExcel:Record<ExportDesign['font'],string>={sans:'Arial',serif:'Georgia',mono:'Courier New'};
export const dayLabel=(day:string)=>new Intl.DateTimeFormat('en-IN',{weekday:'short',day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
export type ExportCell={text:string;fill?:string};
export type ExportTable={name:string;headers:string[];rows:ExportCell[][];widths:number[]};
export type ExportModel={title:string;subtitle:string;footer:string;tables:ExportTable[];sessions:ExportTable;legend:ExportTable|null;count:number;branches:{name:string;table:ExportTable}[]};

const named=(data:{id:string;name:string;code?:string}[],id:string|undefined|null,style:'names'|'codes')=>{
 if(!id)return '—';const row=data.find(x=>x.id===id);return row?(style==='codes'?row.code||row.name:row.name):'Unknown';
};
const list=(data:{id:string;name:string;code?:string}[],ids:string[],style:'names'|'codes')=>ids.length?ids.map(id=>named(data,id,style)).join(', '):'—';
const validColor=(v:string|undefined)=>v&&/^#[0-9a-f]{6}$/i.test(v)?v.toUpperCase():null;
const tone=(d:ExportDesign,color?:string)=>d.palette==='session'?(validColor(color)||'#4F46E5'):d.palette==='forest'?'#166534':d.palette==='mono'?'#4B5563':'#4F46E5';
export const headerTone=(d:ExportDesign)=>tone(d);
// Blend toward white for legible black text regardless of chosen session color.
const pale=(color:string)=>'#'+[1,3,5].map(n=>Math.round(parseInt(color.slice(n,n+2),16)*.16+255*.84).toString(16).padStart(2,'0')).join('').toUpperCase();
const time=(s:string,tz:string)=>localTime(s,tz).slice(11,16);
function statusOf(e:Session){return e.status==='cancelled'?'Cancelled':e.actualStatus==='reported_cancelled'?'Reported cancelled':e.actualStatus==='timing_change_requested'?'Timing change requested':e.actualStatus==='confirmed_completed'||e.status==='confirmed_completed'?'Completed':'Scheduled';}
function statusPair(e:Session){return [e.status==='cancelled'?'Cancelled':e.status==='confirmed_completed'?'Completed':'Scheduled',e.actualStatus?.replaceAll('_',' ')||'—'];}
export function exportEntries(v:ScheduleVersion,d:ExportDesign){
 return v.entries.filter(e=>(!d.branch||e.branchId===d.branch)&&(!d.batch||e.batchIds.includes(d.batch))&&(!d.teacher||e.teacherIds.includes(d.teacher))&&(d.showCancelled||e.status!=='cancelled')).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||Date.parse(a.end)-Date.parse(b.end)||a.id.localeCompare(b.id));
}
function sessionHeading(e:Session,m:Master,d:ExportDesign){return [e.title||named(m.sessionTypes,e.typeId,d.names),e.subjectId?named(m.subjects,e.subjectId,d.names):''].filter(Boolean).join(' · ')}
function agenda(m:Master,entries:Session[],d:ExportDesign):ExportTable{
 const headers=['Date','Start','End','Branch','Batches','Session / subject','Type'];
 if(d.showTeachers)headers.push('Teachers');if(d.showRooms)headers.push('Rooms');if(d.showStatus)headers.push('Scheduled status','Reported actual');
 const widths=[18,9,9,18,24,38,16];if(d.showTeachers)widths.push(24);if(d.showRooms)widths.push(18);if(d.showStatus)widths.push(17,24);
 return {name:'Session list',headers,widths,rows:entries.map(e=>{
  const type=m.sessionTypes.find(x=>x.id===e.typeId);
  const values=[isoDay(e.start,m.timezone),time(e.start,m.timezone),time(e.end,m.timezone),named(m.branches,e.branchId,d.names),list(m.batches,e.batchIds,d.names),sessionHeading(e,m,d),named(m.sessionTypes,e.typeId,d.names)];
  if(d.showTeachers)values.push(list(m.teachers,e.teacherIds,d.names));if(d.showRooms)values.push(list(labeledRooms(m.rooms),e.roomIds,d.names));if(d.showStatus)values.push(...statusPair(e));
  return values.map((text,i)=>({text,fill:i===5?pale(tone(d,type?.color)):undefined}));
 })};
}
function matrix(m:Master,entries:Session[],d:ExportDesign):ExportTable[]{
 if(!entries.length)return [];
 // Choose only batches actually present in the selected scope. Preserve combined and unassigned sessions.
 const seen=new Set(entries.flatMap(e=>e.batchIds)),ids=m.batches.filter(b=>seen.has(b.id)&&(!d.batch||b.id===d.batch)).map(b=>b.id);
 for(const id of seen)if(!ids.includes(id)&&(!d.batch||id===d.batch))ids.push(id);
 if(entries.some(e=>!e.batchIds.length))ids.push('');
 const groups:ExportTable[]=[];
 for(let i=0;i<ids.length;i+=paperColumns[d.paper]){
  const subset=ids.slice(i,i+paperColumns[d.paper]);
  const rows=new Map<string,{day:string;range:string;start:number;end:number;cells:Session[][]}>();
  for(const e of entries){
   const indices=subset.map((id,n)=>id?e.batchIds.includes(id)?n:-1:!e.batchIds.length?n:-1).filter(n=>n!==-1);
   if(!indices.length)continue;
   const day=isoDay(e.start,m.timezone),range=time(e.start,m.timezone)+'–'+time(e.end,m.timezone);
   const key=Date.parse(e.start)+'|'+Date.parse(e.end);
   if(!rows.has(key))rows.set(key,{day,range,start:Date.parse(e.start),end:Date.parse(e.end),cells:subset.map(()=>[])});
   const row=rows.get(key)!;indices.forEach(n=>row.cells[n].push(e));
  }
  function block(e:Session){return [sessionHeading(e,m,d),named(m.sessionTypes,e.typeId,d.names),e.batchIds.length>1?'Combined: '+list(m.batches,e.batchIds,d.names):'',d.showTeachers?'Teacher: '+list(m.teachers,e.teacherIds,d.names):'',d.showRooms?'Room: '+list(labeledRooms(m.rooms),e.roomIds,d.names):'',d.showStatus?statusOf(e):''].filter(Boolean).join('\n')}
  const sorted=[...rows.values()].sort((a,b)=>a.start-b.start||a.end-b.end);
  groups.push({name:'Batch matrix '+(groups.length+1),headers:['Date','Time',...subset.map(id=>{
   const b=m.batches.find(x=>x.id===id);return id?named(m.batches,id,d.names)+(b?' · '+named(m.branches,b.branchId,d.names):''):'No batch assigned';
  })],widths:[18,16,...subset.map(()=>30)],rows:sorted.map(row=>[{text:row.day},{text:row.range},...row.cells.map(c=>({
   text:c.map(block).join('\n────────\n'),
   fill:c.length===1?pale(tone(d,m.sessionTypes.find(t=>t.id===c[0].typeId)?.color)):undefined,
  }))])});
 }
 return groups;
}
export function buildExportModel(m:Master,v:ScheduleVersion,d:ExportDesign):ExportModel{
 const entries=exportEntries(v,d),sessions=agenda(m,entries,d);
 const scope=[d.branch?'Branch: '+named(m.branches,d.branch,d.names):'',d.batch?'Batch: '+named(m.batches,d.batch,d.names):'',d.teacher?'Teacher: '+named(m.teachers,d.teacher,d.names):''].filter(Boolean).join(' | ')||'All branches, batches and teachers';
 const typeIds=new Set(entries.map(e=>e.typeId));
 const legend:ExportTable|null=d.legend?{name:'Legend',headers:['Session type','Code','Meaning'],widths:[25,14,40],rows:[...m.sessionTypes.filter(t=>typeIds.has(t.id)).map(t=>[{text:t.name,fill:pale(tone(d,t.color))},{text:t.code},{text:[t.blocksResources?'Blocks resources':'Does not block resources',t.studentVisible?'Student-visible type':'Internal type'].join(' · ')}]),...(d.showStatus?[[{text:'Scheduled / completed / cancelled'},{text:'Status'},{text:'Scheduled plan and separately reported actual status'}]]:[])]}:null;
 const branches=d.includeBranchSheets?m.branches.filter(b=>entries.some(e=>e.branchId===b.id)).map(b=>({name:b.code||b.name,table:agenda(m,entries.filter(e=>e.branchId===b.id),d)})):[];
 return {title:d.title.trim()||'Weekly timetable',subtitle:`${dayLabel(v.weekStart)} – ${dayLabel(addDay(v.weekStart,6))} · ${scope} · ${v.state.toUpperCase()} r${v.revision} · ${m.timezone} · INTERNAL COPY`,
 footer:d.footer.trim(),tables:d.layout==='matrix'?matrix(m,entries,d):[sessions],sessions,legend,count:entries.length,branches};
}
export function safeSheetName(name:string,existing:string[]):string{
 const base=name.replace(/[\\/*?:\[\]]/g,'-').replace(/^'+|'+$/g,'').slice(0,31)||'Timetable';
 let result=base,i=2;while(existing.some(x=>x.toLowerCase()===result.toLowerCase())){const suffix=' '+i++;result=base.slice(0,31-suffix.length)+suffix}return result;
}
export async function exportWorkbook(model:ExportModel,d:ExportDesign){
 const {default:ExcelJS}=await import('exceljs'),w=new ExcelJS.Workbook();w.creator='ChronoPlan';
 const add=(table:ExportTable,name=table.name)=>{
  const sheet=w.addWorksheet(safeSheetName(name,w.worksheets.map(s=>s.name)));
  const columns=table.headers.length;
  sheet.mergeCells(1,1,1,columns);sheet.getCell('A1').value=model.title;
  sheet.mergeCells(2,1,2,columns);sheet.getCell('A2').value=model.subtitle;
  sheet.getRow(1).font={name:fontExcel[d.font],size:d.fontSize+4,bold:true};
  sheet.getRow(2).font={name:fontExcel[d.font],size:d.fontSize};sheet.getRow(2).alignment={wrapText:true};sheet.getRow(2).height=32;
  const head=sheet.addRow(table.headers);head.font={bold:true,name:fontExcel[d.font],size:d.fontSize,color:{argb:'FFFFFFFF'}};head.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+headerTone(d).slice(1)}};head.alignment={wrapText:true,vertical:'middle'};
  table.rows.forEach(row=>{const r=sheet.addRow(row.map(c=>c.text));r.font={name:fontExcel[d.font],size:d.fontSize};r.alignment={vertical:'top',wrapText:true};
   let lines=1;row.forEach((c,i)=>{if(c.fill)r.getCell(i+1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+c.fill.slice(1)}};lines=Math.max(lines,c.text.split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/Math.max(5,table.widths[i]-3))),0))});
   r.height=Math.min(407,Math.max(18,lines*(d.fontSize+4)+4));
  });
  sheet.columns.forEach((c,i)=>{c.width=table.widths[i]||22});
  sheet.views=[{state:'frozen',ySplit:3,xSplit:d.layout==='matrix'&&name.startsWith('Batch matrix')?2:0}];
  sheet.pageSetup={paperSize:(d.paper.startsWith('A3')?8:9) as PaperSize,orientation:d.paper.endsWith('landscape')?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.3,right:.3,top:.4,bottom:.4,header:.15,footer:.15},printTitlesRow:'1:3'};
  sheet.headerFooter={oddFooter:'&L'+model.footer.replaceAll('&','&&')+'&RPage &P of &N'};
  if(name==='Session list'||name.startsWith('Branch '))sheet.autoFilter={from:{row:3,column:1},to:{row:Math.max(3,3+table.rows.length),column:columns}};
 };
 model.tables.forEach(t=>add(t));if(d.layout==='matrix')add(model.sessions);model.branches.forEach(b=>add(b.table,'Branch '+b.name));if(model.legend)add(model.legend);
 return w;
}
