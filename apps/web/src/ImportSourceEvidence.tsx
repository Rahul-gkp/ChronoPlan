import {useEffect,useRef,useState} from 'react';
import type {ReviewRow,Sheet,SourceEvidence} from './importCore';
type SheetEvidence=Extract<SourceEvidence,{kind:'sheet'}>;
type PdfEvidence=Extract<SourceEvidence,{kind:'pdf'}>;
type Highlight={left:number;top:number;width:number;height:number};

/** Original PDF table coordinates become a relative highlight on the rendered viewport. */
export function highlightRect(rect:number[],width:number,height:number):Highlight|null{
 if(rect.length!==4||width<=0||height<=0||![...rect,width,height].every(Number.isFinite))return null;
 const left=Math.max(0,Math.min(rect[0],rect[2])),right=Math.min(width,Math.max(rect[0],rect[2]));
 const top=Math.max(0,Math.min(rect[1],rect[3])),bottom=Math.min(height,Math.max(rect[1],rect[3]));
 if(right<=left||bottom<=top)return null;
 return {left:100*left/width,top:100*top/height,width:100*(right-left)/width,height:100*(bottom-top)/height};
}
export function sourceColumns(sheet:Sheet,e:SheetEvidence){
 const total=Math.max(sheet.rows[e.header]?.length??0,sheet.rows[e.row]?.length??0);
 if(e.column===undefined)return Array.from({length:total},(_,i)=>i);
 const first=Math.max(0,e.column-2),last=Math.min(total-1,(e.lastColumn??e.column)+2);
 return Array.from({length:Math.max(0,last-first+1)},(_,i)=>first+i);
}
function letter(i:number){let s='';for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s}
function WorksheetEvidence({sheet,evidence:e}:{sheet:Sheet;evidence:SheetEvidence}){
 const cols=sourceColumns(sheet,e);
 const rows=[...new Set([e.header,e.row-1,e.row,e.row+1])].filter(i=>i>=0&&i<sheet.rows.length);
 return <div className="source-sheet"><p>Original worksheet: <strong>{sheet.name}</strong>. Highlight marks the source row and, for matrix imports, the extracted cell or merged range.</p>
  <div className="table-wrap" role="region" aria-label="Original worksheet cells" tabIndex={0}><table><thead><tr><th>Row</th>{cols.map(c=><th key={c}>{letter(c)}</th>)}</tr></thead>
   <tbody>{rows.map(r=><tr key={r}><th scope="row">{r+1}{r===e.header?' · header':''}</th>{cols.map(c=><td key={c} className={r===e.row&&(e.column===undefined||c>=e.column&&c<=(e.lastColumn??e.column))?'source-highlight':''}>{sheet.rows[r]?.[c]||'—'}</td>)}</tr>)}</tbody>
  </table></div>
 </div>
}
function PdfPageEvidence({file,evidence:e}:{file:File;evidence:PdfEvidence}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [error,setError]=useState(''),[loading,setLoading]=useState(true),[highlight,setHighlight]=useState<Highlight|null>(null),[zoom,setZoom]=useState(100);
 useEffect(()=>{
  const node=canvas.current;if(!node)return;let disposed=false;let dispose=()=>{};
  setLoading(true);setError('');setHighlight(null);
  void (async()=>{
   try{
    const pdfjs=await import('pdfjs-dist'),worker=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc=worker;
    const data=new Uint8Array(await file.arrayBuffer());if(disposed)return;
    const task=pdfjs.getDocument({data,isEvalSupported:false});
    let cancelRender:()=>void=()=>{};
    dispose=()=>{cancelRender();void task.destroy().catch(()=>{})};
    const doc=await task.promise;if(disposed)return;
    if(e.page<1||e.page>doc.numPages)throw Error('Source page no longer exists');
    const page=await doc.getPage(e.page);if(disposed)return;
    const basic=page.getViewport({scale:1});
    // Cap rendered pixels for phone memory. Zoom enlarges the page display only.
    const viewport=page.getViewport({scale:Math.min(2,2000/Math.max(basic.width,basic.height))});
    const ctx=node.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
    node.width=Math.ceil(viewport.width);node.height=Math.ceil(viewport.height);
    const render=page.render({canvasContext:ctx,viewport});cancelRender=()=>render.cancel();
    await render.promise;if(disposed)return;
    setHighlight(highlightRect(viewport.convertToViewportRectangle(e.rect),viewport.width,viewport.height));
    setLoading(false);page.cleanup();
   }catch(err){if(!disposed){setError(String(err));setLoading(false)}}
  })();
  return()=>{disposed=true;dispose()};
 },[file,e.page,e.rect]);
 return <div className="source-pdf">
  <div className="toolbar"><strong>Original PDF · Page {e.page}</strong><label>Zoom <input aria-label="Source PDF zoom" type="range" min={100} max={300} step={25} value={zoom} onChange={x=>setZoom(Number(x.target.value))}/>{zoom}%</label></div>
  {loading&&<p role="status">Rendering source page…</p>}{error&&<p className="error" role="alert">Could not preview: {error}. Verify the original file yourself before selecting the item.</p>}
  <div className="source-page-scroll" tabIndex={0} aria-label="Original PDF page, highlighted source area" role="region" hidden={loading||!!error}>
   <div className="source-page-image" style={{width:zoom+'%'}}><canvas ref={canvas} aria-label={'Original PDF page '+e.page}/>{highlight&&<div className="source-page-highlight" aria-hidden="true" style={{left:highlight.left+'%',top:highlight.top+'%',width:highlight.width+'%',height:highlight.height+'%'}}/>}</div>
  </div>
  <p>Outline identifies the extracted text cell, not a verified assignment. Compare the date, heading, teacher and time with the original page before confirming.</p>
 </div>
}
export default function ImportSourceEvidence({row,file,sheet}:{row:ReviewRow;file:File|null;sheet?:Sheet}){
 const e=row.evidence;
 if(e?.kind==='pdf'&&file)return <PdfPageEvidence file={file} evidence={e}/>;
 if(e?.kind==='sheet'&&sheet)return <WorksheetEvidence sheet={sheet} evidence={e}/>;
 return <p>Original coordinates are unavailable. Review the raw source and original document manually.</p>;
}
