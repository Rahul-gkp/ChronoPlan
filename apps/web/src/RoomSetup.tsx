import {useState} from 'react';
import {Building2,Plus,AlertTriangle} from 'lucide-react';
import {rpc,type Master} from './api';
import {roomSetupArgs,type RoomSetupInput,type RoomSetupPreview} from './roomDirectory';

export default function RoomSetup({o,branches,disabled,onCreated,report}:{o:string;branches:Master['branches'];disabled:boolean;onCreated:(pending:boolean)=>Promise<void>;report:(s:string)=>void}){
 const [open,setOpen]=useState(false),[input,setInput]=useState<RoomSetupInput>({branchId:'',building:'',namePrefix:'Room',codePrefix:'R',first:'1',last:'12',capacity:''}),[preview,setPreview]=useState<RoomSetupPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 function change(key:keyof RoomSetupInput,value:string){setInput(x=>({...x,[key]:value}));setPreview(null);setError('')}
 async function submit(apply:boolean){
  if(busy||disabled)return;setError('');setBusy(true);
  try {
   const result=await rpc<RoomSetupPreview>('cp_v8_room_setup',roomSetupArgs(o,input,apply,preview?.fingerprint));
   if(apply){setPreview(null);setOpen(false);await onCreated(!input.capacity.trim());report(result.created+' classrooms created; '+result.existingRetained+' existing retained.')}
   else setPreview(result);
  }catch(e){setError(e instanceof Error?e.message:String(e));if(apply)setPreview(null)}finally{setBusy(false)}
 }
 return <div className="room-setup">
  <button type="button" className="secondary" disabled={disabled||busy} aria-expanded={open} onClick={()=>{setOpen(x=>!x);setPreview(null);setError('')}}><Building2 size={16}/> Set up a room range</button>
  {open&&<div className="room-setup-panel"><h3>Configure rooms for one building</h3><p>Choose the correct branch. The default range is 1–12; change it for any building. Existing rooms are never overwritten or deleted.</p>
  <form onSubmit={e=>{e.preventDefault();void submit(false)}} className="room-setup-fields">
   <label>Room setup branch<select aria-label="Room setup branch" value={input.branchId} required disabled={disabled||busy} onChange={e=>change('branchId',e.target.value)}><option value="">Choose active branch</option>{branches.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <label>Building name<input aria-label="Room setup building" value={input.building} required maxLength={80} disabled={disabled||busy} onChange={e=>change('building',e.target.value)}/></label>
   <label>Room name prefix<input value={input.namePrefix} required maxLength={80} disabled={disabled||busy} onChange={e=>change('namePrefix',e.target.value)}/></label>
   <label>Room code prefix<input value={input.codePrefix} maxLength={50} disabled={disabled||busy} onChange={e=>change('codePrefix',e.target.value)}/><small>Codes are unique per branch. Use a distinct prefix for each building, e.g. A-.</small></label>
   <label>First room number<input type="number" min={1} max={9999} value={input.first} required disabled={disabled||busy} onChange={e=>change('first',e.target.value)}/></label>
   <label>Last room number<input type="number" min={1} max={9999} value={input.last} required disabled={disabled||busy} onChange={e=>change('last',e.target.value)}/></label>
   <label>Verified seats per room (optional)<input type="number" min={1} max={100000} placeholder="Leave blank if unknown" value={input.capacity} disabled={disabled||busy} onChange={e=>change('capacity',e.target.value)}/><small>Blank creates archived rooms. Enter different capacities individually before restoring them.</small></label>
   <div className="room-setup-actions"><button disabled={disabled||busy}>{busy?'Working…':'Preview rooms'}</button></div>
  </form>
  {error&&<p className="error" role="alert">{error}</p>}
  {preview&&<div className="room-setup-preview" aria-label="Room range review">
   <h4>{preview.wouldCreate} new rooms · {preview.existingRetained} existing retained</h4>
   <ul>{preview.rooms.map(r=><li key={r.number}><strong>{r.name} ({r.code})</strong><span>{r.existing.length?'Skip: '+r.existing.map(x=>x.name+' ('+x.code+') · '+(x.buildingName||'Building not set')+(x.active?'':' · Archived')).join('; '):r.active?r.capacity+' verified seats · Active':'Capacity unknown · Archived'}</span></li>)}</ul>
   <p><AlertTriangle size={15}/> Confirm only after checking the real room list and capacity.</p>
   <button type="button" disabled={disabled||busy||preview.wouldCreate===0} onClick={()=>void submit(true)}><Plus size={16}/> Confirm create {preview.wouldCreate} rooms</button>
  </div>}
  </div>}
 </div>
}
