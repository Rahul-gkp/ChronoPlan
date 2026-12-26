import {useEffect,useRef,useState} from 'react';
import {Copy,KeyRound,Info} from 'lucide-react';
import {db,rpc,type Row} from './api';
import {urlInApp} from './runtimePaths';
import {PanelHeader} from './secondary-ui';
type Login={teacherId:string;userId:string;loginId:string;createdAt:string};
type Credentials={loginId:string;password:string;userId:string};
export default function ManagedTeacherLoginPanel({o,teachers,links,onChanged,report}:{o:string;teachers:Row[];links:Row[];onChanged:()=>Promise<void>;report:(s:string)=>void}){
 const [logins,setLogins]=useState<Login[]>([]),[teacher,setTeacher]=useState(''),[issued,setIssued]=useState<Credentials|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading'),[attempt,setAttempt]=useState(0);
 const scope=useRef(0),locked=useRef(false);
 async function load(n:number){try{const list=await rpc<Login[]>('cp_managed_teacher_logins',{o});if(n===scope.current){setLogins(list);setStatus('ready')}}catch{if(n===scope.current)setStatus('error')}}
 useEffect(()=>{const n=++scope.current;setIssued(null);setTeacher('');setLogins([]);setStatus('loading');locked.current=false;setBusy(false);void load(n);return()=>{scope.current++}},[o,attempt]);
 const candidates=teachers.filter(t=>t.active&&!links.some(l=>l.teacher_id===t.id));
 async function create(t:string,existing?:Login){
  const target=teachers.find(x=>x.id===t&&x.active);
  if(!db||!target||locked.current||status!=='ready')return;
  if(!confirm(existing?'Replace this teacher’s login? The previous account will lose access. Resolve pending staff requests beforehand; past identity-linked requests remain in history and the teacher must enable reminders again. Verify the teacher personally and share the new credentials privately.':'Create a separate sign-in for '+target.name+'? Verify the teacher personally and share credentials only with them.'))return;
  locked.current=true;setBusy(true);setIssued(null);const n=scope.current;
  try{
   const {data,error}=await db.functions.invoke<Credentials>('teacher-access',{body:{organizationId:o,teacherId:t,expectedUserId:existing?.userId??null}});
   if(error||!data||typeof data.password!=='string'||typeof data.loginId!=='string')throw Error('Account setup was not confirmed. Refresh the list before retrying.');
   if(n!==scope.current)return;
   setIssued(data);setTeacher('');await Promise.all([load(n),onChanged()]);
   if(n===scope.current)report('Teacher login created. Copy the credentials now and share privately.');
  }catch(e){if(n===scope.current){report(String(e));await Promise.allSettled([load(n),onChanged()]);}}
  finally{if(n===scope.current){locked.current=false;setBusy(false)}}
 }
 async function revoke(login:Login){
  if(locked.current||!confirm('Revoke this teacher’s workspace access? Historical records stay intact. Review pending staff requests first.'))return;
  const n=scope.current;locked.current=true;setBusy(true);setIssued(null);
  try{await rpc('cp_remove_member',{o,u:login.userId});if(n===scope.current){await Promise.all([load(n),onChanged()]);report('Teacher workspace access revoked.')}}
  catch(e){if(n===scope.current)report(String(e))}
  finally{if(n===scope.current){locked.current=false;setBusy(false)}}
 }
 async function copy(){if(!issued)return;try{await navigator.clipboard.writeText('ChronoPlan teacher sign-in\nOpen: '+urlInApp()+'\nChoose Teacher login ID\nLogin ID: '+issued.loginId+'\nPassword: '+issued.password+'\nKeep these credentials private.');report('Credentials copied. Share privately, then clear this card.')}catch{report('Copy the login ID and password manually.')}}
 return <div className="sec-panel"><PanelHeader title="Simple teacher login" description="Create a personal teacher login in ChronoPlan without email verification or a Supabase account setup." icon={KeyRound}/>
 <div className="sec-callout"><Info size={17}/><p>Only the organisation owner can create an account. Verify the teacher in person. Use this for an unlinked teacher, or replace a managed login if credentials are lost. Existing email-based accounts remain separate. Resolve pending staff requests before replacing or revoking access.</p></div>
 {status==='loading'?<p role="status">Loading teacher logins…</p>:status==='error'?<p role="alert">Could not load managed teacher logins. <button className="secondary" onClick={()=>setAttempt(x=>x+1)}>Retry</button></p>:<>
 <form className="sec-form" onSubmit={e=>{e.preventDefault();void create(teacher)}}><label>Unlinked teacher<select aria-label="Teacher for simple login" value={teacher} required disabled={busy} onChange={e=>{setTeacher(e.target.value);setIssued(null)}}><option value="">Select teacher</option>{candidates.map(t=><option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}</select></label><div className="sec-actions"><button disabled={busy||!teacher}><KeyRound size={16}/> {busy?'Please wait…':'Create teacher login'}</button></div></form>
 {issued&&<div className="sec-callout"><div style={{width:'100%'}}><strong>One-time display. Copy the credentials now.</strong><p>Share only with the verified teacher. These credentials are not saved in the browser.</p><label>Teacher login ID<input readOnly value={issued.loginId} aria-label="Issued teacher login ID" autoComplete="off"/></label><label>Password<input readOnly value={issued.password} aria-label="Issued teacher password" autoComplete="off"/></label><div className="sec-actions"><button type="button" className="secondary" onClick={()=>void copy()}><Copy size={16}/> Copy private credentials</button><button type="button" className="secondary" onClick={()=>setIssued(null)}>Clear</button></div></div></div>}
 {logins.map(login=><article className="sec-link-row" key={login.userId}><div><strong>{teachers.find(t=>t.id===login.teacherId)?.name??'Teacher'}</strong><p>{login.loginId}</p></div><div className="sec-actions"><button className="secondary" disabled={busy||!teachers.find(t=>t.id===login.teacherId)?.active} onClick={()=>void create(login.teacherId,login)}>Replace login</button><button className="danger" disabled={busy} onClick={()=>void revoke(login)}>Revoke access</button></div></article>)}
 </>}
 </div>
}
