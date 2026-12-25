import {describe,it,expect} from 'vitest';
import ExcelJS from 'exceljs';
import {parseCsv,autoMap,mapRows,checkMaster,checkTimetable,csvText,normalizedDate,normalizedTime,masterKinds,timetableColumns,type ReviewRow} from './importCore';
import {extractMatrix} from './pdfLayout';
import {readWorkbook} from './readImports';
import type {Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
const m:Master={branches:[{id:'br',name:'Branch',code:'BR-1',active:true,open:'08:00',close:'20:00'}],subjects:[{id:'s',name:'Physics',code:'PHY',active:true}],courses:[],teachers:[{id:'t',name:'Teacher',code:'T01',aliases:['T ONE'],active:true,subjectIds:['s'],batchIds:['b1','b2'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:6,maxWeeklyLectures:30,maxDailyMinutes:500,maxConsecutive:4,minBreakMinutes:0,substituteEligible:true}],batches:[{id:'b1',name:'GRP-A',code:'GRP-A',active:true,branchId:'br',courseId:null,strength:20,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:6},{id:'b2',name:'GRP-B',code:'GRP-B',active:true,branchId:'br',courseId:null,strength:30,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:6}],rooms:[{id:'r',name:'Room 1',code:'R1',active:true,branchId:'br',capacity:50,equipment:[]}],slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{id:'regular',name:'Lecture',code:'LEC',color:'#4F46E5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],roomsRequired:true,timezone:'Asia/Kolkata',blockedEvents:[]};
const v:ScheduleVersion={id:'v',weekStart:'2027-01-04',state:'draft',revision:1,entries:[]};
const row=(fields:Record<string,string>):ReviewRow=>({id:'1',source:'fictional',fields,included:true,reviewed:true,confidence:'high',notes:[]});
const base={date:'04-01-2027',start:'8:00AM',end:'9:20AM',branch:'BR-1',batch:'GRP-A+GRP-B',subject:'PHY',teacher:'T ONE',room:'R1',type:'LEC',status:'scheduled'};
describe('ChronoPlan imports',()=>{
 it('handles quoted CSV cells, newline and escaped quotes',()=>expect(parseCsv('name,code\r\n"Teacher, \"\"Demo\"\"",T1\r\n"line\nbreak",T2')).toEqual([['name','code'],['Teacher, "Demo"','T1'],['line\nbreak','T2']]));
 it('rejects unmatched CSV quotes',()=>expect(()=>parseCsv('a,"broken')).toThrow());
 it('validates dates and 12/24-hour timing',()=>{expect(normalizedDate('29-02-2024')).toBe('2024-02-29');expect(normalizedDate('29-02-2025')).toBeNull();expect(normalizedTime('12:00AM')).toBe('00:00');expect(normalizedTime('6:15PM')).toBe('18:15');expect(normalizedTime('24:00')).toBeNull()});
 it('maps CSV header aliases, does not overwrite existing records',()=>{
  const sheet={name:'Teachers',rows:[['Teacher Name','Teacher Code'],['New teacher','T1'],['Existing teacher','T01'],['Duplicate','T1']],notes:[]};
  const checked=checkMaster(mapRows(sheet,0,autoMap(sheet.rows[0],masterKinds.teachers),masterKinds.teachers),'teachers',m);
  expect(checked[0].record?.code).toBe('T1');expect(checked[1].errors.join(' ')).toContain('already exists');expect(checked[2].errors.join(' ')).toContain('Duplicate');
  expect(checked[0].record).not.toHaveProperty('subject_ids')
 });
 it('imports combined batch session once and resolves an exact alias without guessing subject',()=>{
  const checked=checkTimetable([row(base)],m,v);expect(checked[0].errors).toEqual([]);
  expect(checked[0].record?.batchIds).toEqual(['b1','b2']);expect(checked[0].record?.teacherIds).toEqual(['t']);
  expect(checked[0].record?.start).toBe('2027-01-04T08:00:00+05:30');
  const other=checkTimetable([row({...base,subject:''})],m,v);expect(other[0].record).toBeNull();expect(other[0].errors.join(' ')).toContain('verified subject')
 });
 it('rejects duplicate draft import, missing validation and capacity',()=>{
  const checked=checkTimetable([row(base)],m,v);const e=checked[0].record!;
  const dup=checkTimetable([row(base)],m,{...v,entries:[{...e,id:'old'}]});
  expect(dup[0].errors.join(' ')).toContain('already exists');
  expect(checkTimetable([{...row(base),reviewed:false}],m,v)[0].errors.join(' ')).toContain('Confirm');
  expect(checkTimetable([row(base)],{...m,rooms:[{...m.rooms[0],capacity:49}]},v)[0].errors.join(' ')).toContain('capacity');
 });
 it('requires a draft week and exact teacher/batch assignment',()=>{
  expect(checkTimetable([row({...base,date:'11-01-2027'})],m,v)[0].errors.join(' ')).toContain('outside draft');
  expect(checkTimetable([row(base)],{...m,teachers:[{...m.teachers[0],batchIds:['b1']}]},v)[0].errors.join(' ')).toContain('not eligible');
  expect(checkTimetable([row(base)],m,{...v,state:'published'})[0].record).toBeNull();
 });
 it('maps normalized export header labels',()=>{const map=autoMap(['Date','Start','End','Branch','Batches','Subject','Teachers','Rooms','Session type','Status'],timetableColumns);expect(map.batch).toBe('4');expect(map.type).toBe('8')});
 it('preserves matrix X and combined merged header as unselected review',()=>{
  const out=extractMatrix({name:'Weekly',rows:[['Date','TIME','GRP-A+GRP-B','GRP-C'],['04-01-2027','08:00AM to 09:20AM','T01','X'],['','09:30AM to 11:00AM','T01','']],notes:[]},0);
  expect(out.rows).toHaveLength(3);expect(out.rows[0].fields.batch).toBe('GRP-A+GRP-B');expect(out.rows[1].fields.title).toBe('X');expect(out.rows.every(r=>!r.included&&!r.reviewed)).toBe(true)
 });
 it('reads actual XLSX text and preserves merged subordinate cells as blanks',async()=>{
  const w=new ExcelJS.Workbook(),s=w.addWorksheet('Fictional');s.addRows([['Date','TIME','GRP-A','GRP-B'],['04-01-2027','08:00AM to 09:20AM','MAJOR','']]);s.mergeCells('C2:D2');
  const buf=await w.xlsx.writeBuffer();const f=new File([new Uint8Array(buf as ArrayBuffer)],'fixture.xlsx');const result=await readWorkbook(f);
  expect(result[0].rows[1].slice(2)).toEqual(['MAJOR','']);expect(result[0].merges).toEqual([{top:1,left:2,bottom:1,right:3}]);expect(extractMatrix(result[0],0).rows[0].fields.batch).toBe('GRP-A + GRP-B')
 });
 it('neutralizes formulas in review CSV',()=>{expect(csvText([['=HYPERLINK("bad")','normal','-2']])).toContain('"\'=HYPERLINK');expect(csvText([['-2']])).toBe('"-2"')});
});
