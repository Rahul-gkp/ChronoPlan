import {useEffect,useState,useRef} from 'react';
import {CalendarDays,Printer,Share2,WifiOff} from 'lucide-react';
import {rpc} from './api';
import {APP_BASE_PATH} from './runtimePaths';
import {addDay,isoDay,formatTime,monday} from './studioUtils';
import './studio.css';
export type PublishedEntry={id:string;title:string;start:string;end:string;teacherNames:string[];subject:string|null;roomNames:string[];batchNames:string[];branch:string;status:string;type:string};
export type PublishedSnapshot={id?:string;organization:string;batch?:string;branch?:string;teacher?:string;version:string;weekStart:string;publishedAt:string;entries:PublishedEntry[]};
type Stored={snapshot:PublishedSnapshot;at:string};
const dbName='chronoplan-public-schedules';const store='snapshots';
async function cache(mode:'readonly'|'readwrite',key:string,value?:Stored|null){
 if(!globalThis.indexedDB)return null;
 return new Promise<Stored|null>((resolve,reject)=>{
  const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore(store);
  req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result;const tx=db.transaction(store,mode);const object=tx.objectStore(store);const operation=mode==='readonly'?object.get(key):value===null?object.delete(key):object.put(value,key);
   operation.onerror=()=>reject(operation.error);tx.oncomplete=()=>{db.close();resolve(mode==='readonly'?operation.result??null:null)};tx.onabort=()=>{db.close();reject(tx.error)};};
 });
}
export function PublishedSchedule({scope,slug,token,o,week}:{scope:'public'|'teacher';slug?:string;token?:string;o?:string;week?:string}){
 const [selectedWeek,setSelectedWeek]=useState(week??''),[snapshot,setSnapshot]=useState<PublishedSnapshot|null>(null),[offlineAt,setOfflineAt]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[todayOnly,setTodayOnly]=useState(false);
 const guard=useRef(0);const cacheKey=`${APP_BASE_PATH==='/'?'':APP_BASE_PATH+':'}${slug??''}:${token??''}:${selectedWeek||'latest'}`;
 useEffect(()=>{
  const id=++guard.current;let cancelled=false;setSnapshot(null);setError('');setOfflineAt('');setLoading(true);
  const fetchData=async()=>{
   if(scope==='public'&&!navigator.onLine){try{const saved=await cache('readonly',cacheKey);if(cancelled||guard.current!==id)return;if(saved){setSnapshot(saved.snapshot);setError('');setOfflineAt(saved.at);}else setError('Offline. No published timetable has been downloaded on this device.');}catch{if(!cancelled)setError('Offline timetable unavailable.');}finally{if(!cancelled)setLoading(false)}return;}
   if(scope==='teacher'&&!navigator.onLine){if(!cancelled){setSnapshot(null);setError('A connection is required to verify your teacher account and fetch your timetable.');setLoading(false)}return;}
   try{
    const data=scope==='public'?await rpc<PublishedSnapshot|null>('cp_public_schedule',{slug,token,w:selectedWeek||null}):await rpc<PublishedSnapshot|null>('cp_teacher_schedule',{o,w:selectedWeek||null});
    if(cancelled||guard.current!==id)return;
    if(!data){setSnapshot(null);setError(scope==='public'?'This link is inactive or no timetable has been published for the selected week.':'No published timetable or teacher account mapping was found.');if(scope==='public')void cache('readwrite',cacheKey,null).catch(()=>{});}
    else{setSnapshot(data);setError('');if(scope==='public')void cache('readwrite',cacheKey,{snapshot:data,at:new Date().toISOString()}).catch(()=>{});}
    setOfflineAt('');
   }catch(e){if(!cancelled&&guard.current===id){setSnapshot(null);setError('Unable to load the published timetable. '+String(e));setOfflineAt('');}}finally{if(!cancelled&&guard.current===id)setLoading(false);}
  };
  void fetchData();const timer=setInterval(()=>void fetchData(),30000);window.addEventListener('online',fetchData);window.addEventListener('offline',fetchData);return()=>{cancelled=true;clearInterval(timer);window.removeEventListener('online',fetchData);window.removeEventListener('offline',fetchData)};
 },[scope,slug,token,o,selectedWeek,cacheKey]);
 const share=async()=>{if(navigator.share){try{await navigator.share({title:'Published timetable',url:location.href})}catch{}}else if(navigator.clipboard){try{await navigator.clipboard.writeText(location.href);alert('Link copied')}catch{alert('Copy the timetable address from your browser.')}}};
 const start=snapshot?.weekStart??(selectedWeek||monday());
 const today=isoDay(new Date().toISOString());const days=Array.from({length:7},(_,i)=>addDay(start,i));
 return <main className={scope==='public'?'public-schedule':'teacher-schedule'} style={scope==='public'?{maxWidth:1100,margin:'0 auto',padding:'24px 16px'}:undefined}><section>
 <div className="page-head"><div><small>ChronoPlan · Published timetable</small><h1>{snapshot?.organization??(scope==='public'?'Student timetable':'My timetable')}</h1><p>{snapshot?.batch||snapshot?.teacher||'Weekly academic schedule'} {snapshot?.branch&&'· '+snapshot.branch}</p></div><div className="toolbar">{scope==='public'&&<button className="secondary" onClick={()=>void share()}><Share2 size={16}/> Share</button>}{snapshot&&<button onClick={()=>window.print()}><Printer size={16}/> Print / PDF</button>}</div></div>
 <div className="card toolbar"><CalendarDays size={18}/><label>Week start<input type="date" value={selectedWeek} onChange={e=>setSelectedWeek(e.target.value)}/></label><button className="secondary" onClick={()=>setSelectedWeek('')}>Current week</button>{snapshot&&<button className="secondary" onClick={()=>setTodayOnly(x=>!x)}>{todayOnly?'Show week':'Today only'}</button>}{snapshot&&<span>Week of {snapshot.weekStart} · Published {new Date(snapshot.publishedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</span>}</div>
 {offlineAt&&<div className="card" role="status"><WifiOff size={18}/> Offline copy saved {new Date(offlineAt).toLocaleString('en-IN')}. It may no longer reflect the latest timetable or link status; reconnect to refresh.</div>}
 {loading&&!snapshot?<div className="card empty">Loading timetable…</div>:error?<div className="card empty" role="status">{error}</div>:snapshot&&<div className="week-grid">{todayOnly&&!days.includes(today)&&<p className="empty">Today is outside this published week.</p>}{days.filter(day=>!todayOnly||day===today).map(day=><div className="day" key={day}><div className="day-head"><strong>{new Date(day+'T12:00Z').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})}</strong></div>{snapshot.entries.filter(e=>isoDay(e.start)===day).sort((a,b)=>a.start.localeCompare(b.start)).map(e=><div className={'session'+(e.status==='cancelled'?' cancelled':'')} key={e.id}><small>{formatTime(e.start)} – {formatTime(e.end)}</small><strong>{e.subject??e.title}</strong><span>{e.type} · {e.branch}</span>{scope==='teacher'&&<span>{e.batchNames.join(', ')}</span>}<span>{e.teacherNames.join(', ')}</span>{!!e.roomNames.length&&<span>Room: {e.roomNames.join(', ')}</span>}{e.status==='cancelled'&&<strong>Cancelled</strong>}</div>)}{!snapshot.entries.some(e=>isoDay(e.start)===day)&&<p className="muted">No classes</p>}</div>)}</div>}
 </section></main>
}
