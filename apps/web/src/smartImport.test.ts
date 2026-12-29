import {describe,it,expect} from 'vitest';
import {smartMap,proposeWeekDates,weekdayDate,applyMappingRules,rememberRule,unresolvedTimeGroup,applyTimeGroup} from './smartImport';
import {checkTimetable,type ReviewRow} from './importCore';
import {sourceWeekday,extractMatrix} from './pdfLayout';
import type {Master} from './api';
const m:Master={branches:[{id:'br',name:'Branch',code:'HO',active:true,open:'08:00',close:'20:00'},{id:'br2',name:'Other',code:'KJ',active:true,open:'08:00',close:'20:00'}],subjects:[{id:'s',name:'Physics',code:'PHY',active:true}],courses:[],teachers:[{id:'t',name:'Teacher',code:'T01',aliases:['T ONE'],active:true,subjectIds:['s'],batchIds:['b1','b2'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:6,maxWeeklyLectures:30,maxDailyMinutes:500,maxConsecutive:4,minBreakMinutes:0,substituteEligible:true}],batches:[{id:'b1',name:'Batch 1',code:'P1A',active:true,branchId:'br',courseId:null,strength:20,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:6},{id:'b2',name:'Batch 2',code:'P2A',active:true,branchId:'br',courseId:null,strength:20,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:6}],rooms:[],slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{id:'regular',name:'Lecture',code:'LEC',color:'#4F46E5',teacherRequired:true,roomRequired:false,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],roomsRequired:false,timezone:'Asia/Kolkata',blockedEvents:[]};
const row=(fields:Record<string,string>,extra:Partial<ReviewRow>={}):ReviewRow=>({id:'1',source:'fixture',confidence:'review',fields,included:true,reviewed:true,notes:[],...extra});
describe('V9 reviewed PDF proposals',()=>{
 it('corrects year/date only from printed weekday and chosen Monday, preserves original row and review',()=>{
  const r=row({date:'2026-01-01'},{sourceDay:5,sourceDateText:'01-01-2026 (FRIDAY)'});
  const result=proposeWeekDates([r],'2026-12-28');
  expect(result.changes[0].to).toBe('2027-01-01');expect(r.fields.date).toBe('2026-01-01');
  expect(result.rows[0].reviewed).toBe(false);expect(result.rows[0].included).toBe(false);
  expect(proposeWeekDates([row({date:'2027-01-31'})],'2026-12-28').changes).toHaveLength(0);
  expect(weekdayDate('2026-12-29',1)).toBeUndefined();expect(sourceWeekday('Monday Tuesday')).toBeUndefined();
 });
 it('maps explicit decorated/combined batch headings, unique aliases and only shared verified subject',()=>{
  const mapped=smartMap([row({batch:'9th (P1A) (SIP) + 9th (P2) (A) CBSE',teacher:'T ONE'})],m).rows[0];
  expect(mapped.fields).toEqual({batch:'P1A + P2A',teacher:'T01',branch:'HO',subject:'PHY'});
  expect(mapped.included).toBe(false);expect(mapped.reviewed).toBe(false);
 });
 it('does not guess ambiguous batch or subject, inactive aliases or cross-branch combinations',()=>{
  const duplicate={...m,batches:[...m.batches,{...m.batches[0],id:'b3',branchId:'br2'}]};
  expect(smartMap([row({batch:'9th (P1A) (SIP)',teacher:'T ONE'})],duplicate).rows[0].fields.branch).toBeUndefined();
  const missing={...m,teachers:[{...m.teachers[0],subjectIds:[]}]};expect(smartMap([row({batch:'P1A',teacher:'T ONE'})],missing).rows[0].fields.subject).toBeUndefined();
  expect(smartMap([row({batch:'P1A',branch:'KJ',teacher:'T ONE'})],m).rows[0].fields.branch).toBe('KJ');
 });
 it('retains X/free/cancelled/special markers; blank cells are not generated',()=>{
  const r=extractMatrix({name:'sheet',rows:[['Date','TIME','P1A','P2A','P3','P4','P5'],['04-01-2027','08:00AM to 09:20AM','X','FREE PERIOD','CANCELLED','PRE. BOARD','']],notes:[]},0);
  expect(r.rows.map(x=>x.marker)).toEqual(['blocked','free','cancelled','special']);
  expect(r.rows[2].fields.status).toBe('cancelled');
  expect(r.rows.every(x=>!x.included&&!x.reviewed)).toBe(true);
 });
 it('rejects a blocked marker as a teaching session even after review',()=>{
  const r=row({date:'2027-01-04',start:'08:00',end:'09:00',branch:'HO',batch:'P1A',teacher:'T01',subject:'PHY',type:'LEC'},{marker:'blocked'});
  expect(checkTimetable([r],m,{id:'v',weekStart:'2027-01-04',state:'draft',revision:1,entries:[]})[0].errors.join(' ')).toContain('X requires');
 });
 it('groups only identical unresolved source labels and applies an explicitly supplied time range',()=>{
  const a=row({date:'2026-12-28',start:'',end:''},{raw:'EXAM | Header: P1A | Time: 08:00AM to 09:00AM / 09:00AM to 10:00AM'});
  const b={...a,id:'2',raw:a.raw?.replace('P1A','P2A')};const c={...a,id:'3',raw:a.raw?.replace('EXAM','DOUBT')};
  const group=unresolvedTimeGroup(a)!;const out=applyTimeGroup([a,b,c],group,'08:00','10:00');
  expect(out.slice(0,2).every(x=>x.fields.start==='08:00'&&x.fields.end==='10:00'&&!x.included)).toBe(true);
  expect(out[2].fields.start).toBe('');expect(applyTimeGroup([a],group,'12:00','10:00')[0]).toBe(a);
 });
 it('keeps presets exact, forces re-review and never stores week-specific dates',()=>{
  const rules=rememberRule(rememberRule([],{key:'batch',from:'heading',to:'P1A'}),{key:'date',from:'2026-12-28',to:'2027-01-04'});
  expect(rules).toHaveLength(1);const a=applyMappingRules([row({batch:'heading'}),row({batch:'heading B'})],rules);
  expect(a[0].fields.batch).toBe('P1A');expect(a[0].included).toBe(false);expect(a[1].fields.batch).toBe('heading B');
 });
});
