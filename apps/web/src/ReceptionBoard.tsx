import {useEffect,useRef,useState} from 'react';
import {AlertTriangle,CalendarClock,Clock3,GraduationCap,MapPin,Maximize,Minimize,Monitor,RefreshCw,Users} from 'lucide-react';
import {rpc} from './api';
import {formatTime} from './studioUtils';
import {boardExam,boardGroups,type BoardEntry,type BoardSnapshot} from './boardUtils';
import './board.css';

function BoardClass({entry,zone}:{entry:BoardEntry;zone:string}){
 const cancelled=entry.status==='cancelled',exam=boardExam(entry);
 return <article className={'reception-class'+(cancelled?' reception-cancelled':exam?' reception-exam':'')}>
 <div className="reception-class-time"><strong>{formatTime(entry.start,zone)}</strong><span>to {formatTime(entry.end,zone)}</span></div>
 <div className="reception-class-main"><div className="reception-class-title"><strong>{entry.subject||entry.title}</strong>{(cancelled||exam)&&<span>{cancelled?'Cancelled':'Examination'}</span>}</div>
 {entry.subject&&entry.title!==entry.subject&&<small>{entry.title}</small>}
 <dl><div><Users size={16}/><dt>Batches</dt><dd>{entry.batchNames.join(', ')||'Not specified'}</dd></div><div><GraduationCap size={16}/><dt>Teacher</dt><dd>{entry.teacherNames.join(', ')||'Not specified'}</dd></div><div><MapPin size={16}/><dt>Room</dt><dd>{entry.roomNames.join(', ')||'Not shown'}</dd></div></dl></div></article>
}
function BoardColumn({title,caption,entries,zone,empty,limit=4}:{title:string;caption:string;entries:BoardEntry[];zone:string;empty:string;limit?:number}){
 const [page,setPage]=useState(0),pages=Math.max(1,Math.ceil(entries.length/limit));const index=Math.min(page,pages-1);
 useEffect(()=>{if(pages<=1)return;const t=setInterval(()=>setPage(p=>(p+1)%pages),15000);return()=>clearInterval(t)},[pages]);
 return <section className="reception-column"><div className="reception-column-head"><div><h2>{title}</h2><p>{caption}</p></div><b>{entries.length}</b></div>
 {entries.length?entries.slice(index*limit,(index+1)*limit).map(e=><BoardClass key={e.id} entry={e} zone={zone}/>):<div className="reception-empty"><CalendarClock size={23}/><p>{empty}</p></div>}
 {pages>1&&<div className="reception-pagination"><button className="secondary" type="button" onClick={()=>setPage((index+pages-1)%pages)} aria-label={title+' previous page'}>Previous</button><span>{index+1} / {pages} · Rotates every 15 sec</span><button className="secondary" type="button" onClick={()=>setPage((index+1)%pages)} aria-label={title+' next page'}>Next</button></div>}</section>
}
export default function ReceptionBoard({slug,token}:{slug:string;token:string}){
 const [data,setData]=useState<BoardSnapshot|null>(null),[state,setState]=useState<'loading'|'ready'|'inactive'|'error'>('loading'),[checked,setChecked]=useState(''),[now,setNow]=useState(Date.now()),[full,setFull]=useState(false),[fullNotice,setFullNotice]=useState(''),[reload,setReload]=useState(0);
 const root=useRef<HTMLElement>(null);const timeOffset=useRef(0);
 useEffect(()=>{let active=true,request=0;setData(null);setState('loading');setChecked('');
  async function load(){
   const id=++request;
   if(!navigator.onLine){if(active){setData(null);setChecked('');setState('error')}return}
   try{const snapshot=await rpc<BoardSnapshot|null>('cp_public_board',{slug,token});if(!active||id!==request)return;
    if(!snapshot){setData(null);setChecked('');setState('inactive');return}
    const ts=Date.parse(snapshot.now);timeOffset.current=Number.isFinite(ts)?ts-Date.now():0;setNow(Date.now()+timeOffset.current);setData(snapshot);setChecked(new Date().toISOString());setState('ready');
   }catch{if(active&&id===request){setData(null);setChecked('');setState('error')}}
  }
  function offline(){request++;setData(null);setChecked('');setState('error')}
  void load();const t=setInterval(()=>void load(),30000);window.addEventListener('online',load);window.addEventListener('offline',offline);return()=>{active=false;clearInterval(t);window.removeEventListener('online',load);window.removeEventListener('offline',offline)}
 },[slug,token,reload]);
 useEffect(()=>{const clock=setInterval(()=>setNow(Date.now()+timeOffset.current),1000);const onFull=()=>setFull(document.fullscreenElement===root.current);document.addEventListener('fullscreenchange',onFull);return()=>{clearInterval(clock);document.removeEventListener('fullscreenchange',onFull)}},[]);
 async function toggleFullscreen(){try{setFullNotice('');if(document.fullscreenElement)await document.exitFullscreen();else if(root.current?.requestFullscreen)await root.current.requestFullscreen();else setFullNotice('Full screen is unavailable in this browser. You can use its full-screen option.')}catch{setFullNotice('Full screen is unavailable here. Open the link directly in a browser.')}} 
 const zone=data?.timezone||'Asia/Kolkata',groups=boardGroups(data?.entries??[],now,zone),date=new Intl.DateTimeFormat('en-IN',{timeZone:zone,weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(now)),clock=new Intl.DateTimeFormat('en-IN',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(new Date(now));
 return <main className="reception-board" ref={root}>
 <header className="reception-hero"><div><span className="reception-kicker"><Monitor size={19}/> RECEPTION LIVE BOARD</span><h1>{data?.organization??'Academic live board'}</h1><p>{data?.branch??'Published branch timetable'} · Scheduled information, not attendance</p></div><div className="reception-clock"><strong>{clock}</strong><span>{date}</span><small>{zone.replaceAll('_',' ')}</small></div><div className="reception-actions"><button type="button" className="secondary" onClick={()=>setReload(n=>n+1)}><RefreshCw size={17}/> Refresh</button><button type="button" className="secondary" onClick={()=>void toggleFullscreen()}>{full?<Minimize size={17}/>:<Maximize size={17}/>} {full?'Exit full screen':'Full screen'}</button></div></header>
 {fullNotice&&<p role="status" className="reception-warning">{fullNotice}</p>}
 {state!=='ready'?<div className="reception-state" role="status"><Monitor size={34}/><h2>{state==='loading'?'Loading the published timetable…':state==='inactive'?'This reception board is inactive':'Live board unavailable'}</h2><p>{state==='loading'?'Checking the latest published schedule.':state==='inactive'?'Ask your academic manager for an active display link.':'Check the network connection. No old schedule is shown; the board will retry automatically.'}</p></div>:<>
 <div className="reception-status"><span><span className="reception-pulse"/> Live connection · Auto-refreshes every 30 sec</span><span>{data?.publishedAt?'Published '+new Date(data.publishedAt).toLocaleString('en-IN',{timeZone:zone}):'No timetable published for this week'}</span>{checked&&<span>Last checked {formatTime(checked,zone)}</span>}</div>
 <div className="reception-columns"><BoardColumn title="Scheduled now" caption="Classes in progress according to the timetable" entries={groups.current} zone={zone} empty="No classes scheduled now."/><BoardColumn title="Upcoming today" caption="Next scheduled classes today" entries={groups.upcoming} zone={zone} empty="No further classes today."/></div>
 <div className="reception-columns reception-alerts"><BoardColumn title="Examination alerts" caption="Upcoming or in-progress published examinations" entries={groups.exams} zone={zone} empty="No upcoming examination alerts." limit={2}/><BoardColumn title="Cancelled sessions" caption="Cancellation marked in the published timetable" entries={groups.cancelled} zone={zone} empty="No upcoming cancellations in this schedule." limit={2}/></div>
 <footer className="reception-footer"><Clock3 size={16}/> Class timings follow the published timetable. Actual classroom attendance is not shown. <AlertTriangle size={15}/> Use this display link only on approved reception screens.</footer></>}
 </main>
}
