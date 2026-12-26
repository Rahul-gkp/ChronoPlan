import {useEffect,useState,useId} from 'react';
import {CalendarDays,Clock3} from 'lucide-react';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {safeBranding,type Branding} from './branding';
import './branding.css';
export type CampusPhase='sunrise'|'day'|'dusk'|'night';
export function campusClock(now:number,zone:string){
 const d=new Date(now),parts=new Intl.DateTimeFormat('en-IN',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d);
 const part=(kind:string)=>parts.find(p=>p.type===kind)?.value??'00';
 const hour=Number(part('hour')),minute=Number(part('minute')),second=Number(part('second'));
 const phase:CampusPhase=hour>=5&&hour<9?'sunrise':hour>=9&&hour<17?'day':hour>=17&&hour<20?'dusk':'night';
 const greeting=hour>=5&&hour<12?'Good morning':hour>=12&&hour<17?'Good afternoon':hour>=17&&hour<24?'Good evening':'Good evening';
 const day=new Intl.DateTimeFormat('en-IN',{timeZone:zone,weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(d);
 const zoneLabel=zone==='Asia/Kolkata'?'IST':new Intl.DateTimeFormat('en-IN',{timeZone:zone,timeZoneName:'short'}).formatToParts(d).find(p=>p.type==='timeZoneName')?.value??zone;
 return {hour,minute,second,phase,greeting,day,zoneLabel,time:Math.max(1,hour%12||12).toString().padStart(2,'0')+':'+part('minute')+':'+part('second'),period:hour<12?'AM':'PM'};
}
/** Decorative original campus illustration. Time drives colour and celestial
 * motif, not an astronomical sunrise/sunset prediction. */
function CampusArt({phase,hour,minute}:{phase:CampusPhase;hour:number;minute:number}){
 const id=useId().replaceAll(':',''),night=phase==='night',lit=night||phase==='dusk',sun=(hour+minute/60-5)/15;
 const cx=night?1040:530+Math.max(0,Math.min(1,sun))*550,cy=night?77:204-155*Math.sin(Math.PI*Math.max(0,Math.min(1,sun)));
 return <svg className="campus-art" viewBox="0 0 1200 350" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
 <defs><linearGradient id={id+'sky'} x1="0" y1="0" x2="0" y2="1"><stop stopColor="var(--campus-sky-top)"/><stop offset="1" stopColor="var(--campus-sky-bottom)"/></linearGradient><linearGradient id={id+'path'} x1="0" y1="0" x2="0" y2="1"><stop stopColor="var(--campus-path)"/><stop offset="1" stopColor="var(--campus-path-dark)"/></linearGradient></defs>
 <rect width="1200" height="350" fill={'url(#'+id+'sky)'}/>
 {night?<g fill="#DBE9FF" opacity=".8">{[[550,30],[665,62],[775,23],[890,88],[1140,40],[1190,94],[990,28],[830,115]].map(([x,y])=><circle key={x} cx={x} cy={y} r={2}/>)}</g>:<g fill="white" opacity=".28"><path d="M425 76h230l-35-8h-160zM800 42h265l-45-9h-180zM660 115h145l-35-6h-80z"/></g>}
 <circle cx={cx} cy={cy} r={night?35:55} fill={night?'#DCEBFF':'#FFE0A0'} opacity=".22"/>
 <circle cx={cx} cy={cy} r={night?25:37} fill={night?'#E2EEFF':'#FFF2B5'}/>
 {night&&<circle cx={cx+12} cy={cy-8} r="24" fill="var(--campus-sky-top)"/>}
 <path d="M0 249Q160 191 340 230T660 221T1200 219V350H0Z" fill="var(--campus-hill)"/>
 <path d="M0 271Q260 221 420 272T790 241T1200 255V350H0Z" fill="var(--campus-grass)"/>
 <path d="M738 269L860 265 1140 350H470Z" fill={'url(#'+id+'path)'}/>
 <path d="M759 271L794 269 645 350H607Z" fill="#FFFFFF" opacity=".22"/>
 {/* Campus block, colonnade and windows */}
 <g strokeLinejoin="round">
 <path d="M635 160L785 115 938 151 938 268 635 268Z" fill="var(--campus-wall-mid)"/><path d="M633 160L785 111 941 148 938 159 785 125 635 171Z" fill="var(--campus-roof)"/>
 <path d="M913 143L1175 104 1175 263 913 268Z" fill="var(--campus-wall)"/><path d="M906 137L1186 96 1186 110 914 151Z" fill="var(--campus-roof)"/>
 <path d="M785 115L920 134 920 269 785 268Z" fill="var(--campus-wall)"/><path d="M777 112L920 128 925 140 777 126Z" fill="var(--campus-roof)"/>
 <rect x="805" y="166" width="94" height="102" fill="var(--campus-wall-mid)"/><rect x="816" y="193" width="72" height="75" rx="2" fill="var(--campus-door)"/>
 <path d="M800 169h103v8H800zM812 177h9v91h-9zm73 0h9v91h-9zM800 267h103v5H800z" fill="var(--campus-highlight)"/>
 <rect x="800" y="140" width="103" height="22" rx="2" fill="var(--campus-highlight)"/><text x="851.5" y="154" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--campus-sign)">ACADEMIC CAMPUS</text>
 {Array.from({length:4},(_,i)=>i).map(i=><g key={'w'+i} transform={'translate('+(945+i*52)+' '+(161-i*5)+')'}><rect width="32" height="33" rx="2" fill={lit?'#FFD795':'var(--campus-window)'}/><rect y="55" width="32" height="33" rx="2" fill={lit?'#FFE4B2':'var(--campus-window)'}/><path d="M16 0v33M0 17h32M16 55v33M0 71h32" stroke="var(--campus-wall)" strokeWidth="2"/></g>)}
 {Array.from({length:3},(_,i)=><g key={'l'+i} transform={'translate('+(652+i*42)+' '+(182-i*7)+')'}><rect width="26" height="30" rx="2" fill={lit?'#EBC587':'var(--campus-window)'}/><rect y="42" width="26" height="26" rx="2" fill={lit?'#EBC587':'var(--campus-window)'}/><path d="M13 0v30M13 42v26" stroke="var(--campus-wall-mid)" strokeWidth="2"/></g>)}
 </g>
 {/* Trees with layered canopies */}
 {[[650,228,1],[1115,239,.9],[1175,214,1.3],[570,247,.72],[1010,263,.62]].map(([x,y,s],i)=><g key={i} transform={'translate('+x+' '+y+') scale('+s+')'}><path d="M-4 38L-1 -32 5 -32 8 38Z" fill="var(--campus-trunk)"/><path d="M2 0l-17-20m18 14L18-31" stroke="var(--campus-trunk)" strokeWidth="3"/><circle cy="-33" r="26" fill="var(--campus-tree)"/><circle cx="-19" cy="-21" r="22" fill="var(--campus-tree)"/><circle cx="19" cy="-23" r="23" fill="var(--campus-tree)"/><circle cx="-5" cy="-46" r="16" fill="var(--campus-tree-light)"/><circle cx="17" cy="-37" r="14" fill="var(--campus-tree-light)" opacity=".8"/></g>)}
 {/* Students walking toward school; backpacks are stylised silhouettes. */}
 {[[727,267,.55,'#415B85'],[776,275,.68,'#395375'],[832,291,.9,'#5268A4'],[929,348,1.45,'#354F80'],[1035,350,1.35,'#734A81'],[684,296,.77,'#425D7E']].map(([x,y,s,color],i)=><g key={i} transform={'translate('+x+' '+y+') scale('+s+')'}><ellipse cx="0" cy="-2" rx="13" ry="4" fill="#24324B" opacity=".14"/><path d="M-7-27L-9-5m17-22L10-5" stroke="#293449" strokeWidth="6" strokeLinecap="round"/><path d="M-12-55Q0-62 12-55L15-25H-15Z" fill="#E9EEF6"/><path d="M-12-51L-18-31M12-51L18-31" stroke="#B18064" strokeWidth="5" strokeLinecap="round"/><circle cy="-67" r="9" fill="#BB896B"/><path d="M-9-68a9 9 0 0 1 18 0v4l-5-4-4 3-9-2z" fill="#352E37"/><rect x="-10" y="-53" width="20" height="25" rx="8" fill={String(color)}/><path d="M-7-34H7" stroke="#E6E8F2" strokeWidth="1.5" opacity=".7"/></g>)}
 <g transform="translate(487 315)" opacity=".9"><rect width="94" height="19" rx="4" fill="#A65F5B"/><rect x="4" y="3" width="86" height="12" rx="2" fill="#FAEDDA"/><rect x="10" y="-18" width="94" height="17" rx="4" fill="#536BA1"/><rect x="14" y="-15" width="86" height="11" rx="2" fill="#FAEDDA"/></g>
 </svg>
}
export default function CampusHero({zone,branding,version,planned,confirmed}:{zone:string;branding?:Branding;version?:ScheduleVersion;planned:number;confirmed:number}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const tick=()=>setNow(Date.now());const timer=setInterval(tick,1000);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick)}},[]);
 const clock=campusClock(now,zone),name=safeBranding(branding).appName;
 return <div className="campus-hero" data-campus-phase={clock.phase}>
  <CampusArt phase={clock.phase} hour={clock.hour} minute={clock.minute}/>
  <div className="campus-cover"/>
  <div className="campus-copy">
   <div className="campus-kicker"><CalendarDays size={17}/>{clock.day}</div>
   <h2>{clock.greeting}, Academic team</h2>
   <p>{name?name+' · ':''}Your academic day begins here.</p>
   <time className="campus-clock" dateTime={new Date(now).toISOString()} aria-label={'Local time '+clock.time+' '+clock.period+' '+clock.zoneLabel}>{clock.time}<small>{clock.period}</small></time>
   <span className="campus-live"><span/>Live · {clock.zoneLabel}</span>
   <div className="campus-actions"><span className="campus-confirmed"><Clock3 size={15}/>{confirmed} / {planned} confirmed · selected date</span></div>
  </div>
  <div className="campus-phase"><span>{({sunrise:'Morning',day:'Daytime',dusk:'Evening',night:'Night'})[clock.phase]} campus</span><small>Local clock theme</small></div>
  <div className="campus-version">{version?version.state.replaceAll('_',' ')+' · Week of '+version.weekStart:'No timetable for selected date'}</div>
 </div>;
}
