import {addDay,isoDay,localTime} from './studioUtils';
export type PortalLesson={id:string;title:string;subject:string|null;start:string;end:string;status:string;detail:string[];type?:string;actual?:string|null;updated?:boolean};
export const weekDays=(start:string)=>Array.from({length:7},(_,i)=>addDay(start,i));
export const orderedLessons=(entries:PortalLesson[])=>[...entries].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
export const lessonsForDay=(entries:PortalLesson[],day:string)=>orderedLessons(entries.filter(e=>isoDay(e.start)===day));
export function activeLessons(entries:PortalLesson[]){return orderedLessons(entries.filter(e=>e.status!=='cancelled'));}
export function dayInitial(start:string,entries:PortalLesson[],today:string){
 const d=weekDays(start);return d.includes(today)?today:d.find(day=>entries.some(e=>isoDay(e.start)===day&&e.status!=='cancelled'))??d[0];
}
export function lessonTiming(entries:PortalLesson[],now:number){
 const active=activeLessons(entries);
 const current=active.find(e=>Date.parse(e.start)<=now&&now<Date.parse(e.end));
 const next=active.find(e=>Date.parse(e.start)>now);
 return {current,next};
}
export function periodName(start:string){const hour=Number(localTime(start).slice(11,13));return hour<12?'Morning':hour<17?'Afternoon':'Evening';}
const tones=['#6366f1','#0b9b85','#d97706','#287dd8','#b65baf','#2563eb'];
export function lessonTone(e:PortalLesson):string{
 if(e.status==='cancelled')return '#64748b';
 if(e.type&&/exam|test|pre.board|olympiad/i.test(e.type))return '#d97706';
 const key=e.subject||e.type||e.title;let hash=0;for(const c of key)hash=(hash*31+c.charCodeAt(0))>>>0;
 return tones[hash%tones.length]!;
}
