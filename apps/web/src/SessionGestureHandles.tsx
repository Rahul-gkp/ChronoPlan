import {useRef,useState,type PointerEvent,type KeyboardEvent} from 'react';
import {Move,MoveVertical} from 'lucide-react';
import type {Session,ScheduleVersion} from '../../../packages/shared-types';
import type {Master} from './api';
import {gestureDelta,shiftedDay,shiftedTime,resized,withinDraft,type GestureMode} from './draftEditing';
import {localTime,mins} from './studioUtils';
type Props={entry:Session;version:ScheduleVersion;m:Master;onPreview:(s:Session,mode:GestureMode)=>void;onEdit:()=>void};
function Handle({entry,version,m,onPreview,onEdit,mode}:Props&{mode:GestureMode}){
 const ref=useRef<{pointer:number;x:number;y:number;dragged:boolean;proposal:Session|null}|null>(null),suppress=useRef(false);
 const [status,setStatus]=useState(''),[dragging,setDragging]=useState(false);
 const name=mode==='move'?'Move':'Resize';
 const caption=(s:Session)=>`${localTime(s.start,m.timezone).replace('T',' ')} – ${localTime(s.end,m.timezone).slice(11,16)} (${Math.round(mins(s))} min)`;
 function begin(e:PointerEvent<HTMLButtonElement>){if(entry.locked||version.state!=='draft'||e.button!==0||!e.isPrimary)return;e.preventDefault();e.stopPropagation();ref.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,dragged:false,proposal:null};suppress.current=false;setDragging(true);setStatus(mode==='move'?'Drag up/down to shift time, left/right to shift days.':'Drag up/down to adjust duration.');e.currentTarget.setPointerCapture(e.pointerId)}
 function move(e:PointerEvent<HTMLButtonElement>){const r=ref.current;if(!r||r.pointer!==e.pointerId)return;e.preventDefault();const dx=e.clientX-r.x,dy=e.clientY-r.y;if(Math.hypot(dx,dy)>8)r.dragged=true;if(!r.dragged)return;r.proposal=gestureDelta(entry,version,m,mode,dx,dy);setStatus(r.proposal?'Proposed '+caption(r.proposal):'No valid adjustment inside this draft.')}
 function end(e:PointerEvent<HTMLButtonElement>){const r=ref.current;if(!r||r.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();ref.current=null;setDragging(false);suppress.current=true;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);setStatus('');if(r.dragged){if(r.proposal)onPreview(r.proposal,mode);else setStatus('No valid adjustment was made. Drag again or tap to edit.')}else onEdit()}
 function cancel(){ref.current=null;suppress.current=true;setDragging(false);setStatus('')}
 function key(e:KeyboardEvent<HTMLButtonElement>){
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  try{
   let proposal:Session;
   if(mode==='resize'){if(!['ArrowUp','ArrowDown'].includes(e.key))return;proposal=resized(entry,Math.round(mins(entry))+(e.key==='ArrowUp'?-5:5),m)}
   else proposal=e.key==='ArrowLeft'?shiftedDay(entry,-1,m.timezone):e.key==='ArrowRight'?shiftedDay(entry,1,m.timezone):shiftedTime(entry,e.key==='ArrowUp'?-5:5);
   if(!withinDraft(proposal,version,m.timezone)){setStatus('Proposed change is outside this draft week.');return}
   onPreview(proposal,mode);
  }catch(e){setStatus(String(e))}
 }
 return <div className={'session-gesture '+(dragging?'dragging':'')}><button type="button" className="secondary gesture-handle" aria-label={name+' '+(entry.title||'session')} title={mode==='move'?'Drag vertically for time; horizontally for day. Arrow keys also work.':'Drag vertically to resize; arrow up/down also work.'} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={()=>{if(ref.current)cancel()}} onKeyDown={key} onClick={e=>{e.stopPropagation();if(suppress.current){suppress.current=false;return}onEdit()}}>{mode==='move'?<Move size={17}/>:<MoveVertical size={17}/>}<span>{name}</span></button>{status&&<span className="gesture-status" role="status">{status}</span>}</div>
}
export default function SessionGestureHandles(props:Props){
 if(props.entry.locked||props.version.state!=='draft')return null;
 return <div className="session-gesture-tools" aria-label="Session move and resize controls"><Handle {...props} mode="move"/><Handle {...props} mode="resize"/></div>
}
