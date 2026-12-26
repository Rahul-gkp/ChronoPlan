import {useMemo,useState} from 'react';
import {QrCode,Download} from 'lucide-react';
import {APP_BASE_PATH} from './runtimePaths';
import {publicQrPayload,qrMatrix,qrPath,qrSvg} from './v7Qr';
import './v7Exports.css';

/** Only mount this for a server-returned enabled link. Never publish or enable a link here. */
export default function V7PublicQr({link,label}:{link:string;label:string}){
 const [open,setOpen]=useState(false);
 const result=useMemo(()=>{
  if(!open)return null;
  try{const matrix=qrMatrix(publicQrPayload(link,location.origin,APP_BASE_PATH));return {matrix,...qrPath(matrix)}}catch(e){return {error:e instanceof Error?e.message:'Unable to encode this link.'}}
 },[open,link]);
 function download(){
  if(!result||!('matrix' in result)||!result.matrix)return;
  const url=URL.createObjectURL(new Blob([qrSvg(result.matrix)],{type:'image/svg+xml'}));const a=document.createElement('a');
  a.href=url;a.download=(label.replace(/[^a-z0-9 -]/gi,'-').slice(0,70)||'Timetable')+'-QR.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <div className="v7-qr-panel">
  <button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(x=>!x)}><QrCode size={16}/>{open?'Hide QR code':'Show QR code'}</button>
  {open&&result&&('error' in result?<p role="alert" className="error">{result.error}</p>:<div className="v7-qr-card">
   <svg role="img" aria-label={label+' public timetable QR code'} viewBox={`0 0 ${result.size} ${result.size}`} shapeRendering="crispEdges"><rect width={result.size} height={result.size} fill="#fff"/><path d={result.d} fill="#000"/></svg>
   <div><strong>{label} · scan to view</strong><p>The code contains only the enabled timetable link. Download, print or share it with intended students. Revoking the link also disables the QR. No student login is required.</p><button className="secondary" onClick={download}><Download size={16}/> Download QR (SVG)</button></div>
  </div>)}
 </div>
}
