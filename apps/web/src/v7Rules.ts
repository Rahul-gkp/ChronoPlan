import type { Master } from './api';

export type RuleKind='batch'|'teacher'|'branch'|'slot';
export type RuleValue=string|number|number[];
export type RulePatch=Record<string,RuleValue>;
export type RuleTarget={id:string;label:string;code?:string;branchIds:string[];courseId?:string|null;active:boolean};
export type RuleState=Record<string,RuleValue>&{id:string;label:string};
export type RuleImpact={id:string;week:string;state:string;revision:number;before:number;after:number;newIssues:number;newCodes:string[]};
export type RulePreview={token:string;applied:boolean;changed:number;before:RuleState[];after:RuleState[];impacts:RuleImpact[];versionCount:number;reviewedVersions:number;slotWarnings:{id:string;label:string;branch:string;start:string;end:string;open:string;close:string}[];needsConfirmation:boolean};
export const DAYS=[{id:1,label:'Mon'},{id:2,label:'Tue'},{id:3,label:'Wed'},{id:4,label:'Thu'},{id:5,label:'Fri'},{id:6,label:'Sat'},{id:7,label:'Sun'}];
export const RULE_TYPES:{id:RuleKind;name:string;description:string}[]=[
 {id:'batch',name:'Batch operating rules',description:'Set permitted class days and daily class limits for selected batches.'},
 {id:'teacher',name:'Teacher workload & weekly offs',description:'Set recurring days off, lecture limits, teaching minutes and required gaps.'},
 {id:'branch',name:'Branch operating hours',description:'Set the earliest and latest permitted class times at selected branches.'},
 {id:'slot',name:'Generation slot rules',description:'Change flexible candidate time windows and their operating days. Manual edits still use exact times within branch hours.'},
];
export const LIMITS={
 batch:[{key:'max_daily_classes',label:'Maximum classes per day',min:1,max:1440}],
 teacher:[{key:'max_daily_lectures',label:'Maximum lectures per day',min:1,max:1440},{key:'max_weekly_lectures',label:'Maximum lectures per week',min:1,max:10080},{key:'max_daily_minutes',label:'Maximum teaching minutes per day',min:1,max:1440},{key:'max_consecutive',label:'Maximum consecutive lectures',min:1,max:1440},{key:'min_break_minutes',label:'Required minimum break (minutes)',min:0,max:1440}],
 branch:[],slot:[],
} as const;
export const RULE_FIELD_LABELS:Record<string,string>={
 operating_days:'Operating days',weekly_offs:'Weekly offs',days:'Slot days',
 open:'Opening time',close:'Closing time',start_time:'Slot start',end_time:'Slot end',
 ...Object.fromEntries([...LIMITS.batch,...LIMITS.teacher].map(f=>[f.key,f.label])),
};
export type RuleForm={daysEnabled:boolean;days:number[];timesEnabled:boolean;start:string;end:string;limits:Record<string,string>};
export function initialRuleForm(kind:RuleKind):RuleForm{
 return {daysEnabled:false,days:kind==='teacher'?[]:DAYS.map(d=>d.id),timesEnabled:kind==='branch',start:'08:00',end:kind==='branch'?'20:00':'09:20',limits:{}};
}
const validTime=/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const seconds=(time:string)=>time.split(':').reduce((n,x)=>60*n+Number(x),0)*(time.length===5?60:1);
export function buildRulePatch(kind:RuleKind,form:RuleForm):RulePatch {
 const patch:RulePatch={};
 if(kind!=='branch'&&form.daysEnabled){
  if(!form.days.every(x=>Number.isInteger(x)&&x>=1&&x<=7)||new Set(form.days).size!==form.days.length||(!form.days.length&&kind!=='teacher'))throw Error('Select valid, unique weekdays. At least one operating day is required.');
  patch[kind==='batch'?'operating_days':kind==='teacher'?'weekly_offs':'days']=[...form.days].sort((a,b)=>a-b);
 }
 if(kind==='branch'||(kind==='slot'&&form.timesEnabled)){
  if(!validTime.test(form.start)||!validTime.test(form.end)||seconds(form.start)>=seconds(form.end))throw Error('Enter a valid start and later end time.');
  patch[kind==='branch'?'open':'start_time']=form.start;
  patch[kind==='branch'?'close':'end_time']=form.end;
 }
 for(const f of LIMITS[kind]){
  const raw=form.limits[f.key]?.trim();if(!raw)continue;
  const v=Number(raw);
  if(!/^\d+$/.test(raw)||!Number.isSafeInteger(v)||v<f.min||v>f.max)throw Error(f.label+' must be a whole number between '+f.min+' and '+f.max+'.');
  patch[f.key]=v;
 }
 if(!Object.keys(patch).length)throw Error('Choose at least one rule field to change.');
 return patch;
}
export function ruleTargets(m:Master,kind:RuleKind):RuleTarget[]{
 switch(kind){
 case 'batch':return m.batches.map(x=>({id:x.id,label:x.name,code:x.code,branchIds:[x.branchId],courseId:x.courseId,active:x.active}));
 case 'teacher':return m.teachers.map(x=>({id:x.id,label:x.name,code:x.code,branchIds:x.branchIds,active:x.active}));
 case 'branch':return m.branches.map(x=>({id:x.id,label:x.name,code:x.code,branchIds:[x.id],active:x.active}));
 case 'slot':return m.slots.map(x=>({id:x.id,label:x.label,branchIds:[x.branchId],active:true}));
 }
}
export function filterRuleTargets(targets:RuleTarget[],branch:string,course:string,q:string){
 const query=q.trim().toLocaleLowerCase();
 return targets.filter(t=>(!branch||t.branchIds.includes(branch))&&(!course||t.courseId===course)&&(!query||[t.label,t.code].some(v=>v?.toLocaleLowerCase().includes(query))));
}
export function changedRuleFields(before:RuleState,after:RuleState){
 return Object.keys(RULE_FIELD_LABELS).filter(k=>Object.hasOwn(before,k)&&JSON.stringify(before[k])!==JSON.stringify(after[k]));
}
export function displayRuleValue(value:RuleValue|undefined):string{
 if(Array.isArray(value))return value.length?value.map(v=>DAYS.find(d=>d.id===v)?.label??String(v)).join(', '):'None';
 return value==null?'—':String(value);
}
