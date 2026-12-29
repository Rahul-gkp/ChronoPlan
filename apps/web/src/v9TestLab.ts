/** Browser-local, fictional-only scheduling exercise. Nothing in this module calls the API. */
export type LabBranch={id:string;name:string;open:string;close:string;slotStep:number};
export type LabSubject={id:string;name:string};
export type LabRoom={id:string;name:string;branchId:string;capacity:number};
export type LabBatch={id:string;name:string;branchId:string;strength:number;days:number[]};
export type LabTeacher={id:string;name:string;branchIds:string[];subjectIds:string[];batchIds:string[];offDays:number[];maxDaily:number;maxWeekly:number};
export type LabRequirement={id:string;batchId:string;subjectId:string;count:number;duration:number};
export type LabConfig={branches:LabBranch[];subjects:LabSubject[];rooms:LabRoom[];batches:LabBatch[];teachers:LabTeacher[];requirements:LabRequirement[];travelMinutes:number};
export type LabRange={start:string;end:string};
export type LabSession={id:string;requirementId:string;date:string;start:string;teacherId:string;roomId:string};
type Week={key:string;dates:string[]};
export type LabMissing={week:string;requirementId:string;target:number;scheduled:number;missing:number};
export type LabSolution={sessions:LabSession[];missing:LabMissing[];target:number;issues:string[]};
const dateMs=(date:string)=>Date.parse(date+'T00:00:00Z');
const validDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(dateMs(s))&&new Date(dateMs(s)).toISOString().slice(0,10)===s;
export function addLabDay(date:string,days:number){return new Date(dateMs(date)+days*86400000).toISOString().slice(0,10)}
export function dayOfWeek(date:string){return new Date(dateMs(date)).getUTCDay()||7}
export function monday(date:string){return addLabDay(date,1-dayOfWeek(date))}
export const timeMinutes=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN;
export const timeString=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const positiveInt=(n:number,min:number,max:number)=>Number.isInteger(n)&&n>=min&&n<=max;
const duplicates=(list:string[])=>new Set(list).size!==list.length;
const validDays=(a:number[])=>Array.isArray(a)&&!duplicates(a.map(String))&&a.every(n=>positiveInt(n,1,7));
export function labWeeks(range:LabRange):Week[]{
 if(!validDate(range.start)||!validDate(range.end)||range.start>range.end||(dateMs(range.end)-dateMs(range.start))/86400000>30)return [];
 const weeks:Week[]=[];for(let d=range.start;d<=range.end;d=addLabDay(d,1)){const key=monday(d);let week=weeks.at(-1);if(!week||week.key!==key){week={key,dates:[]};weeks.push(week)}week.dates.push(d)}return weeks;
}
export function todayLabWeek():LabRange{
 const today=new Date(),d=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0'),start=monday(d);return {start,end:addLabDay(start,6)};
}
export function starterLab():LabConfig{
 const branches=[{id:'demo-ho',name:'TEST Campus A',open:'08:30',close:'17:30',slotStep:30},{id:'demo-kh',name:'TEST Campus B',open:'09:00',close:'18:00',slotStep:30}];
 const subjects=['Physics','Chemistry','Mathematics','Biology'].map((name,i)=>({id:'demo-sub-'+(i+1),name}));
 const batches=[{id:'demo-batch-1',name:'TEST A1',branchId:branches[0].id,strength:42,days:[1,2,3,4,5,6]},{id:'demo-batch-2',name:'TEST A2',branchId:branches[0].id,strength:35,days:[1,2,3,4,5,6]},{id:'demo-batch-3',name:'TEST A3',branchId:branches[0].id,strength:38,days:[1,2,3,4,5,6]},{id:'demo-batch-4',name:'TEST B1',branchId:branches[1].id,strength:30,days:[1,2,3,4,5,6]},{id:'demo-batch-5',name:'TEST B2',branchId:branches[1].id,strength:32,days:[1,2,3,4,5,6]}];
 const rooms=[...Array.from({length:3},(_,i)=>({id:'demo-room-a'+(i+1),name:'TEST A-Room '+(i+1),branchId:branches[0].id,capacity:45+i*5})),...Array.from({length:2},(_,i)=>({id:'demo-room-b'+(i+1),name:'TEST B-Room '+(i+1),branchId:branches[1].id,capacity:35+i*10}))];
 const teachers=subjects.flatMap((subject,i)=>[0,1].map(j=>({id:'demo-teacher-'+(i*2+j+1),name:'TEST Teacher '+String.fromCharCode(65+i*2+j),branchIds:branches.map(b=>b.id),subjectIds:[subject.id],batchIds:batches.map(b=>b.id),offDays:[j?6:7],maxDaily:4,maxWeekly:20})));
 const requirements=batches.flatMap((batch,i)=>subjects.map((subject,j)=>({id:'demo-target-'+(i*4+j+1),batchId:batch.id,subjectId:subject.id,count:3,duration:60})));
 return {branches,subjects,batches,rooms,teachers,requirements,travelMinutes:30};
}
export function validateLabConfig(c:LabConfig,range:LabRange):string[]{
 const issues:string[]=[];
 const weeks=labWeeks(range);if(!weeks.length)issues.push('Select a valid date range of 1–31 days.');
 const groups=[['Campus',c.branches,6],['Subject',c.subjects,12],['Room',c.rooms,30],['Batch',c.batches,30],['Teacher',c.teachers,60],['Target',c.requirements,120]] as const;
 for(const [label,list,max] of groups){if(list.length<1||list.length>max)issues.push(label+' rows must number 1–'+max+'.');if(duplicates(list.map(x=>x.id)))issues.push(label+' IDs are duplicated.');if(list.some(x=>!x.id.startsWith('demo-')||('name' in x&&(!x.name.trim()||x.name.length>80))))issues.push(label+' names must not be empty or exceed 80 characters; only fictional test IDs are permitted.')}
 const branchIds=new Set(c.branches.map(x=>x.id)),batchIds=new Set(c.batches.map(x=>x.id)),subjectIds=new Set(c.subjects.map(x=>x.id));
 if(!positiveInt(c.travelMinutes,0,180))issues.push('Campus travel time must be 0–180 minutes.');
 for(const b of c.branches){if(!Number.isFinite(timeMinutes(b.open))||!(timeMinutes(b.close)>timeMinutes(b.open))||!positiveInt(b.slotStep,15,180))issues.push(b.name+': valid opening/closing times and slot spacing of 15–180 minutes required.')}
 for(const r of c.rooms){if(!branchIds.has(r.branchId)||!positiveInt(r.capacity,1,500))issues.push(r.name+': select a test campus and capacity of 1–500 seats.')}
 for(const b of c.batches){if(!branchIds.has(b.branchId)||!positiveInt(b.strength,1,500)||!validDays(b.days)||!b.days.length)issues.push(b.name+': valid test campus, strength and at least one teaching day required.')}
 for(const t of c.teachers){if(!t.branchIds.length||!t.subjectIds.length||!t.batchIds.length||duplicates(t.branchIds)||duplicates(t.subjectIds)||duplicates(t.batchIds)||t.branchIds.some(x=>!branchIds.has(x))||t.subjectIds.some(x=>!subjectIds.has(x))||t.batchIds.some(x=>!batchIds.has(x))||!validDays(t.offDays)||!positiveInt(t.maxDaily,1,12)||!positiveInt(t.maxWeekly,1,60))issues.push(t.name+': valid campus, subject and batch eligibility, weekly offs and daily/weekly limits required.')}
 if(duplicates(c.requirements.map(r=>r.batchId+'|'+r.subjectId)))issues.push('Use only one weekly target per test batch and subject.');
 for(const r of c.requirements)if(!batchIds.has(r.batchId)||!subjectIds.has(r.subjectId)||!positiveInt(r.count,0,30)||!positiveInt(r.duration,15,240))issues.push('Each target needs a test batch, subject, count 0–30 and duration 15–240 minutes.');
 const total=c.requirements.reduce((sum,r)=>sum+r.count,0);if(total<1||total>200)issues.push('Combined test targets must be 1–200 lectures per week.');if(total*weeks.length>1000)issues.push('Test date range and targets exceed 1,000 requested lectures; shorten the range or lower the test targets.');return issues;
}
type Concrete={session:LabSession;requirement:LabRequirement;batch:LabBatch;branch:LabBranch;teacher:LabTeacher;room:LabRoom;start:number;end:number;week:string};
function concrete(c:LabConfig,range:LabRange,s:LabSession):{value?:Concrete;issues:string[]}{
 const issues:string[]=[];
 const r=c.requirements.find(x=>x.id===s.requirementId),b=c.batches.find(x=>x.id===r?.batchId),branch=c.branches.find(x=>x.id===b?.branchId),teacher=c.teachers.find(x=>x.id===s.teacherId),room=c.rooms.find(x=>x.id===s.roomId);
 if(!s.id.startsWith('demo-'))issues.push('Only fictional test session IDs allowed.');
 if(!validDate(s.date)||s.date<range.start||s.date>range.end)issues.push('Date is outside the test range.');
 if(!r||!b||!branch||!teacher||!room){issues.push('Session references an unknown test resource.');return {issues}}
 const start=timeMinutes(s.start),end=start+r.duration;
 if(!Number.isFinite(start)||start<timeMinutes(branch.open)||end>timeMinutes(branch.close))issues.push('Session is outside campus opening hours.');
 if(!b.days.includes(dayOfWeek(s.date)))issues.push('Batch does not study on this day.');
 if(teacher.offDays.includes(dayOfWeek(s.date)))issues.push('Teacher is off on this day.');
 if(!teacher.branchIds.includes(branch.id)||!teacher.subjectIds.includes(r.subjectId)||!teacher.batchIds.includes(b.id))issues.push('Teacher lacks the required campus, subject or batch eligibility.');
 if(room.branchId!==branch.id||room.capacity<b.strength)issues.push('Room campus or capacity does not fit the batch.');
 if(issues.length)return {issues};return {issues,value:{session:s,requirement:r,batch:b,branch,teacher,room,start,end,week:monday(s.date)}};
}
function related(a:Concrete,b:Concrete,travelMinutes:number):string[]{
 const overlap=a.start<b.end&&b.start<a.end,issues:string[]=[];
 if(overlap&&a.batch.id===b.batch.id)issues.push('Batch overlaps.');
 if(overlap&&a.room.id===b.room.id)issues.push('Room overlaps.');
 if(a.teacher.id===b.teacher.id){if(overlap)issues.push('Teacher overlaps.');else if(a.branch.id!==b.branch.id&&Math.max(a.start-b.end,b.start-a.end)<travelMinutes)issues.push('Insufficient teacher campus travel time.')}
 return issues;
}
export function validateLabSessions(c:LabConfig,range:LabRange,sessions:LabSession[]):string[]{
 const configIssues=validateLabConfig(c,range);if(configIssues.length)return configIssues;
 const issues:string[]=[];const byDate=new Map<string,Concrete[]>(),daily=new Map<string,number>(),weekly=new Map<string,number>(),targets=new Map<string,number>();
 if(sessions.length>1000)return ['Test draft exceeds 1,000 sessions.'];
 if(duplicates(sessions.map(x=>x.id)))issues.push('Duplicate test session IDs.');
 for(const s of sessions){
  const result=concrete(c,range,s);for(const issue of result.issues)issues.push(s.id+': '+issue);if(!result.value)continue;
  const a=result.value,prior=byDate.get(s.date)??[];
  for(const b of prior)for(const conflict of related(a,b,c.travelMinutes))issues.push(s.id+' / '+b.session.id+': '+conflict);
  prior.push(a);byDate.set(s.date,prior);
  const dk=s.date+'|'+a.teacher.id,wk=a.week+'|'+a.teacher.id,tk=a.week+'|'+a.requirement.id;
  daily.set(dk,(daily.get(dk)??0)+1);weekly.set(wk,(weekly.get(wk)??0)+1);targets.set(tk,(targets.get(tk)??0)+1);
  if(daily.get(dk)!>a.teacher.maxDaily)issues.push(s.id+': Teacher daily limit exceeded.');
  if(weekly.get(wk)!>a.teacher.maxWeekly)issues.push(s.id+': Teacher weekly limit exceeded.');
  if(targets.get(tk)!>a.requirement.count)issues.push(s.id+': Weekly requirement count exceeded.');
 }
 return [...new Set(issues)];
}
export function labCoverage(c:LabConfig,range:LabRange,sessions:LabSession[]):LabMissing[]{
 return labWeeks(range).flatMap(w=>c.requirements.map(r=>{const scheduled=sessions.filter(s=>s.requirementId===r.id&&w.dates.includes(s.date)).length;return {week:w.key,requirementId:r.id,target:r.count,scheduled,missing:Math.max(0,r.count-scheduled)}}));
}
function randomSource(seed:number){let n=seed>>>0;return ()=>{n=(n+0x6D2B79F5)>>>0;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296}}
function shuffle<T>(values:T[],random:()=>number):T[]{const result=values.slice();for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]]}return result;}
export function generateLab(c:LabConfig,range:LabRange,seed:number):LabSolution{
 const issues=validateLabConfig(c,range);if(issues.length)return {sessions:[],target:0,missing:[],issues};
 const random=randomSource(seed),sessions:LabSession[]=[],byDate=new Map<string,Concrete[]>(),daily=new Map<string,number>(),weekly=new Map<string,number>(),batchDaily=new Map<string,number>();
 for(const week of labWeeks(range)){
  const tasks=shuffle(c.requirements.flatMap(r=>Array.from({length:r.count},()=>r)),random);
  for(const r of tasks){
   const batch=c.batches.find(b=>b.id===r.batchId)!,branch=c.branches.find(b=>b.id===batch.branchId)!;
   const teachers=c.teachers.filter(t=>t.branchIds.includes(branch.id)&&t.batchIds.includes(batch.id)&&t.subjectIds.includes(r.subjectId)),rooms=c.rooms.filter(room=>room.branchId===branch.id&&room.capacity>=batch.strength);
   if(!teachers.length||!rooms.length)continue;
   const dates=shuffle(week.dates.filter(d=>batch.days.includes(dayOfWeek(d))),random).sort((a,b)=>(batchDaily.get(a+'|'+batch.id)??0)-(batchDaily.get(b+'|'+batch.id)??0));
   placement:for(const date of dates){
    const starts:number[]=[];for(let m=timeMinutes(branch.open);m+r.duration<=timeMinutes(branch.close);m+=branch.slotStep)starts.push(m);
    const availableTeachers=shuffle(teachers.filter(t=>!t.offDays.includes(dayOfWeek(date))&&(daily.get(date+'|'+t.id)??0)<t.maxDaily&&(weekly.get(week.key+'|'+t.id)??0)<t.maxWeekly),random).sort((a,b)=>(weekly.get(week.key+'|'+a.id)??0)-(weekly.get(week.key+'|'+b.id)??0));
    const others=byDate.get(date)??[];
    for(const start of shuffle(starts,random)){
      const end=start+r.duration,overlaps=(other:Concrete)=>start<other.end&&other.start<end;
      if(others.some(other=>other.batch.id===batch.id&&overlaps(other)))continue;
      const teacher=availableTeachers.find(t=>!others.some(other=>other.teacher.id===t.id&&(overlaps(other)||(other.branch.id!==branch.id&&Math.max(start-other.end,other.start-end)<c.travelMinutes))));
      if(!teacher)continue;
      const room=shuffle(rooms,random).find(rm=>!others.some(other=>other.room.id===rm.id&&overlaps(other)));
      if(!room)continue;
      const s={id:'demo-session-'+(sessions.length+1),requirementId:r.id,date,start:timeString(start),teacherId:teacher.id,roomId:room.id};
      const result=concrete(c,range,s);if(!result.value||others.some(b=>related(result.value!,b,c.travelMinutes).length))continue;
      sessions.push(s);others.push(result.value);byDate.set(date,others);
      const dk=date+'|'+teacher.id,wk=week.key+'|'+teacher.id,bk=date+'|'+batch.id;
      daily.set(dk,(daily.get(dk)??0)+1);weekly.set(wk,(weekly.get(wk)??0)+1);batchDaily.set(bk,(batchDaily.get(bk)??0)+1);break placement;
    }
   }
  }
 }
 sessions.sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
 const coverage=labCoverage(c,range,sessions);return {sessions,target:coverage.reduce((sum,r)=>sum+r.target,0),missing:coverage.filter(x=>x.missing),issues:validateLabSessions(c,range,sessions)};
}
