import {useState} from 'react';
import {rpc} from './api';
export default function JoinTeacherInvite({onJoined,report}:{onJoined:(o:string)=>Promise<void>;report:(s:string)=>void}){
 const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function join(){if(busy)return;setBusy(true);setError('');try{
  const value=code.trim().toLowerCase();if(!/^[a-f0-9]{64}$/.test(value))throw Error('Enter the 64-character private invitation code exactly as issued.');
  const orgId=await rpc<string>('cp_accept_teacher_invite',{code:value});
  setCode('');report('Your teacher account has been linked.');await onJoined(orgId);
 }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}}
 return <div className="card join-workspace"><h2>Join with teacher invitation</h2><p>Use a private code from your organisation owner. Sign in with the same confirmed email they invited. You do not need to create a new organisation.</p><form className="auth-form" onSubmit={e=>{e.preventDefault();void join()}}><label>Private invitation code<input required type="password" autoComplete="off" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} maxLength={80}/></label>{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy||!code}>{busy?'Joining…':'Join organisation'}</button></form></div>
}
