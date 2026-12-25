import {useEffect,useState} from 'react';
import {BookOpen,ExternalLink,RefreshCw,Search,ShieldCheck} from 'lucide-react';
import {rpc} from './api';
import {urlInApp} from './runtimePaths';
import type {TeacherBatchLink} from './boardUtils';
import './board.css';
export default function TeacherBatchDirectory({o,online}:{o:string;online:boolean}){
 const [links,setLinks]=useState<TeacherBatchLink[]>([]),[state,setState]=useState<'loading'|'ready'|'error'>('loading'),[filter,setFilter]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{
  setLinks([]);setState('loading');let active=true;let generation=0;
  async function load(){const id=++generation;if(!navigator.onLine){if(active){setLinks([]);setState('error')}return}
   try{const result=await rpc<TeacherBatchLink[]>('cp_teacher_public_links',{o});if(active&&id===generation&&navigator.onLine){setLinks(result??[]);setState('ready')}}catch{if(active&&id===generation){setLinks([]);setState('error')}}
  }
  if(online){void load()}else setState('error');
  const timer=setInterval(()=>{if(online)void load()},60000);
  return()=>{active=false;clearInterval(timer)};
 },[o,online,reload]);
 const term=filter.trim().toLowerCase(),shown=links.filter(l=>[l.batchName,l.batchCode,l.branchName].some(x=>(x??'').toLowerCase().includes(term)));
 return <section className="portal-card teacher-directory"><header className="teacher-directory-head"><div><span className="portal-eyebrow">Published student schedules</span><h2>Batch timetables</h2><p>Open the original publicly shared batch schedule, including its published exam and classroom details. No unpublished sessions are listed.</p></div><button className="secondary" disabled={!online||state==='loading'} onClick={()=>setReload(n=>n+1)}><RefreshCw size={16}/> Refresh</button></header>
 <div className="teacher-directory-filter"><Search size={17}/><input aria-label="Search published batch timetables" placeholder="Search batch or branch…" value={filter} onChange={e=>setFilter(e.target.value)}/></div>
 {state==='loading'?<p role="status">Loading published links…</p>:state==='error'?<div role="status" className="portal-alert"><ShieldCheck size={18}/> {online?'Could not verify available public links. Please refresh.':'Reconnect to verify available public links.'}</div>:!shown.length?<div className="portal-agenda-empty"><BookOpen size={20}/><p>{links.length?'No matching batches.':'No batch timetable links have been enabled by your manager.'}</p></div>:<div className="teacher-directory-list">{shown.map(l=><article key={l.batchId} className="teacher-directory-item"><span className="teacher-directory-icon"><BookOpen size={21}/></span><div><strong>{l.batchName}</strong><small>{[l.batchCode,l.branchName,l.weekStart?'Published week of '+l.weekStart:null].filter(Boolean).join(' · ')}</small></div><a href={urlInApp('schedule/'+encodeURIComponent(l.slug)+'/'+encodeURIComponent(l.token))+'?week='+encodeURIComponent(l.weekStart)} target="_blank" rel="noopener noreferrer" aria-label={'Open '+l.batchName+' published timetable'}><ExternalLink size={16}/> <span>Open timetable</span></a></article>)}</div>}
 </section>
}
