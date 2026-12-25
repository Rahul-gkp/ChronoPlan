import {useEffect,useState} from 'react';
import {Bell,Check,RefreshCw} from 'lucide-react';
import {rows,rpc,type Row} from './api';
export default function Notifications({o,report}:{o:string;report:(s:string)=>void}){
 const [items,setItems]=useState<Row[]>([]),[busy,setBusy]=useState(true),[unread,setUnread]=useState(false);
 async function load(){setBusy(true);try{setItems((await rows('notifications',o)).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))))}catch(e){report(String(e))}finally{setBusy(false)}}
 useEffect(()=>{void load()},[o]);
 async function mark(id:string){try{await rpc('cp_notification_read',{o,n:id});await load()}catch(e){report(String(e))}}
 return <section><div className="page-head"><div><h1>Notifications</h1><p>Your organisation's scheduling and approval updates.</p></div><button className="secondary" onClick={()=>void load()}><RefreshCw size={16}/> Refresh</button></div><div className="toolbar"><button className={!unread?'active':'secondary'} onClick={()=>setUnread(false)}>All ({items.length})</button><button className={unread?'active':'secondary'} onClick={()=>setUnread(true)}>Unread ({items.filter(x=>!x.read_at).length})</button></div><div className="card">{busy?<div className="empty">Loading notifications…</div>:!items.filter(x=>!unread||!x.read_at).length?<div className="empty"><Bell size={24}/><p>You're caught up.</p><small>Schedule review and publication updates will appear here.</small></div>:items.filter(x=>!unread||!x.read_at).map(n=><div className="toolbar" key={n.id} style={{borderBottom:'1px solid #e5e7eb',padding:'12px 0',justifyContent:'space-between'}}><div><strong>{n.title}{!n.read_at?' •':''}</strong><p>{n.message}</p><small>{new Date(n.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</small></div>{!n.read_at&&<button className="secondary" onClick={()=>void mark(n.id)}><Check size={15}/> Mark read</button>}</div>)}</div></section>;
}
