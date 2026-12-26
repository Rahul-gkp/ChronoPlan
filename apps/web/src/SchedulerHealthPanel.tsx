import {useRef,useState,useEffect} from 'react';
import {Activity,RefreshCw,Info} from 'lucide-react';
import {scheduler} from './api';
import {PanelHeader,Pill} from './secondary-ui';

type BackendId='primary'|'fallback';
type State='ready'|'not_ready'|'unavailable'|'not_configured';
type Health={preferred:BackendId;selected:BackendId|null;backends:{id:BackendId;state:State}[];checkedAt:string};
const names:Record<BackendId,string>={primary:'Primary',fallback:'Fallback'};
const labels:Record<State,string>={ready:'Worker ready',not_ready:'Not configured for durable work',unavailable:'Unavailable',not_configured:'Not configured'};
export function parseSchedulerHealth(raw:unknown):Health{
 if(!raw||typeof raw!=='object')throw Error('Invalid scheduler health response');
 const v=raw as Health;
 if(!Object.hasOwn(names,v.preferred)||!(v.selected===null||Object.hasOwn(names,v.selected))||!Array.isArray(v.backends)||v.backends.length!==2||
   !v.backends.every(b=>b&&Object.hasOwn(names,b.id)&&Object.hasOwn(labels,b.state))||
   new Set(v.backends.map(b=>b.id)).size!==2||!Number.isFinite(Date.parse(v.checkedAt))||
   (v.selected!==null&&!v.backends.some(b=>b.id===v.selected&&b.state==='ready')))throw Error('Invalid scheduler health response');
 return {preferred:v.preferred,selected:v.selected,backends:v.backends.map(b=>({id:b.id,state:b.state})),checkedAt:v.checkedAt};
}
export default function SchedulerHealthPanel({o}:{o:string}){
 const [health,setHealth]=useState<Health|null>(null),[status,setStatus]=useState<'idle'|'checking'|'error'|'ready'>('idle');
 const request=useRef(0);
 useEffect(()=>{request.current++;setHealth(null);setStatus('idle');return()=>{request.current++}},[o]);
 async function check(){
  const id=++request.current;setHealth(null);setStatus('checking');
  try{const result=parseSchedulerHealth(await scheduler(o,'health'));if(request.current!==id)return;setHealth(result);setStatus('ready')}
  catch{if(request.current===id)setStatus('error')}
 }
 return <div className="sec-panel print-hide"><PanelHeader title="Scheduler connection" description="Check which configured worker can accept durable scheduling jobs." icon={Activity}
   actions={<button className="secondary" disabled={status==='checking'} onClick={()=>void check()}><RefreshCw size={16}/> {status==='checking'?'Checking…':'Check connection'}</button>}/>
  <div role="status" aria-live="polite">
   {status==='idle'&&<p>No connection check yet.</p>}
   {status==='checking'&&<p>Checking the configured worker endpoints… A cloud worker may need to wake up.</p>}
   {status==='error'&&<p className="error">Connection status could not be verified. Check your gateway configuration or retry.</p>}
   {health&&<><dl className="sec-details">{health.backends.map(b=><div key={b.id}><dt>{names[b.id]} worker</dt><dd><Pill tone={b.state==='ready'?'mint':'neutral'}>{labels[b.state]}</Pill></dd></div>)}
    <div><dt>Configured preference</dt><dd>{names[health.preferred]}</dd></div>
    <div><dt>Ready at last check</dt><dd>{health.selected?names[health.selected]:'None'}</dd></div>
    <div><dt>Checked</dt><dd>{new Date(health.checkedAt).toLocaleString()}</dd></div>
   </dl></>}
  </div>
  <div className="sec-callout"><Info size={17}/><p>This manual check may wake a cloud worker. It checks process readiness, not job success or worker token validity. The platform administrator configures trusted hosts and their preference in the server, not from a browser. Manual editing and published timetables remain separate from worker availability.</p></div>
 </div>
}
