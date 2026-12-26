import {addDay,isoDay} from './studioUtils';
import type {PublishedEntry} from './PublishedSchedule';
export function masterEntries(entries:PublishedEntry[],branch:string,batch:string){
 return entries.filter(e=>(!branch||e.branch===branch)&&(!batch||e.batchNames.includes(batch))).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
}
export function masterWeek(entries:PublishedEntry[],week:string,zone:string){
 return Array.from({length:7},(_,i)=>{const day=addDay(week,i);return {day,entries:masterEntries(entries.filter(e=>isoDay(e.start,zone)===day),'','')}});
}
export const masterNames=(names:string[])=>[...new Set(names.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
