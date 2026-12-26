import {useEffect,useRef,useState} from 'react';
import {Copy,ExternalLink,Globe2,Info,Link2} from 'lucide-react';
import {rpc} from './api';
import {urlInApp} from './runtimePaths';
import {PanelHeader,Pill} from './secondary-ui';
import V7PublicQr from './V7PublicQr';
export default function MasterLinkPanel({o,slug,report}:{o:string;slug:string;report:(s:string)=>void}){
 const [token,setToken]=useState<string|null>(null),[state,setState]=useState<'loading'|'ready'|'error'>('loading'),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const guard=useRef(0);
 useEffect(()=>{const n=++guard.current;setToken(null);setBusy(false);setState('loading');
  void rpc<string|null>('cp_get_master_link',{o}).then(value=>{if(n===guard.current){setToken(value);setState('ready')}}).catch(()=>{if(n===guard.current)setState('error')});
  return()=>{guard.current++}
 },[o,reload]);
 const url=token?urlInApp('master-schedule/'+encodeURIComponent(slug)+'/'+encodeURIComponent(token)):'';
 async function toggle(enabled:boolean){
  if(busy||state!=='ready')return;
  if(enabled&&!confirm('Enable a public organisation-wide link? Anyone with the link can view all published student-visible sessions across all branches and batches. This is independent of individual batch links.'))return;
  if(!enabled&&!confirm('Revoke the master timetable link? Future refreshes of the old link will stop working.'))return;
  const n=guard.current;setBusy(true);
  try{const t=await rpc<string|null>('cp_set_master_link',{o,enabled});if(n===guard.current){setToken(t);report(enabled?'Master timetable link enabled.':'Master timetable link revoked.')}}
  catch(e){if(n===guard.current)report(String(e))}finally{if(n===guard.current)setBusy(false)}
 }
 async function copy(){try{await navigator.clipboard.writeText(url);report('Master timetable link copied.')}catch{report('Select and copy the link manually.')}}
 return <div className="sec-panel"><PanelHeader title="Public weekly master timetable" description="One link for all branches and batches in an approved, published week." icon={Globe2} actions={<Pill tone={token?'mint':'neutral'}>{state==='ready'?(token?'Enabled':'Disabled'):'Status pending'}</Pill>}/>
 <div className="sec-callout"><Info size={17}/><p>This link is broader than individual batch links. Anyone with it can see all student-visible published sessions across the organisation, even where a batch's own link is disabled. Drafts, private notes, hidden sessions and contact details are never included. Only rooms allowed at publication are shown.</p></div>
 {state==='loading'?<p role="status">Checking master timetable link…</p>:state==='error'?<div className="sec-actions"><p role="alert">Link status could not be verified.</p><button className="secondary" onClick={()=>setReload(x=>x+1)}>Retry</button></div>:<><div className="sec-actions" style={{marginTop:12}}><button disabled={busy||!!token} onClick={()=>void toggle(true)}><Link2 size={16}/> Enable master link</button><button className="secondary" disabled={busy||!token} onClick={()=>void toggle(false)}>Revoke master link</button></div>{token&&<div className="sec-link-url"><input className="sec-url-input" readOnly aria-label="Master timetable link" value={url}/><button className="sec-icon-button" aria-label="Copy master timetable link" onClick={()=>void copy()}><Copy size={17}/></button><a href={url} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open</a></div>}{token&&<V7PublicQr key={token} link={url} label="Organisation master timetable"/>}</>}
 </div>
}
