import {describe,it,expect} from 'vitest';
import {cellsFromGlyphs,extractLayout,timeRanges,type PdfRect,type TextGlyph} from './pdfLayout';
import {readFile} from 'node:fs/promises';
describe('PDF layout review',()=>{
 it('does not infer ambiguous am/pm',()=>{expect(timeRanges('3:00 TO 6:00')).toEqual([]);expect(timeRanges('3PM - 6PM')).toEqual([{start:'15:00',end:'18:00'}]);expect(timeRanges('03:00PM to 04:30PM\n03:15PM to 04:30PM')).toHaveLength(2)});
 it('uses grid coordinates, retains X and requires review',()=>{
  const rects:PdfRect[]=[];const glyphs:TextGlyph[]=[];
  const cell=(x:number,y:number,w:number,h:number,text:string)=>{rects.push({x,y,width:w,height:h});glyphs.push({text,x:x+3,y:y+h/2-1,width:Math.min(w-4,20),height:4})};
  cell(0,80,30,20,'DATE');cell(30,80,55,20,'TIME');cell(85,80,25,20,'A1+B1');cell(110,80,25,20,'C1');
  cell(0,40,30,40,'04-01-2027');cell(30,60,55,20,'8AM to 9AM');cell(85,60,25,20,'T01');cell(110,60,25,20,'X');cell(30,40,55,20,'10AM to 11AM');cell(85,40,25,20,'T02');
  const r=extractLayout(cellsFromGlyphs(glyphs,rects),1,135);
  expect(r.rows.some(x=>x.fields.batch==='A1+B1'&&x.fields.teacher==='T01'&&x.fields.date==='2027-01-04')).toBe(true);
  expect(r.rows.some(x=>x.fields.title==='X'&&!x.included)).toBe(true);
  expect(r.rows.every(x=>!x.reviewed&&!x.included)).toBe(true);
 });
 const files=process.env.CHRONOPLAN_PDF_FIXTURES?.split('|')??[];
 it.skipIf(!files.length)('reviews supplied local-only PDF fixtures without auto-selecting records',async()=>{
  const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
  for(const filename of files){
   const d=await pdfjs.getDocument({data:new Uint8Array(await readFile(filename)),isEvalSupported:false,useSystemFonts:true}).promise;
   const page=await d.getPage(1),ops=await page.getOperatorList(),txt=await page.getTextContent();
   const glyphs:TextGlyph[]=txt.items.filter(x=>'str'in x).map(x=>{if(!('str'in x))throw Error();return {text:x.str,x:x.transform[4],y:x.transform[5],width:x.width,height:x.height||Math.abs(x.transform[3])}});
   const rects:PdfRect[]=[];for(let i=0;i<ops.fnArray.length;i++){const a=ops.argsArray[i];if(ops.fnArray[i]===pdfjs.OPS.constructPath&&a[0]?.length===1&&a[0][0]===pdfjs.OPS.rectangle&&a[1]?.length===4){const[x,y,width,height]=a[1];rects.push({x,y,width,height})}}
   const cells=cellsFromGlyphs(glyphs,rects),r=extractLayout(cells,1,page.getViewport({scale:1}).width);
   
   expect(r.dateCount).toBeGreaterThan(0);expect(r.rows.length).toBeGreaterThan(0);expect(r.rows.every(x=>!x.included&&!x.reviewed)).toBe(true);await d.destroy();
  }
 },30000);
});
