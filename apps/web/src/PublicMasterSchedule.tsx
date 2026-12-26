import {useLocale,LanguageToggle} from './v7Locale';
import {useEffect,useState} from 'react';
import {CalendarDays,Printer,RefreshCw,Share2} from 'lucide-react';
import {rpc} from './api';
import {safeBranding,brandingStyle} from './branding';
import './branding.css';
import {PortalWeekNav} from './PortalPlanner';
import type {PublishedSnapshot} from './PublishedSchedule';
import {addDay,formatTime,monday} from './studioUtils';
import {masterEntries,masterWeek,masterNames} from './masterScheduleUtils';
import './masterSchedule.css';
type Snapshot=PublishedSnapshot&{timezone:string};
function dateLabel(d:string){return new Date(d+'T12:00Z').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})}
export default function PublicMasterSchedule({slug,token,week}:{slug:string;token:string;week?:string}){
 const {t}=useLocale();
 const [selected,setSelected]=useState(week??''),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[state,setState]=useState<'loading'|'ready'|'inactive'|'error'>('loading'),[branch,setBranch]=useState(''),[batch,setBatch]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{let active=true,request=0;setSnapshot(null);setState('loading');setBranch('');setBatch('');
  async function load(){
   const id=++request;
   if(!navigator.onLine){if(active){setSnapshot(null);setState('error')}return}
   try{const data=await rpc<Snapshot|null>('cp_public_master_schedule',{slug,token,w:selected||null});if(!active||id!==request)return;
    setSnapshot(data);setState(data?'ready':'inactive');
   }catch{if(active&&id===request){setSnapshot(null);setState('error')}}
  }
  function offline(){request++;setSnapshot(null);setState('error')}
  void load();const interval=setInterval(()=>void load(),30000);window.addEventListener('online',load);window.addEventListener('offline',offline);
  return()=>{active=false;clearInterval(interval);window.removeEventListener('online',load);window.removeEventListener('offline',offline)}
 },[slug,token,selected,reload]);
 const zone=snapshot?.timezone??'Asia/Kolkata',start=snapshot?.weekStart??(selected&&/^\d{4}-\d{2}-\d{2}$/.test(selected)&&Number.isFinite(Date.parse(selected))?selected:monday(zone));
 const all=snapshot?.entries??[],branches=masterNames(all.map(e=>e.branch)),chosenBranch=branches.includes(branch)?branch:'';
 const batches=masterNames(masterEntries(all,chosenBranch,'').flatMap(e=>e.batchNames)),chosenBatch=batches.includes(batch)?batch:'';
 const filtered=masterEntries(all,chosenBranch,chosenBatch);
 const days=masterWeek(filtered,start,zone);
 const changeWeek=(day:string)=>{if(!Number.isFinite(Date.parse(day+'T12:00Z')))return;const dow=new Date(day+'T12:00Z').getUTCDay();setSelected(addDay(day,-((dow+6)%7)))};
 async function share(){const url=new URL(location.href);if(selected)url.searchParams.set('week',selected);else url.searchParams.delete('week');try{if(navigator.share)await navigator.share({title:'Published weekly master timetable',url:url.href});else{await navigator.clipboard.writeText(url.href);alert('Link copied.')}}catch{/* User may cancel sharing. */}}
 const brand=safeBranding(snapshot?.branding);
 return <main className="portal-scope cp-public-master" data-brand-accent={brand.accent?'true':undefined} style={brandingStyle(brand)}>
 <header className="card master-public-head"><div><div className="eyebrow"><CalendarDays size={18}/>{t("PUBLISHED MASTER TIMETABLE")}</div><h1 className="portal-brand-title">{brand.logo&&<img className="portal-brand-logo" alt="" src={brand.logo}/>}<span>{brand.appName??snapshot?.organization??t('Weekly master timetable')}</span></h1><p>All branches and batches · Published sessions only · {zone.replaceAll('_',' ')}</p></div><div className="sec-actions master-no-print"><LanguageToggle/><button className="secondary" onClick={()=>setReload(x=>x+1)}><RefreshCw size={16}/>{t("Refresh")}</button><button className="secondary" onClick={()=>void share()}><Share2 size={16}/>{t("Share")}</button>{snapshot&&<button onClick={()=>window.print()}><Printer size={16}/>{t("Print / PDF")}</button>}</div></header>
 <div className="master-no-print"><PortalWeekNav value={start} weekStart={start} onWeek={changeWeek} onCurrent={()=>setSelected('')} meta={snapshot?'Published '+new Date(snapshot.publishedAt).toLocaleString('en-IN',{timeZone:zone}):'Only the approved, published timetable is displayed.'}/></div>
 {state!=='ready'||!snapshot?<p className="card master-public-state" role="status">{state==='loading'?'Loading published master timetable…':state==='inactive'?'This master link is inactive or no timetable has been published for the selected week.':'Unable to verify the link and timetable. Reconnect to refresh. No saved timetable is shown.'}</p>:<>
 <section className="card master-public-filters"><div className="master-no-print"><label>{t("Branch")}<select aria-label="Filter branches" value={chosenBranch} onChange={e=>{setBranch(e.target.value);setBatch('')}}><option value="">{t("All branches")}</option>{branches.map(name=><option key={name}>{name}</option>)}</select></label><label>{t("Batch")}<select aria-label="Filter batches" value={chosenBatch} onChange={e=>setBatch(e.target.value)}><option value="">{t("All batches")}</option>{batches.map(name=><option key={name}>{name}</option>)}</select></label></div><p><strong>Week of {snapshot.weekStart}</strong> · {chosenBranch||'All branches'} · {chosenBatch||'All batches'} · {filtered.length} published sessions</p></section>
 <div className="master-public-grid" aria-label="Weekly master timetable">{days.map(({day,entries})=><section className="master-public-day" key={day}><h2>{dateLabel(day)} <small>{entries.length} sessions</small></h2>{!entries.length?<p className="master-public-empty">{t("No published sessions")}</p>:entries.map(e=><article key={e.id} className={'master-public-event'+(e.status==='cancelled'?' cancelled':'')}><div className="master-public-time">{formatTime(e.start,zone)} – {formatTime(e.end,zone)} {e.status==='cancelled'&&<b>{t("Cancelled")}</b>}</div><strong>{e.subject||e.title}</strong><small>{e.type}</small><span>{e.branch} · {e.batchNames.join(', ')||'No assigned batch'}</span><span>{e.teacherNames.join(', ')||'Teacher not assigned'}</span>{e.roomNames.length>0&&<span>Room: {e.roomNames.join(', ')}</span>}</article>)}</section>)}</div>
 <small>Published {new Date(snapshot.publishedAt).toLocaleString('en-IN',{timeZone:zone})}. This timetable shows scheduled information, not classroom attendance.</small></>}
 </main>
}
