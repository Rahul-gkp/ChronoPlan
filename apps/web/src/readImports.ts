import {parseCsv,type Sheet,type ReviewRow} from './importCore';
import {cellsFromGlyphs,extractLayout,type PdfRect,type TextGlyph} from './pdfLayout';
const MAX_FILE=20*1024*1024;
const MAX_ROWS=12000;
export async function readWorkbook(file:File):Promise<Sheet[]>{
 if(file.size>MAX_FILE)throw Error('Maximum import size is 20 MB.');
 const ext=file.name.split('.').at(-1)?.toLowerCase();
 if(ext==='csv'){
  const rows=parseCsv(await file.text());if(rows.length>MAX_ROWS||rows.some(r=>r.length>250))throw Error('Maximum 12,000 rows and 250 columns per import. Split this file.');
  return [{name:file.name,rows,notes:[]}];
 }
 if(ext==='xls')throw Error('Legacy .xls is not supported by ExcelJS. Open it in Excel or LibreOffice and Save As .xlsx or .csv before importing.');
 if(ext!=='xlsx')throw Error('Choose .xlsx or .csv.');
 const {default:ExcelJS}=await import('exceljs');
 const w=new ExcelJS.Workbook();
 await w.xlsx.load(await file.arrayBuffer());
 const result:Sheet[]=[];
 for(const s of w.worksheets){
  if(s.rowCount>MAX_ROWS||s.columnCount>250)throw Error('Sheet exceeds 12,000 rows or 250 columns. Split it first.');
  const rows:string[][]=[];let formulaCount=0,mergedCount=0;
  for(let i=1;i<=s.rowCount;i++){
   const r=s.getRow(i),row:string[]=[];
   for(let j=1;j<=s.columnCount;j++){
    const c=r.getCell(j);if(c.type===ExcelJS.ValueType.Merge){row.push('');mergedCount++;continue}
    const v=c.value;
    if(v instanceof Date){
     const timeFormat=/(?:h+|s+)/i.test(c.numFmt??'')&&!/(?:y+|d+)/i.test(c.numFmt??'');
     row.push(timeFormat?v.toISOString().slice(11,16):v.toISOString().slice(0,10));
    }else if(c.type===ExcelJS.ValueType.Formula){
     formulaCount++;row.push(c.result===undefined||c.result===null?'':String(c.result))
    }else row.push(c.text??'');
   }rows.push(row);
  }
  const colIndex=(letters:string)=>[...letters].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;
  const merges=(s.model.merges??[]).map(a=>a.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/)).filter((x):x is RegExpMatchArray=>!!x).map(a=>({top:+a[2]-1,left:colIndex(a[1]),bottom:+a[4]-1,right:colIndex(a[3])}));
  result.push({name:s.name,rows,merges,notes:[...(formulaCount?[formulaCount+' formula cells read as cached values; formulas are never executed.']:[]),...(mergedCount?[mergedCount+' subordinate merged cells retained as blanks; review original merged-cell headings and assignments.']:[])]});
 }
 return result
}
export type PdfRead={rows:ReviewRow[];warnings:string[];pages:number;cellCount:number;dateCount:number};
export async function readPdf(file:File):Promise<PdfRead>{
 if(file.size>MAX_FILE)throw Error('Maximum PDF size is 20 MB.');
 const pdfjs=await import('pdfjs-dist');
 const worker=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
 pdfjs.GlobalWorkerOptions.workerSrc=worker;
 const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;
 try{
  if(doc.numPages>25)throw Error('Maximum 25 PDF pages per import. Split large PDFs.');
  const result:PdfRead={rows:[],warnings:[],pages:doc.numPages,cellCount:0,dateCount:0};
  for(let n=1;n<=doc.numPages;n++){
   const p=await doc.getPage(n);const t=await p.getTextContent();const ops=await p.getOperatorList();const rects:PdfRect[]=[];
   const glyphs:TextGlyph[]=[];
   for(const item of t.items){
    if(!('str' in item)||!item.str.trim())continue;
    const x=item.transform[4],y=item.transform[5];
    glyphs.push({text:item.str,x,y,width:item.width,height:item.height||Math.abs(item.transform[3]),rotated:Math.abs(item.transform[1])+Math.abs(item.transform[2])>1});
   }
   for(let i=0;i<ops.fnArray.length;i++){
    if(ops.fnArray[i]!==pdfjs.OPS.constructPath)continue;
    const a=ops.argsArray[i];
    // The supplied Excel-export layouts use page-coordinate rectangular grid paths.
    if(a[0]?.length===1&&a[0][0]===pdfjs.OPS.rectangle&&a[1]?.length===4){const [x,y,width,height]=a[1];rects.push({x,y,width,height})}
   }
   if(!glyphs.length){result.warnings.push('Page '+n+': scanned/image-only PDF, no selectable text. OCR is not included in this release.');continue}
   const cells=cellsFromGlyphs(glyphs,rects);
   const extracted=extractLayout(cells,n,p.getViewport({scale:1}).width);
   result.rows.push(...extracted.rows);result.warnings.push(...extracted.warnings.map(w=>'Page '+n+': '+w));result.cellCount+=extracted.cellCount;result.dateCount+=extracted.dateCount;
   p.cleanup();
  }
  if(result.rows.length>3000)throw Error('PDF produced more than 3,000 review items. Split it.');
  return result;
 }finally{await doc.destroy()}
}
