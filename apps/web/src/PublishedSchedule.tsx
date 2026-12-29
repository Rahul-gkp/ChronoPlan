import {useLocale,LanguageToggle} from './v7Locale';
import {useEffect,useState,useRef} from 'react';
import {Printer,Share2,WifiOff} from 'lucide-react';
import {rpc} from './api';
import {safeBranding,brandingStyle,type Branding} from './branding';
import './branding.css';
import {APP_BASE_PATH} from './runtimePaths';
import {monday} from './studioUtils';
import {PortalAgenda,PortalHero,PortalWeekNav,usePlannerClock} from './PortalPlanner';
import type {PortalLesson} from './portalPlannerUtils';
import {compareRevision,type RevisionDelta} from './v9Revision';

export type PublishedEntry={id:string;title:string;start:string;end:string;teacherNames:string[];subject:string|null;roomNames:string[];batchNames:string[];branch:string;status:string;type:string};
export type PublishedSnapshot={id?:string;organization:string;batch?:string;branch?:string;teacher?:string;version:string;weekStart:string;publishedAt:string;entries:PublishedEntry[];branding?:Branding};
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
 const {t}=useLocale();
 const [selectedWeek,setSelectedWeek]=useState(week??''),[snapshot,setSnapshot]=useState<PublishedSnapshot|null>(null),[offlineAt,setOfflineAt]=useState(''),[checkedAt,setCheckedAt]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [changes,setChanges]=useState<RevisionDelta|null>(null);
 const previous=useRef<PublishedSnapshot|null>(null);
 const now=usePlannerClock();
 const guard=useRef(0);const cacheKey=`${APP_BASE_PATH==='/'?'':APP_BASE_PATH+':'}${slug??''}:${token??''}:${selectedWeek||'latest'}`;
 useEffect(()=>{
  const id=++guard.current;let cancelled=false;let request=0;setSnapshot(null);setError('');setOfflineAt('');setCheckedAt('');setLoading(true);previous.current=null;setChanges(null);
  const fetchData=async()=>{
   const seq=++request;
   const valid=()=>!cancelled&&guard.current===id&&seq===request;
   if(scope==='public'&&!navigator.onLine){try{const saved=await cache('readonly',cacheKey);if(!valid())return;if(saved){setSnapshot(saved.snapshot);setError('');setOfflineAt(saved.at);setCheckedAt('')}else {setSnapshot(null);setOfflineAt('');setCheckedAt('');setError('Offline. No published timetable has been downloaded on this device.')}}catch{if(valid()){setSnapshot(null);setError('Offline timetable unavailable.')}}finally{if(valid())setLoading(false)}return;}
   if(scope==='teacher'&&!navigator.onLine){if(valid()){setSnapshot(null);setCheckedAt('');setError('A connection is required to verify your teacher account and fetch your timetable.');setLoading(false)}return;}
   try{
    const data=scope==='public'?await rpc<PublishedSnapshot|null>('cp_public_schedule',{slug,token,w:selectedWeek||null}):await rpc<PublishedSnapshot|null>('cp_teacher_schedule',{o,w:selectedWeek||null});
    if(!valid())return;
    if(!data){previous.current=null;setChanges(null);setSnapshot(null);setError(scope==='public'?'This link is inactive or no timetable has been published for the selected week.':'No published timetable or teacher account mapping was found.');if(scope==='public')void cache('readwrite',cacheKey,null).catch(()=>{});}
    else{const old=previous.current;if(old&&old.weekStart===data.weekStart&&old.version!==data.version){const normalize=(x:PublishedEntry)=>({...x,teachers:x.teacherNames,batches:x.batchNames,rooms:x.roomNames});const delta=compareRevision(old.entries.map(normalize),data.entries.map(normalize));setChanges(delta.addedOrChanged.length||delta.removedOrChanged?delta:null)}else if(old&&old.weekStart!==data.weekStart)setChanges(null);previous.current=data;setSnapshot(data);setError('');const at=new Date().toISOString();setCheckedAt(at);if(scope==='public')void cache('readwrite',cacheKey,{snapshot:data,at}).catch(()=>{});}
    setOfflineAt('');
   }catch(e){if(valid()){setSnapshot(null);setError('Unable to load the published timetable. '+String(e));setOfflineAt('');setCheckedAt('')}}finally{if(valid())setLoading(false)}
  };
  void fetchData();const timer=setInterval(()=>void fetchData(),30000);window.addEventListener('online',fetchData);window.addEventListener('offline',fetchData);return()=>{cancelled=true;clearInterval(timer);window.removeEventListener('online',fetchData);window.removeEventListener('offline',fetchData)};
 },[scope,slug,token,o,selectedWeek,cacheKey]);
 const share=async()=>{if(navigator.share){try{await navigator.share({title:'Published timetable',url:location.href})}catch{}}else if(navigator.clipboard){try{await navigator.clipboard.writeText(location.href);alert('Link copied')}catch{alert('Copy the timetable address from your browser.')}}};
 const start=snapshot?.weekStart??(selectedWeek||monday());
 const lessons:PortalLesson[]=(snapshot?.entries??[]).map(e=>({id:e.id,title:e.title,subject:e.subject,start:e.start,end:e.end,status:e.status,type:e.type,updated:!offlineAt&&!!changes?.addedOrChanged.includes(e.id),detail:[e.branch,scope==='teacher'?e.batchNames.join(', '):'',e.teacherNames.join(', '),e.roomNames.length?'Room: '+e.roomNames.join(', '):'']}));
 const brand=safeBranding(snapshot?.branding);
 return <main className={'portal-scope '+(scope==='public'?'public-schedule':'teacher-schedule')} data-brand-accent={brand.accent?'true':undefined} style={brandingStyle(brand)}>
  <PortalHero branding={brand} title={brand.appName??snapshot?.organization??t(scope==='public'?'Student timetable':'My timetable')} subtitle={[snapshot?.batch||snapshot?.teacher||'Weekly academic schedule',snapshot?.branch].filter(Boolean).join(' · ')} entries={lessons} now={now} stale={!!offlineAt} available={!!snapshot}><LanguageToggle/>{scope==='public'&&<button className="secondary" onClick={()=>void share()}><Share2 size={16}/>{t("Share")}</button>}{snapshot&&<button onClick={()=>window.print()}><Printer size={16}/>{t("Print / PDF")}</button>}</PortalHero>
  <PortalWeekNav value={selectedWeek||start} weekStart={start} onWeek={setSelectedWeek} onCurrent={()=>setSelectedWeek('')} currentLabel="Current week" meta={snapshot?<><strong>Week of {snapshot.weekStart} · Published {new Date(snapshot.publishedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</strong>{checkedAt&&!offlineAt&&<span>Last checked {new Date(checkedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} (IST)</span>}</>:'Only the approved, published timetable is displayed.'}/>
  {offlineAt&&<div className="portal-alert portal-alert-stale" role="status"><WifiOff size={18}/><span>Offline copy saved {new Date(offlineAt).toLocaleString('en-IN')}. It may no longer reflect the latest timetable or link status; reconnect to refresh.</span></div>}
  {snapshot&&!offlineAt&&changes&&<div className="portal-alert" role="status"><span>Timetable updated since your last check: {changes.addedOrChanged.length} added or changed sessions, {changes.removedOrChanged} previous sessions removed or changed.</span><button className="secondary" onClick={()=>setChanges(null)}>Dismiss</button></div>}
  {loading&&!snapshot?<div className="portal-card empty">{t("Loading timetable…")}</div>:error?<div className="portal-card empty" role="status">{error}</div>:snapshot&&<PortalAgenda weekStart={snapshot.weekStart} entries={lessons} now={now}/>}
 </main>
}
