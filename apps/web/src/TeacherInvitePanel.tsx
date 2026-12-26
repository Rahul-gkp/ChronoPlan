import {useEffect,useRef,useState} from 'react';
import {Copy,Info,UserPlus} from 'lucide-react';
import {rpc,type Row} from './api';
import {urlInApp} from './runtimePaths';
import {PanelHeader} from './secondary-ui';
type Invite={teacherId:string;email:string;expiresAt:string};
export default function TeacherInvitePanel({o,teachers,links,report}:{o:string;teachers:Row[];links:Row[];report:(s:string)=>void}){
 const [items,setItems]=useState<Invite[]>([]),[teacher,setTeacher]=useState(''),[email,setEmail]=useState(''),[issued,setIssued]=useState<{code:string;expiresAt:string;teacherId:string;email:string}|null>(null),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading'),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
 const request=useRef(0);
 async function load(n:number){try{const result=await rpc<Invite[]>('cp_list_teacher_invites',{o});if(n===request.current){setItems(result);setStatus('ready')}}catch{if(n===request.current)setStatus('error')}}
 useEffect(()=>{const n=++request.current;setTeacher('');setEmail('');setIssued(null);setItems([]);setBusy(false);setStatus('loading');void load(n);return()=>{request.current++}},[o,refresh]);
 const candidates=teachers.filter(t=>t.active&&!links.some(l=>l.teacher_id===t.id));
 function select(id:string){setTeacher(id);setEmail(candidates.find(t=>t.id===id)?.email??'');setIssued(null)}
 async function issue(){
  if(!teacher||!email.trim()||busy||status!=='ready')return;
  const selected=candidates.find(t=>t.id===teacher);if(!selected)return;
  if(!confirm('Issue a private one-time invitation for '+selected.name+' to '+email.trim()+'? Verify this email with the teacher first. Reissuing replaces any previous code.'))return;
  const n=request.current;setBusy(true);setIssued(null);
  try{const invite=await rpc<{code:string;expiresAt:string}>('cp_issue_teacher_invite',{o,t:teacher,email_address:email.trim()});if(n===request.current){setIssued({...invite,teacherId:teacher,email:email.trim()});await load(n);report('Teacher invitation created. Share it privately with the verified recipient.')}}catch(e){if(n===request.current)report(String(e))}finally{if(n===request.current)setBusy(false)}
 }
 async function revoke(t:string){if(busy||status!=='ready'||!confirm('Revoke this unused teacher invitation?'))return;const n=request.current;setBusy(true);try{await rpc('cp_revoke_teacher_invite',{o,t});if(n===request.current){if(issued?.teacherId===t)setIssued(null);await load(n);report('Invitation revoked.')}}catch(e){if(n===request.current)report(String(e))}finally{if(n===request.current)setBusy(false)}}
 const instructions=issued?'Create or sign in to your ChronoPlan account using '+issued.email+'. Confirm your email, then open Join with teacher invitation and paste this private one-time code (valid for 72 hours):\n'+issued.code+'\n'+urlInApp():'';
 async function copy(){try{await navigator.clipboard.writeText(instructions);report('Private invitation instructions copied.')}catch{report('Select and copy the invitation code manually.')}}
 return <div className="sec-panel"><PanelHeader title="Teacher invitations" description="Link a teacher’s account without collecting account UUIDs. No emails are sent automatically." icon={UserPlus}/>
 <div className="sec-callout"><Info size={17}/><p>Use only an email you have independently verified with the teacher. Each private code expires in 72 hours and works once, for a signed-in account with that confirmed address. It cannot replace an existing linked teacher or administrative role.</p></div>
 {status==='error'?<p role="alert">Could not load invitations. <button className="secondary" onClick={()=>setRefresh(x=>x+1)}>Retry</button></p>:status==='loading'?<p role="status">Loading invitations…</p>:<>
 <form className="sec-form" onSubmit={e=>{e.preventDefault();void issue()}}><label>Unlinked teacher<select required aria-label="Teacher for invitation" value={teacher} onChange={e=>select(e.target.value)}><option value="">Select teacher</option>{candidates.map(t=><option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}</select></label><label>Confirmed teacher email<input required type="email" value={email} onChange={e=>{setEmail(e.target.value);setIssued(null)}} autoComplete="off" maxLength={320}/></label><div className="sec-actions"><button disabled={busy||!teacher||!email}><UserPlus size={16}/> Create private invitation</button></div></form>
 {issued&&<div className="sec-callout"><div style={{width:'100%'}}><strong>Copy this invitation now. The code is shown only once.</strong><p>Expires {new Date(issued.expiresAt).toLocaleString()}</p><input aria-label="Private teacher invitation code" readOnly value={issued.code} autoComplete="off"/><button className="secondary" onClick={()=>void copy()}><Copy size={16}/> Copy instructions and code</button></div></div>}
 {items.map(i=><article className="sec-link-row" key={i.teacherId}><div><strong>{teachers.find(t=>t.id===i.teacherId)?.name??'Teacher'}</strong><p>{i.email} · {new Date(i.expiresAt)<new Date()?'Expired':'Expires '+new Date(i.expiresAt).toLocaleString()}</p></div><button className="secondary" disabled={busy} onClick={()=>void revoke(i.teacherId)}>Revoke invitation</button></article>)}</>}
 </div>
}
