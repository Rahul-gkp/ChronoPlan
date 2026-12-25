import {useEffect,useRef,useState} from 'react';
import {Bell,BellRing,Check,Inbox,RefreshCw} from 'lucide-react';
import {rows,rpc,type Row} from './api';
import {EmptyState,formatInstant,Metric,PanelHeader,Pill,SectionHero} from './secondary-ui';
import PushDevicePanel from './PushDevicePanel';

export default function Notifications({o,report}:{o:string;report:(s:string)=>void}){
 const [items,setItems]=useState<Row[]>([]),[busy,setBusy]=useState(true),[unread,setUnread]=useState(false),[marking,setMarking]=useState(''),[error,setError]=useState(false);
 const current=useRef({org:o,request:0});
 async function load(){
  const request=++current.current.request,org=o;
  setBusy(true);setError(false);
  try{const result=await rows('notifications',org);if(current.current.org===org&&current.current.request===request)setItems([...result].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))))}
  catch(e){if(current.current.org===org&&current.current.request===request){setError(true);report(String(e))}}
  finally{if(current.current.org===org&&current.current.request===request)setBusy(false)}
 }
 useEffect(()=>{current.current.org=o;setItems([]);setUnread(false);setMarking('');void load();return()=>{current.current.request++}},[o]);
 async function mark(id:string){if(marking)return;setMarking(id);try{await rpc('cp_notification_read',{o,n:id});if(current.current.org===o)await load()}catch(e){if(current.current.org===o)report(String(e))}finally{if(current.current.org===o)setMarking('')}}
 const unreadCount=items.filter(x=>!x.read_at).length;
 const visible=items.filter(x=>!unread||!x.read_at);
 return <section className="cp-secondary">
  <SectionHero eyebrow="Workspace inbox" title="Notifications" description="Keep track of your organisation’s scheduling and approval updates." icon={Bell} actions={<button className="secondary" disabled={busy||!!marking} onClick={()=>void load()}><RefreshCw size={16}/> {busy?'Refreshing…':'Refresh'}</button>}/>
  <div className="sec-metrics"><Metric icon={BellRing} tone="violet" label="Unread" value={(busy||error)&&!items.length?'—':unreadCount} caption="New updates to review"/><Metric icon={Inbox} tone="blue" label="All notifications" value={(busy||error)&&!items.length?'—':items.length} caption="Your organisation inbox"/><Metric icon={Check} tone="mint" label="Read" value={(busy||error)&&!items.length?'—':items.length-unreadCount} caption="Already acknowledged"/></div>
  <PushDevicePanel key={o} o={o} report={report}/>
  <div className="sec-panel"><PanelHeader title="Your inbox" description="Review updates in date order and mark them as read." icon={Inbox}/>
   <div className="sec-filter-line"><div className="sec-tabs" aria-label="Notification filters"><button className="sec-tab" aria-pressed={!unread} onClick={()=>setUnread(false)}>All ({items.length})</button><button className="sec-tab" aria-pressed={unread} onClick={()=>setUnread(true)}>Unread ({unreadCount})</button></div><Pill tone="neutral">{visible.length} shown</Pill></div>
   {busy&&!items.length?<div role="status"><EmptyState icon={Bell} title="Loading notifications…" description="Retrieving your latest updates."/></div>:error&&!items.length?<EmptyState icon={Bell} title="Unable to load updates" description="Refresh to try again." action={<button className="secondary" onClick={()=>void load()}><RefreshCw size={15}/> Try again</button>}/>:!visible.length?<EmptyState icon={Bell} title={unread?"You're caught up":"No notifications yet"} description="Schedule review and publication updates will appear here."/>:<div className="sec-notifications" aria-busy={busy}>{visible.map(n=><article key={n.id} className={'sec-notification'+(!n.read_at?' unread':'')}><span className="sec-notification-bell" aria-hidden="true">{n.read_at?<Check size={19}/>:<BellRing size={19}/>}</span><div className="sec-notification-content"><strong>{n.title}</strong><p>{n.message}</p><div className="sec-notification-meta"><small>{formatInstant(n.created_at)}</small><Pill tone={n.read_at?'neutral':'violet'}>{n.read_at?'Read':'Unread'}</Pill></div></div>{!n.read_at&&<div className="sec-actions"><button className="secondary" disabled={busy||!!marking} onClick={()=>void mark(n.id)}><Check size={15}/> {marking===n.id?'Marking…':'Mark read'}</button></div>}</article>)}</div>}
  </div>
 </section>;
}
