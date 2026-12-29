import type {Master,Row} from './api';
import type {Session,ScheduleVersion} from '../../../packages/shared-types';

export type Sheet = {name:string;rows:string[][];notes:string[];merges?:{top:number;left:number;bottom:number;right:number}[]};
export type MasterKind='teachers'|'batches'|'classrooms'|'subjects'|'courses'|'branches'|'teacher_availability'|'batch_lecture_requirements';
export type ImportKind=MasterKind|'timetable';
export type Column = {key:string;label:string;aliases:string[];required?:boolean};
const col=(key:string,label:string,aliases:string[]=[],required=false):Column=>({key,label,aliases:[key,label,...aliases],required});
export const masterKinds:Record<MasterKind,Column[]> = {
 branches:[col('name','Branch name',['branch'],true),col('code','Branch code',[],true),col('open','Open',['opening time']),col('close','Close',['closing time'])],
 teachers:[col('name','Teacher name',['teacher','full name'],true),col('code','Teacher code',['alias','short code'],true),col('email','Email'),col('mobile','Mobile',['phone','mobile number']),col('weekly_offs','Weekly offs',['days off']),col('max_daily_lectures','Max daily lectures'),col('max_weekly_lectures','Max weekly lectures'),col('max_daily_minutes','Max daily minutes'),col('max_consecutive','Max consecutive'),col('min_break_minutes','Minimum break minutes')],
 batches:[col('name','Batch name',[],true),col('code','Batch code',['batch'],true),col('branch','Branch',['branch code'],true),col('course','Course',['course code']),col('strength','Student strength',['students','capacity']),col('operating_days','Operating days'),col('max_daily_classes','Max daily classes')],
 classrooms:[col('name','Room name',['classroom'],true),col('code','Room code',['classroom code'],true),col('branch','Branch',['branch code'],true),col('capacity','Capacity',['seating capacity'],true),col('building','Building name',['building'],false)],
 subjects:[col('name','Subject name',['subject'],true),col('code','Subject code',[],true)],
 courses:[col('name','Course name',['course'],true),col('code','Course code',[],true)],
 teacher_availability:[col('teacher','Teacher',['teacher code'],true),col('branch','Branch',['branch code']),col('date','Date',[],true),col('start','Start',['starts at'],true),col('end','End',['ends at'],true),col('state','State',['availability'],true)],
 batch_lecture_requirements:[col('batch','Batch',['batch code'],true),col('branch','Branch',['branch code'],true),col('subject','Subject',['subject code'],true),col('count','Weekly lectures',['count','lectures'],true),col('duration_minutes','Duration minutes',['duration'],true),col('priority','Priority')],
};
export const timetableColumns:Column[] = [
 col('date','Date',[],true),col('start','Start',['start time'],true),col('end','End',['end time'],true),col('branch','Branch',['branch code'],true),
 col('batch','Batches',['batch','batch code','batch codes'],true),col('subject','Subject',['subject code']),col('teacher','Teachers',['teacher','teacher code','teacher codes']),col('room','Rooms',['room','classroom','room code']),col('type','Session type',['type','session','session category'],true),col('title','Title',['session title','description']),col('status','Status',['scheduled status']),
];
export const normalize=(v:string)=>v.trim().toLocaleLowerCase().replace(/\s+/g,' ');
const headerNormalize=(v:string)=>normalize(v).replace(/[^a-z0-9]/g,'');
export const codeNormalize=(v:string)=>normalize(v).replace(/\s+/g,'');
export function autoMap(headers:string[],columns:Column[]):Record<string,string>{
 const map:Record<string,string>={};
 for(const c of columns){
  const found=headers.map((h,i)=>c.aliases.some(a=>headerNormalize(a)===headerNormalize(h))?i:-1).filter(i=>i>=0);
  if(found.length===1) map[c.key]=String(found[0]);
 }
 return map;
}
export function parseCsv(input:string):string[][] {
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false;
 const text=input.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){if(ch==='"'){if(text[i+1]==='"'){field+='"';i++}else quoted=false}else field+=ch;continue}
  if(ch==='"'){if(field!=='')throw Error('Invalid CSV quote');quoted=true}
  else if(ch===','){row.push(field);field=''}
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field=''}
  else field+=ch;
 }
 if(quoted)throw Error('Unclosed CSV quote');
 if(field!==''||row.length){row.push(field);rows.push(row)}
 return rows;
}
export function normalizedDate(s:string):string|null{
 const v=s.trim();
 let y:number,m:number,d:number;
 let a=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/);
 if(a){y=+a[1];m=+a[2];d=+a[3]}
 else{a=v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);if(!a)return null;d=+a[1];m=+a[2];y=+a[3]}
 const check=new Date(Date.UTC(y,m-1,d));if(check.getUTCFullYear()!==y||check.getUTCMonth()!==m-1||check.getUTCDate()!==d)return null;
 return [String(y).padStart(4,'0'),String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')
}
export function normalizedTime(s:string):string|null{
 const m=s.trim().match(/^(\d{1,2})(?::(\d{2})(?::\d{2})?)?\s*(AM|PM)?$/i);
 if(!m||(!m[2]&&!m[3]))return null;let h=+m[1],min=+(m[2]||'0');
 if(min>59||h>23)return null;
 if(m[3]){if(h<1||h>12)return null;h=h%12+(m[3].toUpperCase()==='PM'?12:0)}
 return String(h).padStart(2,'0')+':'+String(min).padStart(2,'0')
}
export type SourceEvidence={kind:'pdf';page:number;fileKey?:string;rect:[number,number,number,number]}|{kind:'sheet';row:number;header:number;column?:number;lastColumn?:number};
export type ReviewRow={id:string;source:string;evidence?:SourceEvidence;raw?:string;sourceDateText?:string;sourceDay?:number;marker?:'blocked'|'special'|'free'|'cancelled';confidence:'high'|'review'|'low';included:boolean;reviewed:boolean;fields:Record<string,string>;notes:string[]};
export function mapRows(sheet:Sheet,headerIndex:number,mapping:Record<string,string>,columns:Column[]):ReviewRow[]{
 return sheet.rows.slice(headerIndex+1).map((r,i)=>({r,i})).filter(({r})=>r.some(v=>v.trim())).map(({r,i})=>{
 const fields=Object.fromEntries(columns.map(c=>[c.key,mapping[c.key]!==undefined?r[Number(mapping[c.key])]??'':'']));
 return {id:String(i+headerIndex+2),source:sheet.name+' · row '+(i+headerIndex+2),evidence:{kind:'sheet',row:i+headerIndex+1,header:headerIndex},confidence:'high',included:true,reviewed:true,fields,notes:[]}
 });
}
type Matchable={id:string;name:string;code?:string;aliases?:string[];active?:boolean;branchId?:string}
export function resolve(value:string,options:Matchable[],label:string,errors:string[],required=true):Matchable|null{
 if(!value.trim()){if(required)errors.push(label+' is required');return null}
 const k=codeNormalize(value);
 const hits=options.filter(x=>[x.id,x.code,x.name,...(x.aliases??[])].some(a=>a!==undefined&&codeNormalize(a)===k));
 if(hits.length!==1){errors.push(label+': '+(hits.length?'ambiguous':'unknown')+' “'+value+'”');return null}
 if(hits[0].active===false){errors.push(label+': inactive “'+value+'”');return null}
 return hits[0]
}
function many(value:string,options:Matchable[],label:string,errors:string[],required=false):string[]{
 if(!value.trim()){if(required)errors.push(label+' is required');return []}
 // Full alias first, then explicitly delimited combined values; never infer from adjacency/whitespace.
 const exact=options.filter(x=>[x.id,x.code,x.name,...(x.aliases??[])].some(a=>a!==undefined&&codeNormalize(a)===codeNormalize(value)));
 const tokens=exact.length?[value]:value.split(/[+;,|]/g).map(v=>v.trim()).filter(Boolean);
 return [...new Set(tokens.map(v=>resolve(v,options,label,errors,true)?.id).filter((x):x is string=>Boolean(x)))];
}
const integer=(v:string,label:string,errors:string[],fallback?:number,min=0)=>{
 if(v.trim()===''&&fallback!==undefined)return fallback;
 const n=Number(v);if(v.trim()===''||!Number.isSafeInteger(n)||n<min){errors.push(label+' must be an integer ≥ '+min);return fallback??0}return n
};
const dayCodes:Record<string,number>={'monday':1,'mon':1,'tuesday':2,'tue':2,'wednesday':3,'wed':3,'thursday':4,'thu':4,'friday':5,'fri':5,'saturday':6,'sat':6,'sunday':7,'sun':7};
function weekdayList(v:string,errors:string[],label:string):number[]{
 if(!v.trim())return [];
 return [...new Set(v.split(/[;,|]/).map(x=>normalize(x)).map(x=>{const n=dayCodes[x]??Number(x);if(!Number.isInteger(n)||n<1||n>7)errors.push(label+': invalid day '+x);return n}).filter(n=>n>=1&&n<=7))];
}
export type Checked<T>={row:ReviewRow;record:T|null;errors:string[]};
export function checkMaster(rows:ReviewRow[],kind:MasterKind,m:Master):Checked<Row>[] {
 const seen=new Set<string>();
 const lookup:Partial<Record<MasterKind,Matchable[]>>={branches:m.branches,teachers:m.teachers,batches:m.batches,classrooms:m.rooms,subjects:m.subjects,courses:m.courses};
 return rows.map(row=>{
 const e:string[]=[],f=row.fields;let r:Row={};
 if(!row.included)return {row,record:null,errors:e}
 for(const c of masterKinds[kind])if(c.required&&!f[c.key]?.trim())e.push(c.label+' is required');
 const base=()=>({name:(f.name||'').trim(),code:(f.code||'').trim(),active:true});
 if(kind==='branches'){
  const a=normalizedTime(f.open||'08:00'),b=normalizedTime(f.close||'20:00');
  if(!a||!b||a>=b)e.push('Invalid branch opening/closing time');r={...base(),open:a,close:b}
 }else if(kind==='teachers'){
  r={...base(),email:f.email?.trim()||null,mobile:f.mobile?.trim()||null,weekly_offs:weekdayList(f.weekly_offs??'',e,'Weekly offs'),max_daily_lectures:integer(f.max_daily_lectures??'','Max daily lectures',e,6,1),max_weekly_lectures:integer(f.max_weekly_lectures??'','Max weekly lectures',e,30,1),max_daily_minutes:integer(f.max_daily_minutes??'','Max daily minutes',e,540,1),max_consecutive:integer(f.max_consecutive??'','Max consecutive',e,4,1),min_break_minutes:integer(f.min_break_minutes??'','Minimum break',e,0)};
  if(r.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email))e.push('Invalid email');
 }else if(kind==='batches'||kind==='classrooms'){
  const b=resolve(f.branch||'',m.branches,'Branch',e);
  r={...base(),branch_id:b?.id};
  if(kind==='batches'){
   const c=resolve(f.course||'',m.courses,'Course',e,false);
   r={...r,course_id:c?.id??null,strength:integer(f.strength??'','Strength',e,0),operating_days:f.operating_days?.trim()?weekdayList(f.operating_days,e,'Operating days'):[1,2,3,4,5,6,7],max_daily_classes:integer(f.max_daily_classes??'','Max daily classes',e,6,1)}
  }else {const building=(f.building??'').trim();if(building.length>80)e.push('Building name must be at most 80 characters');r={...r,capacity:integer(f.capacity??'','Capacity',e,undefined,1),...(building?{building_name:building}:{})};}
 }else if(kind==='teacher_availability'){
  const t=resolve(f.teacher||'',m.teachers,'Teacher',e),b=resolve(f.branch||'',m.branches,'Branch',e,false);
  const d=normalizedDate(f.date||''),a=normalizedTime(f.start||''),z=normalizedTime(f.end||'');
  const state=normalize(f.state||'').replace(/ /g,'_');if(!['available','unavailable','preferred','reserved','approved_leave'].includes(state))e.push('Choose a supported availability state');
  if(!d||!a||!z||a>=z)e.push('Invalid date or time range');
  r={teacher_id:t?.id,branch_id:b?.id??null,starts_at:d&&a?d+'T'+a+':00+05:30':null,ends_at:d&&z?d+'T'+z+':00+05:30':null,state}
 }else if(kind==='batch_lecture_requirements'){
  // Requirement rows must be created with their batch associations atomically via RPC.
  const b=resolve(f.branch||'',m.branches,'Branch',e),s=resolve(f.subject||'',m.subjects,'Subject',e);
  const bs=many(f.batch||'',m.batches.filter(x=>x.branchId===b?.id),'Batch',e,true);
  r={branch_id:b?.id,subject_id:s?.id,count:integer(f.count||'','Weekly lectures',e,undefined,1),duration_minutes:integer(f.duration_minutes||'','Duration',e,undefined,1),priority:integer(f.priority??'','Priority',e,1,1),batch_ids:bs};
  if(bs.some(id=>!m.batches.find(b=>b.id===id)?.subjectIds.includes(s?.id??'')))e.push('Subject must be assigned to every batch');
 }else r=base();
 if(kind!=='teacher_availability'&&kind!=='batch_lecture_requirements'){
  const code=codeNormalize(r.code||'');
  if(lookup[kind]?.some(x=>codeNormalize(x.code||'')===code&&(!['classrooms','batches'].includes(kind)||x.branchId===r.branch_id)))e.push('Code already exists; import will not overwrite');
  const key=['classrooms','batches'].includes(kind)?r.branch_id+'|'+code:code;
  if(seen.has(key))e.push('Duplicate code in this file');seen.add(key);
 }else{
  const key=JSON.stringify(r);
  if(seen.has(key))e.push('Duplicate row in this file');seen.add(key);
  if(kind==='teacher_availability'&&m.availability.some(x=>x.teacherId===r.teacher_id&&(x.branchId??null)===(r.branch_id??null)&&new Date(x.start).getTime()===new Date(r.starts_at).getTime()&&new Date(x.end).getTime()===new Date(r.ends_at).getTime()&&x.state===r.state))e.push('Availability already exists');
  if(kind==='batch_lecture_requirements'&&m.requirements.some(x=>x.branchId===r.branch_id&&x.subjectId===r.subject_id&&[...x.batchIds].sort().join(',')===[...r.batch_ids].sort().join(',')))e.push('Requirement already exists');
 }
 return {row,record:e.length?null:r,errors:e}
 })
}
function within(date:string,week:string){const d=Date.parse(date+'T00:00:00Z'),w=Date.parse(week+'T00:00:00Z');return d>=w&&d<w+7*86400000}
function signature(e:Session){
 const ids=(x:string[])=>[...x].sort().join(',');
 return [new Date(e.start).getTime(),new Date(e.end).getTime(),e.branchId,e.subjectId,e.typeId,ids(e.batchIds),ids(e.teacherIds),ids(e.roomIds)].join('|');
}
export function checkTimetable(rows:ReviewRow[],m:Master,v:ScheduleVersion|undefined):Checked<Session>[] {
 const existing=new Set(v?.entries.map(signature)??[]),seen=new Set<string>();
 return rows.map(row=>{
 const e:string[]=[],f=row.fields;
 if(!row.included)return {row,record:null,errors:e};
 if(!v||v.state!=='draft')e.push('Choose an editable draft');
 if(!row.reviewed)e.push('Confirm the extracted source cell after reviewing it');
 const d=normalizedDate(f.date||''),a=normalizedTime(f.start||''),z=normalizedTime(f.end||'');
 if(!d||!a||!z||a>=z)e.push('Invalid or incomplete date/time range');else if(v&&!within(d,v.weekStart))e.push('Date is outside draft week');
 const b=resolve(f.branch||'',m.branches,'Branch',e),s=resolve(f.subject||'',m.subjects,'Subject',e,false),t=resolve(f.type||'',m.sessionTypes,'Session type',e);
 const typ=m.sessionTypes.find(x=>x.id===t?.id);
 if((row.marker==='blocked'||/^X$/i.test(f.title?.trim()??''))&&typ&&(!typ.blocksResources||typ.countsWorkload||typ.teacherRequired||!typ.batchRequired||!!f.teacher?.trim()))e.push('X requires a distinct no-class blocking type with no assigned teacher, never an ordinary lecture');
 if(row.marker==='free'&&typ&&(typ.countsWorkload||typ.teacherRequired||!!f.teacher?.trim()))e.push('Free period requires a non-teaching session type and no assigned teacher');
 const batches=many(f.batch||'',m.batches.filter(x=>!b||x.branchId===b.id),'Batch',e,typ?.batchRequired??true);
 const teachers=many(f.teacher||'',m.teachers,'Teacher',e,typ?.teacherRequired??true);
 const rooms=many(f.room||'',m.rooms.filter(x=>!b||x.branchId===b.id),'Room',e,!!(typ?.roomRequired||(m.roomsRequired&&typ?.blocksResources)));
 if(typ?.countsWorkload&&!s)e.push('Choose a verified subject for a teaching session');
 for(const id of teachers){
  const teacher=m.teachers.find(x=>x.id===id)!;
  if(b&&!teacher.branchIds.includes(b.id))e.push(teacher.code+' is not assigned to selected branch');
  if(s&&!teacher.subjectIds.includes(s.id))e.push(teacher.code+' is not eligible for selected subject');
  if(batches.some(id=>!teacher.batchIds.includes(id)))e.push(teacher.code+' is not eligible for every selected batch');
 }
 if(s&&batches.some(id=>!m.batches.find(b=>b.id===id)?.subjectIds.includes(s.id)))e.push('Subject not assigned to every batch');
 if(rooms.length){
 const capacity=rooms.reduce((n,id)=>n+(m.rooms.find(x=>x.id===id)?.capacity??0),0);
 const strength=batches.reduce((n,id)=>n+(m.batches.find(x=>x.id===id)?.strength??0),0);
 if(capacity<strength)e.push('Combined batches exceed room capacity')
 }
 const status=normalize(f.status||'scheduled').replace(/ /g,'_');
 if(!['scheduled','confirmed_completed','cancelled'].includes(status))e.push('Unknown status');
 if(!e.length&&d&&a&&z&&b&&t){
 const record:Session={id:'',title:f.title?.trim()||typ?.name||'Session',branchId:b.id,subjectId:s?.id??null,typeId:t.id,start:d+'T'+a+':00+05:30',end:d+'T'+z+':00+05:30',batchIds:batches,teacherIds:teachers,roomIds:rooms,locked:false,status:status as Session['status']};
 const sig=signature(record);
 if(existing.has(sig))e.push('Session already exists in draft (same time and resources)');
 if(seen.has(sig))e.push('Duplicate session in file');seen.add(sig);
 return {row,record:e.length?null:record,errors:e}
 }
 return {row,record:null,errors:e}
 })
}
export function csvText(rows:string[][]):string{
 // Protect spreadsheet users against formula injection, including errors copied from source files.
 return rows.map(row=>row.map(x=>{let v=String(x);if(/^[\s]*[=+@-]/.test(v)&&!/^-?\d+(?:\.\d+)?$/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'}).join(',')).join('\r\n')
}
