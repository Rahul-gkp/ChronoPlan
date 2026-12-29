import {normalizedDate,normalizedTime,type ReviewRow} from './importCore';

/** PDF coordinates are in original page units, with y increasing upward. */
export type TextGlyph={text:string;x:number;y:number;width:number;height:number;rotated?:boolean};
export type PdfRect={x:number;y:number;width:number;height:number};
type Segment={axis:number;lo:number;hi:number};
type Box={left:number;right:number;bottom:number;top:number};
export type PdfCell=Box&{text:string;rotated:boolean;bounded:boolean};
const eps=1.3;
const center=(c:Box)=>(c.left+c.right)/2;
const cy=(c:Box)=>(c.top+c.bottom)/2;
const overlap=(a:number,b:number,c:number,d:number)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
const near=(a:number,b:number)=>Math.abs(a-b)<=eps;
function snapSegments(lines:Segment[]):Segment[]{
 const sorted=[...lines].sort((a,b)=>a.axis-b.axis);let group:Segment[]=[];const out:Segment[]=[];
 const flush=()=>{if(!group.length)return;const axis=group.reduce((sum,s)=>sum+s.axis,0)/group.length;out.push(...group.map(s=>({...s,axis})));group=[]};
 for(const s of sorted){if(group.length&&s.axis-group[0].axis>eps)flush();group.push(s)}flush();return out;
}
function segments(rects:PdfRect[]):{vertical:Segment[];horizontal:Segment[]}{
 const vertical:Segment[]=[],horizontal:Segment[]=[];
 const thinCount=rects.filter(r=>(Math.abs(r.width)<2&&Math.abs(r.height)>3)||(Math.abs(r.height)<2&&Math.abs(r.width)>3)).length;
 for(const r of rects){
 let {x,y,width:w,height:h}=r;if(w<0){x+=w;w=-w}if(h<0){y+=h;h=-h}
 if(w<2&&h>3)vertical.push({axis:x+w/2,lo:y,hi:y+h});
 else if(h<2&&w>3)horizontal.push({axis:y+h/2,lo:x,hi:x+w});
 else if(thinCount<20&&w>2&&h>2){vertical.push({axis:x,lo:y,hi:y+h},{axis:x+w,lo:y,hi:y+h});horizontal.push({axis:y,lo:x,hi:x+w},{axis:y+h,lo:x,hi:x+w})}
 }
 return {vertical:snapSegments(vertical),horizontal:snapSegments(horizontal)};
}
function textOf(items:TextGlyph[]):string{
 // Preserve line breaks; join only adjacent character runs (subscript aliases often differ in baseline).
 let lines:TextGlyph[][]=[];
 for(const g of [...items].sort((a,b)=>b.y-a.y||a.x-b.x)){
  const line=lines.find(line=>Math.abs(line[0].y-g.y)<Math.min(3.1,Math.max(1.8,g.height*.6)));
  if(line)line.push(g);else lines.push([g])
 }
 return lines.map(line=>{
 const sorted=line.sort((a,b)=>a.x-b.x);let text='',end=0;
 for(let i=0;i<sorted.length;i++){const g=sorted[i];if(i&&g.x-end>Math.max(1.2,g.height*.27))text+=' ';text+=g.text;end=g.x+g.width}
 return text.trim()
 }).filter(Boolean).join('\n');
}
export function cellsFromGlyphs(glyphs:TextGlyph[],rects:PdfRect[]):PdfCell[]{
 const {vertical,horizontal}=segments(rects),groups: {box:Box;items:TextGlyph[];bounded:boolean}[]=[];
 for(const g of glyphs){
  if(!g.text.trim())continue;
  const x=g.x+g.width/2,y=g.y+g.height*.3;
  const vv=vertical.filter(s=>s.lo-eps<=y&&s.hi+eps>=y).map(s=>s.axis);
  const hh=horizontal.filter(s=>s.lo-eps<=x&&s.hi+eps>=x).map(s=>s.axis);
  const left=Math.max(...vv.filter(n=>n<x-.3)),right=Math.min(...vv.filter(n=>n>x+.3)),bottom=Math.max(...hh.filter(n=>n<y-.3)),top=Math.min(...hh.filter(n=>n>y+.3));
  const bounded=[left,right,bottom,top].every(Number.isFinite)&&right-left>2&&top-bottom>2;
  const box=bounded?{left,right,bottom,top}:{left:g.x,right:g.x+Math.max(2,g.width),bottom:g.y-1,top:g.y+g.height};
  let group=groups.find(a=>near(a.box.left,box.left)&&near(a.box.right,box.right)&&near(a.box.bottom,box.bottom)&&near(a.box.top,box.top)&&a.bounded===bounded);
  if(!group){group={box,items:[],bounded};groups.push(group)}
  group.items.push(g)
 }
 // A merged header/body region sometimes lacks a thin border in the exported PDF.
 // Split at the independently bounded TIME header baseline, retaining each glyph exactly once.
 const headerCut=groups.filter(g=>/^TIME$/i.test(textOf(g.items))).sort((a,b)=>b.box.top-a.box.top)[0]?.box.bottom;
 const generated:PdfCell[]=[];
 for(const g of groups){
  const emit=(box:Box,items:TextGlyph[],bounded:boolean)=>{const text=textOf(items);if(text)generated.push({...box,text,bounded,rotated:items.some(x=>!!x.rotated)})};
  if(headerCut!==undefined&&g.box.bottom<headerCut-eps&&g.box.top>headerCut+eps){
   const above=g.items.filter(x=>x.y+x.height*.3>=headerCut),below=g.items.filter(x=>x.y+x.height*.3<headerCut);
   emit({...g.box,bottom:headerCut},above,false);emit({...g.box,top:headerCut},below,false)
  }else emit(g.box,g.items,g.bounded)
 }
 return generated;
}
export function timeRanges(text:string):{start:string;end:string}[]{
 // PDF times only auto-extracted when both endpoints contain explicit AM/PM or are explicit 24h with seconds.
 // "3:00 TO 6:00" is ambiguous in these source layouts and remains a review item.
 const results:{start:string;end:string}[]=[];
 const re=/(\d{1,2}(?::\d{2})?\s*(?:am|pm))\s*(?:to|[-–—])\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm))/ig;
 for(const m of text.replace(/\n/g,' ').matchAll(re)){
 const a=normalizedTime(m[1]),b=normalizedTime(m[2]);if(a&&b&&a<b)results.push({start:a,end:b})
 }
 return results;
}
function dateFrom(text:string):string|null{
 const m=text.match(/\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})\b/);
 return m?normalizedDate(m.slice(1).join('-')):null
}
export function sourceWeekday(text:string):number|undefined{
 const words=text.match(/\b(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)\b/gi)??[];
 const days=[...new Set(words.map(w=>['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'].indexOf(w.toUpperCase())+1))];
 return days.length===1?days[0]:undefined;
}
function markerOf(raw:string):ReviewRow['marker']|undefined {
 if(/^X$/i.test(raw.trim()))return 'blocked';
 if(/^FREE(?:\s+PERIOD)?$/i.test(raw.trim()))return 'free';
 if(/\bCANCEL(?:LED|ED)\b/i.test(raw))return 'cancelled';
 if(/\b(?:MAJO\s*R|MINO\s*R|MRTS|CRT|PRE[.\s-]*BOARD|DOUBT|BACKUP|HOLIDAY|BREAK|EXAM|TEST)\b/i.test(raw))return 'special';
}
const fullTime=(c:PdfCell)=>timeRanges(c.text).length>0;
const headerText=(text:string)=>text.replace(/\n/g,' ').trim();
const teacherHint=(raw:string)=>/^[a-z][a-z0-9\s]{0,10}$/i.test(raw)&&!markerOf(raw)?raw.replace(/\s/g,''):'';
export type PdfLayoutResult={rows:ReviewRow[];warnings:string[];cellCount:number;dateCount:number};
export function extractLayout(cells:PdfCell[],page:number,pageWidth:number):PdfLayoutResult{
 const warnings:string[]=[],rows:ReviewRow[]=[];
 const headerCandidates=cells.filter(c=>/^TIME$/i.test(c.text.trim())).sort((a,b)=>b.top-a.top||a.left-b.left);
 if(!headerCandidates.length)return {rows,warnings:['Time headers could not be located. Use normalized CSV/XLSX or manually enter extracted cells.'],cellCount:cells.length,dateCount:0};
 const headerY=headerCandidates[0].top;
 const timeHeads=headerCandidates.filter(c=>Math.abs(c.top-headerY)<28).sort((a,b)=>a.left-b.left).filter((c,i,all)=>i===0||Math.abs(center(c)-center(all[i-1]))>12);
 if(timeHeads.length<1)return {rows,warnings:['No timetable time column detected.'],cellCount:cells.length,dateCount:0};
 const firstHead=timeHeads[0];
 const dateCells=cells.filter(c=>c.right<=firstHead.right+eps&&c.top<=firstHead.bottom+eps&&dateFrom(c.text)).sort((a,b)=>b.top-a.top);
 if(!dateCells.length)warnings.push('Date cells could not be located; dates must be entered manually.');
 const dateCount=new Set(dateCells.map(c=>dateFrom(c.text))).size;
 const lastDateBottom=dateCells.length?Math.min(...dateCells.map(c=>c.bottom)):0;
 for(let i=0;i<timeHeads.length;i++){
 const head=timeHeads[i],next=timeHeads[i+1];const rightEdge=next?.left??pageWidth;
 // Batch header cells intersect the header band to the right; multi-row labels and merged headers stay raw.
 const headers=cells.filter(c=>c.left>=head.right-eps&&c.right<=rightEdge+eps&&c.top<=head.top+4&&c.bottom>=head.bottom-5&&c.top>=head.bottom-1&&c.text.trim()&&!/^(MORNING|EVENING|IIT|NEET)$/i.test(c.text.trim())&&!dateFrom(c.text)).sort((a,b)=>a.left-b.left);
 const times=cells.filter(c=>near(c.left,head.left)||center(c)>=head.left-eps&&center(c)<=head.right+eps).filter(c=>c.top<=head.bottom+eps&&fullTime(c)&&c.bottom>=lastDateBottom-15);
 const relevant=cells.filter(c=>c.left>=head.right-eps&&c.right<=rightEdge+eps&&c.top<=head.bottom+eps&&c.bottom>=lastDateBottom-eps&&c.text.trim()&&!dateFrom(c.text)&&! /^(DAY|TEACHER NAME|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)$/i.test(c.text.trim()));
 if(!times.length){warnings.push('No clear time ranges in timetable section '+(i+1));continue}
 const maxT=Math.max(...times.map(t=>t.top)),minT=Math.min(...times.map(t=>t.bottom));
 for(const c of relevant){
  if(c.top>maxT+5||c.bottom<minT-5)continue;
  // Grid cell overlap determines candidates without inventing labels for blank columns.
  const hs=headers.filter(h=>overlap(h.left,h.right,c.left,c.right)>Math.min(h.right-h.left,c.right-c.left)*.35);
  const ts=times.filter(t=>overlap(t.bottom,t.top,c.bottom,c.top)>Math.min(t.top-t.bottom,c.top-c.bottom)*.3);
  const byDate=dateCells.filter(d=>cy(c)>=d.bottom-eps&&cy(c)<=d.top+eps);
  const sourceDateText=byDate.length===1?byDate[0].text:undefined;
  const nearestDate=sourceDateText?dateFrom(sourceDateText):null;
  const raw=headerText(c.text);
  // Skip unrecognizable out-of-table text only if no physical/time overlap.
  if(!ts.length&&!timeRanges(raw).length)continue;
  const timesOwn=timeRanges(raw);const timesRow=ts.flatMap(t=>timeRanges(t.text));
  const explicitTimes=timesOwn.length===1?timesOwn:timesOwn.length?[]:timesRow;
  const uniqueTimes=[...new Map(explicitTimes.map(t=>[t.start+'|'+t.end,t])).values()];
  const tm=uniqueTimes.length===1?uniqueTimes[0]:undefined;
  const batchRaw=hs.map(h=>headerText(h.text)).join(' + ');
  const marker=markerOf(raw);
  const rawNoClass=marker==='blocked';
  const rawSpecial=!!marker&&!rawNoClass;
  const hints:string[]=[];
  if(!nearestDate)hints.push('Date is uncertain');
  if(!tm)hints.push('Multiple or ambiguous times; enter exact start and end');
  if(ts.length>1&&!timesOwn.length)hints.push('Merged vertical cell: verify actual timing');
  if(hs.length!==1)hints.push(hs.length?'Merged or multiple batch headings; verify combination':'No clear batch heading; map manually');
  if(rawSpecial)hints.push('Special session: choose approved session category and exact time');
  if(rawNoClass)hints.push('X is an explicit blocked/no-class marker, not an ordinary lecture');
  if(!c.bounded||c.rotated)hints.push('Uncertain/rotated source cell');
  if(!rawNoClass&&!rawSpecial&&!teacherHint(raw))hints.push('Unrecognized cell text; map manually');
  if(timesOwn.length)hints.push('Cell contains its own timing; verify against header time');
  hints.push('Verify branch, batch, subject and teacher; no subject eligibility inferred.');
  rows.push({id:'p'+page+'-'+i+'-'+rows.length,source:'Page '+page+' · '+(i===0?'morning':'evening/section '+(i+1))+' · x '+Math.round(c.left)+' y '+Math.round(c.top),sourceDateText,sourceDay:sourceDateText?sourceWeekday(sourceDateText):undefined,marker,evidence:{kind:'pdf',page,rect:[c.left,c.bottom,c.right,c.top]},raw:raw+' | Header: '+(batchRaw||'(blank)')+' | Time: '+ts.map(t=>headerText(t.text)).join(' / '),confidence:hints.length>2?'low':'review',included:false,reviewed:false,notes:hints,fields:{date:nearestDate||'',start:tm?.start||'',end:tm?.end||'',branch:'',batch:batchRaw,subject:'',teacher:teacherHint(raw),room:'',type:'',title:rawSpecial||rawNoClass?raw:'',status:marker==='cancelled'?'cancelled':'scheduled'}});
 }
 }
 if(!rows.length)warnings.push('No schedule cells could be confidently located. PDF may be scanned or use an unsupported layout.');
 warnings.push('All PDF rows are initially unselected. Blank cells are not imported; explicit X markers are retained as review items. Do not treat extracted cells as a verified timetable.');
 return {rows,warnings,cellCount:cells.length,dateCount};
}

/** Matrix workbook import. The selected row contains actual batch/time labels.
 * Repeated empty/merged date cells use the most recent explicit date, all matrix
 * results are intentionally unselected and require a human review.
 */
export function extractMatrix(sheet:import('./importCore').Sheet,headerRow:number):{rows:ReviewRow[];warnings:string[]}{
 const header=sheet.rows[headerRow]??[];
 const timeCols=header.map((x,i)=>/^time(?:\s*(slot|range))?$/i.test(headerText(x))?i:-1).filter(i=>i>=0);
 if(!timeCols.length)return {rows:[],warnings:['No TIME column in selected header row. Choose a row with TIME and batch headings, or use normalized rows.']};
 const dateCol=header.findIndex(x=>/\bdate\b/i.test(x));
 const warnings:string[]=[];if(dateCol<0)warnings.push('Date heading not recognized. Dates must be mapped manually.');
 let currentDate='',currentDateText='';const rows:ReviewRow[]=[];
 for(let r=headerRow+1;r<sheet.rows.length;r++){
  const source=sheet.rows[r];
  const next=dateCol>=0?dateFrom(source[dateCol]??'')||normalizedDate(source[dateCol]??''):null;
  if(next){currentDate=next;currentDateText=source[dateCol]??'';}
  for(let section=0;section<timeCols.length;section++){
   const timeCol=timeCols[section];const ending=timeCols[section+1]??header.length;
   const ranges=timeRanges(source[timeCol]??'');
   const d=next||currentDate;
   for(let c=timeCol+1;c<ending;c++){
    const text=(source[c]??'').trim();if(!text)continue;
    const merged=sheet.merges?.find(m=>m.top===r&&m.left===c);
    const endCol=Math.min(merged?.right??c,ending-1);
    const batchLabels=header.slice(c,endCol+1).filter(x=>x.trim());
    // Empty headers / ambiguous cells remain reviewable; non-session no date rows ignored.
    if(!d&&!ranges.length)continue;
    if(!ranges.length&&!merged&&!(timeRanges(text).length))continue;
    const tmOwn=timeRanges(text),times=tmOwn.length?tmOwn:ranges;
    const tm=times.length===1&&(!merged||merged.bottom===merged.top||tmOwn.length===1)?times[0]:undefined;
    const marker=markerOf(text),special=!!marker,blocked=marker==='blocked';
    const notes=['Review matrix cell; verify branch, batch, subject and teacher.',...(!tm?['Time ambiguous or merged across rows']:[]),...(!batchLabels.length||batchLabels.length>1?['Blank or combined batch headings']:[]),...(blocked?['X is an explicit blocked/no-class marker']:[])];
    rows.push({id:'matrix-'+r+'-'+c,source:sheet.name+' · row '+(r+1)+' col '+(c+1),sourceDateText:currentDateText,sourceDay:sourceWeekday(currentDateText),marker,evidence:{kind:'sheet',row:r,header:headerRow,column:c,lastColumn:endCol},raw:text+' | Header: '+batchLabels.join(' + ')+' | Time: '+(source[timeCol]??''),confidence:notes.length>1?'low':'review',included:false,reviewed:false,notes,fields:{date:d,start:tm?.start??'',end:tm?.end??'',branch:'',batch:batchLabels.join(' + '),subject:'',teacher:teacherHint(text),room:'',type:'',title:special||blocked?text:'',status:marker==='cancelled'?'cancelled':'scheduled'}});
   }
  }
 }
 warnings.push('Matrix rows require explicit review. Blank cells are not imported. Combined header labels are suggestions only.');
 return {rows,warnings};
}
