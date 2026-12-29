import {describe,it,expect,vi} from 'vitest';
import type {GenerationResult,ScheduleVersion,Session} from '../../../packages/shared-types';
import {compareWeeklyPattern,contextChecked,nextWeekMonday,stageRequest,validPreview,weeklyReadiness,weeklyStages,weekMissing,type WeeklyContext} from './v8Weekly';
const n=(id:string)=>({id,name:id,code:id,active:true});
const week='2027-01-04';
const entry=(id:string,branchId='HO',day=week):Session=>({id,branchId,subjectId:'s',typeId:'regular',title:id,locked:false,status:'scheduled',batchIds:[branchId==='HO'?'b1':'b2'],teacherIds:['t'],roomIds:[branchId==='HO'?'h':'k'],requirementId:branchId==='HO'?'q1':'q2',start:day+'T02:30:00.000Z',end:day+'T03:30:00.000Z'});
const exam={...entry('locked-exam'),subjectId:null,typeId:'exam',requirementId:undefined,locked:true,start:week+'T04:30:00Z',end:week+'T05:30:00Z'};
const previous={id:'prev',weekStart:'2026-12-28',revision:3,state:'published',entries:[entry('old-ho','HO','2026-12-28'),entry('old-k','K','2026-12-28'),{...exam,id:'old-exam',start:'2026-12-28T04:30:00Z',end:'2026-12-28T05:30:00Z'}]} satisfies ScheduleVersion;
const base:ScheduleVersion={id:'v',weekStart:week,state:'draft',revision:7,entries:[exam]};
function context():WeeklyContext{return {weekStart:week,timezone:'Asia/Kolkata',versions:[base],current:base,previous,activeWork:0,request:{draftId:'v',revision:7,weekStart:week,timezone:'Asia/Kolkata',timeLimitSeconds:12,roomsRequired:true,branches:['HO','K'].map(id=>({...n(id),open:'08:00',close:'20:00'})),subjects:[n('s')],teachers:[{...n('t'),subjectIds:['s'],batchIds:['b1','b2'],branchIds:['HO','K'],weeklyOffs:[7],maxDailyLectures:8,maxWeeklyLectures:20,maxDailyMinutes:480,maxConsecutive:4,minBreakMinutes:5,substituteEligible:true,aliases:[]}],batches:['b1','b2'].map((id,i)=>({...n(id),branchId:i?'K':'HO',courseId:null,strength:40,subjectIds:['s'],operatingDays:[1,2,3,4,5,6],maxDailyClasses:5})),rooms:['h','k'].map((id,i)=>({...n(id),branchId:i?'K':'HO',capacity:60,equipment:[],buildingName:i?'Annex':'Main'})),slots:['HO','K'].map(id=>({id,branchId:id,label:'morning',startTime:'08:00',endTime:'09:00',days:[1,2,3,4,5,6]})),sessionTypes:['regular','exam'].map(id=>({id,name:id,code:id,color:'#000',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true})),availability:[{id:'leave',teacherId:'t',state:'approved_leave',start:week+'T04:00:00Z',end:week+'T09:00:00Z'}],blockedEvents:[],travel:[{fromBranchId:'HO',toBranchId:'K',minutes:30}],requirements:[{id:'q1',branchId:'HO',subjectId:'s',batchIds:['b1'],count:1,durationMinutes:60,priority:1},{id:'q2',branchId:'K',subjectId:'s',batchIds:['b2'],count:1,durationMinutes:60,priority:1}],existing:[exam],previousWeek:previous.entries}}}
const result=(entries:Session[]):GenerationResult=>({status:'feasible',entries,revision:7,conflicts:[],unmet:[],elapsedSeconds:.1});
describe('V8 weekly generation',()=>{
 it('uses next Monday after current local week even on Monday and Sunday rollover',()=>{expect(nextWeekMonday('Asia/Kolkata',new Date('2027-01-03T18:29:59Z'))).toBe('2027-01-04');expect(nextWeekMonday('Asia/Kolkata',new Date('2027-01-03T18:30:00Z'))).toBe('2027-01-11')});
 it('validates exact current version and previous published reference',()=>{const c=context();expect(contextChecked(c)).toBe(c);expect(()=>contextChecked({...c,request:{...c.request,revision:8}})).toThrow();expect(()=>contextChecked({...c,previous:{...previous,state:'draft'}})).toThrow()});
 it('never invents teacher eligibility, lecture targets, room sizes or suitable slots',()=>{const c=context();expect(weeklyReadiness(c).readyIds).toEqual(['q1','q2']);c.request.teachers[0].subjectIds=[];expect(weeklyReadiness(c).fatal).toHaveLength(1);expect(weeklyReadiness(c).issues.every(x=>x.reason.includes('eligible teacher'))).toBe(true);c.request.teachers[0].subjectIds=['s'];c.request.batches[0].strength=0;expect(weeklyReadiness(c).readyIds).toEqual(['q2']);expect(weeklyReadiness(c).issues[0].reason).toContain('batch strengths');c.request.requirements=[];expect(weeklyReadiness(c).fatal[0]).toContain('weekly lecture requirements')});
 it('sends only the current stage target scope, retains all locked sessions, availability, travel, room capacities and prior regular preference',()=>{const c=context(),request=stageRequest(c,base,[exam],{branchId:'HO',requirementIds:['q1']});expect(request.existing).toEqual([exam]);expect(request.requirements.map(q=>q.id)).toEqual(['q1']);expect(request.previousWeek).toEqual(previous.entries.slice(0,2));expect(request.rooms).toHaveLength(2);expect(request.availability[0].state).toBe('approved_leave');expect(request.travel[0].minutes).toBe(30);expect(request.objectiveWeights?.stability).toBe(20)});
 it('fills separate stages, strictly preserves existing exam titles despite Main privacy redaction and never writes on its own',async()=>{const c=context(),generated:Session[]=[];const calls:string[]=[];const call=vi.fn(async(action:string,p:any)=>{calls.push(action);if(action==='list')return [];const br=p.scopeBranchId;const e=entry('new-'+br,br,br==='HO'?week:'2027-01-05');generated.push(e);return {id:'job-'+br,clientRequestId:p.clientRequestId,draftId:p.draftId,revision:7,status:'feasible',result:result([...p.existing.map((x:Session)=>({...x,title:'Existing session'})),e])}});const lines:any[]=[];const out=await weeklyStages(c,base,weeklyReadiness(c),call,{stop:false},x=>lines.push(x),()=>{},async()=>{},()=>String(calls.length));expect(out.entries).toEqual([exam,...generated]);expect(weekMissing(c,out.entries)).toEqual([]);expect(lines.map(x=>x.added)).toEqual([1,1]);expect(calls).toEqual(['list','generate','list','generate']);expect(base.entries).toEqual([exam]);});
 it('refuses other editor correlation, stale revisions and altered locked exam fields',async()=>{const c=context(),r=weeklyReadiness(c);const run=(returnJob:(p:any)=>any)=>weeklyStages(c,base,r,async(a,p)=>a==='list'?[]:returnJob(p),{stop:false},()=>{},()=>{},async()=>{},()=> 'mine');await expect(run(p=>({id:'other',clientRequestId:'someone',draftId:p.draftId,revision:7,status:'running'}))).rejects.toThrow('Another request');await expect(run(p=>({id:'job',clientRequestId:'mine',draftId:p.draftId,revision:7,status:'feasible',result:result([{...exam,title:'Existing session',locked:false},entry('new')])}))).rejects.toThrow('changed or omitted');expect(validPreview({valid:true,conflicts:[]})).toBe(true);expect(validPreview({valid:true,conflicts:[{code:'X',severity:'critical',message:'Conflict',sessionIds:[]}]})).toBe(false)});
 it('matches only exact week patterns across dates, not cancelled or vaguely similar entries',()=>{expect(compareWeeklyPattern([entry('previous','HO','2026-12-28'),{...entry('cancel','K','2026-12-28'),status:'cancelled'}],[entry('now'),entry('new','K')],'Asia/Kolkata')).toEqual({unchanged:1,newOrChanged:1,notRepeated:0})});
});

import {checkPatternSource,previousPattern,reviewPattern} from './v9WeeklyPattern';
describe('V9 reviewed recurring preferences',()=>{
 it('keeps current-rules generation independent of any historical pattern',()=>{
  const c=context();
  expect(stageRequest(c,base,[exam],{branchId:'HO',requirementIds:['q1']},[]).previousWeek).toEqual([]);
 });
 it('accepts only mapped regular lessons, strips source locks/status and never prefers exams',()=>{
  const c=context(),source=previousPattern(c)!;
  source.entries=[{...source.entries[0],locked:true,status:'confirmed_completed',actualStatus:'confirmed_completed'},...source.entries.slice(1),{...source.entries[0],id:'unknown',subjectId:null}];
  const p=reviewPattern(c,source);
  expect(p.eligible.map(x=>x.id)).toEqual(['old-ho','old-k']);
  expect(p.eligible[0].locked).toBe(false);
  expect(p.eligible[0].actualStatus).toBeUndefined();
  expect(p.eligible[0].status).toBe('scheduled');
  expect(p.excluded.map(x=>x.reason)).toEqual([expect.stringContaining('non-regular'),expect.stringContaining('Unverified regular')]);
  expect(stageRequest(c,base,[exam],{branchId:'HO',requirementIds:['q1']},p.eligible).existing).toEqual([exam]);
 });
 it('surfaces stale eligibility and ambiguous or absent weekly targets without guessing',()=>{
  const c=context(),source=previousPattern(c)!;
  const before=reviewPattern(c,source);
  c.request.requirements.push({...c.request.requirements[0],id:'other-duplicate'});
  c.request.teachers[0].branchIds=['HO'];
  const after=reviewPattern(c,source);
  expect(after.signature).not.toBe(before.signature);
  expect(after.eligible).toEqual([]);
  expect(after.excluded[0].reason).toMatch(/Ambiguous/);
  expect(after.excluded[1].reason).toMatch(/no longer an eligible/);
  c.request.requirements=[];
  expect(reviewPattern(c,source).excluded[0].reason).toMatch(/weekly lecture target/);
 });
 it('rejects a changed timezone, malformed or mismatched immutable source projection',()=>{
  const c=context(),source=previousPattern(c)!;
  expect(checkPatternSource(source,source.id)).toEqual(source);
  expect(()=>checkPatternSource(source,'other-id')).toThrow(/Invalid template/);
  expect(()=>checkPatternSource({...source,entries:[source.entries[0],source.entries[0]]},source.id)).toThrow(/Malformed/);
  expect(()=>reviewPattern(c,{...source,timezone:'UTC'})).toThrow(/timezone/);
 });
});
