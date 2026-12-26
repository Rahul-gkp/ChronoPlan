import {useState} from 'react';
import {ClipboardList,ShieldCheck} from 'lucide-react';
import {rpc,type Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {PanelHeader,SectionHero,Pill,Metric} from './secondary-ui';
import {type StaffManager,type StaffRequest,useV7Load,StaffLoad,RequestCard} from './v7StaffUi';
type Props={o:string;m:Master;versions:ScheduleVersion[];refresh:()=>Promise<void>;report:(s:string)=>void;role?:string};
export default function V7Staff(props:Props){return <StaffPage key={props.o} {...props}/>}
function StaffPage({o,m,refresh,report,role}:Props){
 const {data,loading,error,reload}=useV7Load<StaffManager>('cp_v7_staff_manager',o),[member,setMember]=useState(''),[branch,setBranch]=useState(''),[busy,setBusy]=useState(''),[filter,setFilter]=useState('pending'),[notes,setNotes]=useState<Record<string,string>>({});
 const selected=data?.branchManagers.find(a=>a.userId===member);
 async function assign(b:string,enabled:boolean){if(busy||!selected)return;setBusy('scope');try{await rpc('cp_v7_assign_branch',{o,u:selected.userId,b,enabled});report(enabled?'Branch access granted':'Branch access revoked');reload()}catch(e){report(String(e))}finally{setBusy('')}}
 async function decide(r:StaffRequest,approve:boolean){if(busy||!notes[r.id]?.trim())return;setBusy(r.id);
  try{const out=await rpc<{availabilityApplied:boolean;overlappingPublishedSessions:number}>('cp_v7_decide_request',{o,k:r.id,approve,n:notes[r.id].trim()});
   setNotes(p=>{const next={...p};delete next[r.id];return next});reload();
   if(out.availabilityApplied){
    report('Availability approved. '+out.overlappingPublishedSessions+' overlapping published session(s) must be reviewed; none changed automatically.');
    try{await refresh()}catch(e){report('Availability saved; refresh your workspace before further scheduling. '+String(e))}
   }else report(approve?'Accepted for follow-up in Studio. Published timetable unchanged.':'Request rejected');
  }catch(e){report(String(e))}finally{setBusy('')}
 }
 const requests=data?.requests??[],pending=requests.filter(r=>r.state==='pending'),visible=filter==='pending'?pending:requests;
 return <section className="cp-secondary"><SectionHero eyebrow="Staff operations" title="Staff requests & branch access" description="Review teacher availability, published timetable change requests and assign limited branch manager workspaces." icon={ClipboardList}/>
 <StaffLoad loading={loading} error={error} reload={reload}/>
 {data&&<><div className="sec-metrics"><Metric icon={ClipboardList} label="Pending requests" value={pending.length} tone="peach"/><Metric icon={ClipboardList} label="Availability pending" value={pending.filter(r=>r.kind==='availability').length} tone="blue"/><Metric icon={ClipboardList} label="Timetable changes pending" value={pending.filter(r=>r.kind==='session_change').length} tone="violet"/></div>
 {role==='owner'&&<section className="sec-panel"><PanelHeader title="Branch manager access" description="First create an existing branch manager role in Members & roles. Then assign or revoke exact active branches; no broad editor permissions are granted." icon={ShieldCheck}/>
 {!data.branchManagers.length?<p>No branch manager accounts yet.</p>:<><form className="sec-form" onSubmit={e=>{e.preventDefault();void assign(branch,true)}}>
 <label className="sec-span">Existing branch manager account<select required value={member} onChange={e=>{setMember(e.target.value);setBranch('')}}><option value="">Select account UUID</option>{data.branchManagers.map(b=><option key={b.userId} value={b.userId}>{b.userId}</option>)}</select></label>
 {selected&&<><label>Assign active branch<select required value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Select branch</option>{m.branches.filter(b=>b.active&&!selected.branchIds.includes(b.id)).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button disabled={!!busy||!branch}>Grant branch access</button></>}
 </form>{selected&&<div className="toolbar">{selected.branchIds.length?selected.branchIds.map(id=><div className="toolbar" key={id}><Pill tone="blue">{m.branches.find(b=>b.id===id)?.name??'Inactive branch'}</Pill><button type="button" className="secondary" disabled={!!busy} onClick={()=>void assign(id,false)}>Revoke access</button></div>):<p>No branches assigned.</p>}</div>}</>}</section>}
 <section className="sec-panel"><PanelHeader title="Review requests" description="Most recent 250 records, pending first. Approved availability updates the existing scheduling rules; change requests only authorize follow-up work." actions={<select aria-label="Request filter" value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">Pending only</option><option value="all">All requests</option></select>}/>
 {visible.length?visible.map(r=><RequestCard key={r.id} r={r} zone={m.timezone}>{r.state==='pending'&&<div className="sec-form"><label className="sec-span">Review decision note<textarea required maxLength={500} value={notes[r.id]??''} onChange={e=>setNotes(p=>({...p,[r.id]:e.target.value}))}/></label><div className="sec-actions"><button disabled={!!busy||!notes[r.id]?.trim()} onClick={()=>void decide(r,true)}>{r.kind==='availability'?'Approve and save availability':'Accept for follow-up'}</button><button className="secondary" disabled={!!busy||!notes[r.id]?.trim()} onClick={()=>void decide(r,false)}>Reject request</button></div></div>}</RequestCard>):<p>No {filter==='pending'?'pending ':'recorded '}requests.</p>}
 </section></>}
 </section>
}
