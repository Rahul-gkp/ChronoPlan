import {isoDay} from './studioUtils';
export type BoardEntry={id:string;title:string;subject:string|null;type:string;start:string;end:string;status:string;teacherNames:string[];roomNames:string[];batchNames:string[]};
export type BoardSnapshot={organization:string;branch:string;weekStart:string;publishedAt:string|null;timezone:string;now:string;entries:BoardEntry[]};
export type TeacherBatchLink={batchId:string;batchName:string;batchCode?:string;branchName:string;slug:string;token:string;weekStart:string;publishedAt:string};
export const boardExam=(x:BoardEntry)=>/exam|test|mrt[ss]?|crt|olympiad|pre.board/i.test(x.type??'');
export function boardGroups(entries:BoardEntry[],now:number,timezone='Asia/Kolkata'){
 const today=isoDay(new Date(now).toISOString(),timezone);
 const ordered=[...entries].filter(e=>Number.isFinite(Date.parse(e.start))&&Number.isFinite(Date.parse(e.end))&&Date.parse(e.end)>Date.parse(e.start)).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
 const valid=ordered.filter(x=>x.status!=='cancelled');
 const todays=ordered.filter(x=>isoDay(x.start,timezone)===today);
 return {current:valid.filter(x=>Date.parse(x.start)<=now&&Date.parse(x.end)>now),
 upcoming:valid.filter(x=>Date.parse(x.start)>now&&isoDay(x.start,timezone)===today),
 exams:valid.filter(x=>boardExam(x)&&Date.parse(x.end)>now),
 cancelled:todays.filter(x=>x.status==='cancelled'),
 today:todays.filter(x=>x.status!=='cancelled')};
}
export function teacherWeekSummary(entries:{start:string;status:string;actual:string|null}[],now:number){
 const today=isoDay(new Date(now).toISOString()),scheduled=entries.filter(e=>e.status!=='cancelled');
 return {today:scheduled.filter(e=>isoDay(e.start)===today).length,weekly:scheduled.length,confirmed:scheduled.filter(e=>e.actual==='confirmed_completed'||(!e.actual&&e.status==='confirmed_completed')).length,cancelled:entries.filter(e=>e.status==='cancelled').length};
}
