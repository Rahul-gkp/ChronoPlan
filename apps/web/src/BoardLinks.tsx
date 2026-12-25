import {useEffect,useRef,useState} from 'react';
import {Copy,ExternalLink,Info,Link2,Monitor,ShieldCheck,RefreshCw} from 'lucide-react';
import {rpc,type Master} from './api';
import {urlInApp} from './runtimePaths';
import {EmptyState,PanelHeader,Pill,SectionHero} from './secondary-ui';
import './board.css';
type BoardLink={branchId:string;token:string|null;enabled:boolean};
export default function BoardLinks({o,m,slug,report,role}:{o:string;m:Master;slug:string;report:(s:string)=>void;refresh?:()=>Promise<void>|void;role:string}){
 const [links,setLinks]=useState<Record<string,string>>({}),[state,setState]=useState<'loading'|'error'|'ready'>('loading'),[branch,setBranch]=useState(''),[busy,setBusy]=useState(''),[reload,setReload]=useState(0);
 const canManage=['owner','academic_manager'].includes(role),current=useRef(o);
 const branches=m.branches.filter(x=>x.active),selected=branches.find(x=>x.id===branch)??branches[0],selectedId=selected?.id,token=selectedId?links[selectedId]:undefined;
 useEffect(()=>{current.current=o;setLinks({});setBranch('');setBusy('');if(!canManage){setState('error');return}let active=true;setState('loading');
  void rpc<BoardLink[]>('cp_list_board_links',{o}).then(x=>{if(active){setLinks(Object.fromEntries((x??[]).filter(l=>l.enabled&&l.token).map(l=>[l.branchId,l.token!])));setState('ready')}}).catch(()=>{if(active)setState('error')});
  return()=>{active=false};
 },[o,canManage,reload]);
 const url=token?urlInApp('board/'+encodeURIComponent(slug)+'/'+encodeURIComponent(token)):'';
 async function toggle(enabled:boolean){
  if(!canManage||!selectedId||state!=='ready'||busy)return;
  if(!enabled&&!confirm('Disable this reception board link? Existing screens will stop displaying the schedule.'))return;
  setBusy(selectedId);
  try{const newToken=await rpc<string|null>('cp_set_board_link',{o,b:selectedId,enabled});if(current.current!==o)return;
   setLinks(old=>{const next={...old};if(newToken&&enabled)next[selectedId]=newToken;else delete next[selectedId];return next});
   report(enabled?'Reception board link enabled.':'Reception board link disabled.');
  }catch{if(current.current===o)report('Unable to change the reception board link. Please retry.')}finally{if(current.current===o)setBusy('')}
 }
 async function copy(){try{await navigator.clipboard.writeText(url);report('Reception board link copied.')}catch{report('Copy unavailable. Select and copy the link manually.')}}
 return <section className="cp-secondary board-links"><SectionHero eyebrow="Published academic operations" title="Reception board" description="Display an unlisted branch timetable on reception desks, staff rooms and smart displays. This is a read-only public link." icon={Monitor}/>
 <div className="sec-panel"><PanelHeader title="Branch display link" description="Select an active branch, enable its display URL, then open it on the display device." icon={Link2}/>
 <div className="sec-callout"><Info size={19}/><p>Anyone with an enabled link can view student-visible published class, teacher, batch and room information for this branch. Never share an unlisted board link publicly. Revoking the link stops future refreshes. Draft data and private contact details are never included.</p></div>
 {!canManage?<EmptyState icon={ShieldCheck} title="Manager access required" description="Only organisation owners and academic managers can manage reception display links."/>:state==='loading'?<EmptyState icon={Monitor} title="Checking display links…" description="Loading saved links for this organisation."/>:state==='error'?<EmptyState icon={ShieldCheck} title="Cannot verify board links" description="Check your connection and retry." action={<button className="secondary" onClick={()=>setReload(n=>n+1)}><RefreshCw size={16}/> Retry</button>}/>:!selected?<EmptyState icon={Monitor} title="No active branches" description="Add an active branch in Master data before enabling a kiosk."/>:<div className="board-link-form">
 <label>Active branch<select aria-label="Reception board branch" value={selectedId} disabled={!!busy} onChange={e=>setBranch(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.name} · {b.code}</option>)}</select></label><Pill tone={token?'mint':'neutral'}>{token?'Enabled':'Disabled'}</Pill>
 <div className="sec-actions"><button disabled={!!busy} onClick={()=>void toggle(true)}><Link2 size={16}/> {busy?'Working…':token?'Get display link':'Enable display link'}</button><button className="secondary" disabled={!token||!!busy} onClick={()=>void toggle(false)}>Disable link</button></div>
 {token&&<div className="board-link-url"><label>Reception board link<input aria-label="Reception board link" readOnly value={url}/></label><div className="sec-actions"><button className="secondary" onClick={()=>void copy()}><Copy size={16}/> Copy link</button><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/> Open display</a></div></div>}
 </div>}
 </div></section>
}
