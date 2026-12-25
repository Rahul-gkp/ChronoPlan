import type {ReactNode} from 'react';
import type {LucideIcon} from 'lucide-react';
import './secondary.css';

export function humanize(s:string){return s.replaceAll('_',' ').replaceAll('-',' ').replace(/\b\w/g,c=>c.toUpperCase());}
export function SectionHero({eyebrow,title,description,icon:Icon,actions,children}:{eyebrow:string;title:string;description:string;icon:LucideIcon;actions?:ReactNode;children?:ReactNode}){
 return <header className="sec-hero">
  <div className="sec-hero-copy"><span className="sec-eyebrow"><Icon size={15} aria-hidden="true"/>{eyebrow}</span><h1>{title}</h1><p>{description}</p>{children&&<div className="sec-hero-meta">{children}</div>}</div>
  {actions&&<div className="sec-hero-actions">{actions}</div>}
 </header>;
}
export function Metric({label,value,caption,icon:Icon,tone='violet'}:{label:string;value:ReactNode;caption?:ReactNode;icon:LucideIcon;tone?:'violet'|'mint'|'peach'|'blue'|'rose'}){
 return <div className={'sec-metric sec-tone-'+tone}><div className="sec-metric-top"><span className="sec-metric-icon"><Icon size={19} aria-hidden="true"/></span><span>{label}</span></div><strong>{value}</strong>{caption&&<p>{caption}</p>}</div>;
}
export function PanelHeader({title,description,icon:Icon,actions}:{title:string;description?:string;icon?:LucideIcon;actions?:ReactNode}){
 return <header className="sec-panel-head"><div className="sec-panel-caption">{Icon&&<span className="sec-panel-icon"><Icon size={19} aria-hidden="true"/></span>}<div><h2>{title}</h2>{description&&<p>{description}</p>}</div></div>{actions&&<div className="sec-panel-actions">{actions}</div>}</header>;
}
export function EmptyState({icon:Icon,title,description,action}:{icon:LucideIcon;title:string;description:string;action?:ReactNode}){
 return <div className="sec-empty"><span className="sec-empty-icon"><Icon size={23} aria-hidden="true"/></span><h3>{title}</h3><p>{description}</p>{action}</div>;
}
export function Pill({children,tone='violet'}:{children:ReactNode;tone?:'violet'|'mint'|'peach'|'blue'|'rose'|'neutral'}){
 return <span className={'sec-pill sec-tone-'+tone}>{children}</span>;
}
export function formatInstant(value:string,timeZone='Asia/Kolkata'){
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return '—';
 return new Intl.DateTimeFormat('en-IN',{timeZone,day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(date);
}
