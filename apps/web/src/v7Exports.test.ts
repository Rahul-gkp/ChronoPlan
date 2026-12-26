import {describe,it,expect} from 'vitest';
import type {Master} from './api';
import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import {buildExportModel,defaultDesign,exportEntries,exportWorkbook,safeSheetName} from './v7Exports';
const named=(id:string,name:string)=>({id,code:id.toUpperCase(),name,active:true});
const m:Master={
 branches:[{...named('a','Main'),open:'08:00',close:'20:00'},{...named('b','North'),open:'08:00',close:'20:00'}],
 teachers:[
 {...named('t','Teacher A'),branchIds:['a','b'],batchIds:['x','y','z'],subjectIds:['math'],weeklyOffs:[],maxDailyLectures:5,maxWeeklyLectures:20,maxDailyMinutes:500,maxConsecutive:5,minBreakMinutes:5,substituteEligible:true,aliases:[],email:'private@example.invalid',mobile:'9999999999'},
 {...named('u','Teacher B'),branchIds:['b'],batchIds:['z'],subjectIds:['math'],weeklyOffs:[],maxDailyLectures:5,maxWeeklyLectures:20,maxDailyMinutes:500,maxConsecutive:5,minBreakMinutes:5,substituteEligible:true,aliases:[]}
 ],
 subjects:[named('math','Mathematics')],courses:[],
 batches:[{...named('x','Batch X'),branchId:'a',courseId:null,strength:20,subjectIds:['math'],operatingDays:[1,2,3,4,5],maxDailyClasses:5},
 {...named('y','Batch Y'),branchId:'a',courseId:null,strength:20,subjectIds:['math'],operatingDays:[1,2,3,4,5],maxDailyClasses:5},
 {...named('z','Batch Z'),branchId:'b',courseId:null,strength:20,subjectIds:['math'],operatingDays:[1,2,3,4,5],maxDailyClasses:5}],
 rooms:[{...named('r','Room Alpha'),branchId:'a',capacity:60,equipment:[]}],
 slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{...named('lec','Lecture'),color:'#ff0000',teacherRequired:true,roomRequired:false,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],
 roomsRequired:false,timezone:'Asia/Kolkata',blockedEvents:[],
};
const session:Session={id:'one',branchId:'a',subjectId:'math',batchIds:['x','y'],teacherIds:['t'],roomIds:['r'],typeId:'lec',title:'Combined Maths',locked:false,status:'scheduled',start:'2027-01-04T04:30:00Z',end:'2027-01-04T05:30:00Z',actualStatus:'confirmed_completed'};
const v:ScheduleVersion={id:'draft',weekStart:'2027-01-04',state:'draft',revision:3,entries:[session,
 {...session,id:'two',branchId:'b',batchIds:['z'],teacherIds:['u'],roomIds:[],title:'Cancelled class',status:'cancelled'},
 {...session,id:'three',branchId:'a',batchIds:[],teacherIds:[],roomIds:[],title:'No batch note',actualStatus:undefined},
]};
describe('configured timetable exports',()=>{
 it('applies intersected scopes without mutating source; combined sessions remain intact',()=>{
  expect(exportEntries(v,{...defaultDesign,branch:'a',batch:'x',teacher:'t'}).map(x=>x.id)).toEqual(['one']);
  expect(exportEntries(v,{...defaultDesign,branch:'a',batch:'z'})).toEqual([]);
  expect(exportEntries(v,{...defaultDesign,showCancelled:false})).toHaveLength(2);
  expect(v.entries[0].batchIds).toEqual(['x','y']);
 });
 it('shows local time, status fields, internal draft watermark, custom title/footer without private contacts',()=>{
  const d={...defaultDesign,title:'Institute title',footer:'Printed by team',palette:'session' as const},model=buildExportModel(m,v,d);
  expect(model.count).toBe(3);expect(model.title).toBe('Institute title');expect(model.subtitle).toContain('DRAFT r3');expect(model.subtitle).toContain('INTERNAL COPY');
  expect(model.sessions.rows[0][1].text).toBe('10:00');expect(model.sessions.rows[0][2].text).toBe('11:00');expect(model.sessions.rows[0][5].fill).toMatch(/^#[0-9A-F]{6}$/);
  expect(model.sessions.headers).toContain('Reported actual');expect(model.sessions.rows[0].at(-1)?.text).toBe('confirmed completed');expect(model.footer).toBe('Printed by team');
  expect(JSON.stringify(model)).not.toContain('private@example.invalid');expect(JSON.stringify(model)).not.toContain('9999999999');
 });
 it('includes combined lessons in each relevant matrix column, unassigned column and splits groups for A4 portrait',()=>{
  const model=buildExportModel(m,v,{...defaultDesign,layout:'matrix',paper:'A4 portrait'});
  expect(model.tables).toHaveLength(2);expect(model.tables[0].headers).toEqual(['Date','Time','Batch X · Main','Batch Y · Main','Batch Z · North']);
  expect(model.tables[0].rows[0][2].text).toContain('Combined: Batch X, Batch Y');expect(model.tables[0].rows[0][3].text).toContain('Combined Maths');
  expect(model.tables[1].headers).toContain('No batch assigned');expect(model.tables[1].rows[0].map(c=>c.text).join(' ')).toContain('No batch note');
 });
 it('exports real editable sheets with selected orientation, title, dynamic fields, matrix + session list and branch sheets',async()=>{
  const d={...defaultDesign,layout:'matrix' as const,paper:'A3 landscape' as const,showTeachers:false,includeBranchSheets:true,names:'codes' as const,title:'Export title',footer:'Team & institute'};
  const model=buildExportModel(m,v,d);
  const w=await exportWorkbook(model,d);
  expect(w.worksheets.map(x=>x.name)).toEqual(['Batch matrix 1','Session list','Branch A','Branch B','Legend']);
  const sheet=w.getWorksheet('Session list')!;expect(sheet.getCell('A1').value).toBe('Export title');
  expect(sheet.getRow(3).values).not.toContain('Teachers');expect(sheet.getCell('B4').value).toBe('10:00');
  expect(sheet.pageSetup.paperSize).toBe(8);expect(sheet.pageSetup.orientation).toBe('landscape');expect(sheet.headerFooter.oddFooter).toContain('Team && institute');
  const b=await w.xlsx.writeBuffer();expect(new Uint8Array(b as ArrayBuffer).slice(0,2)).toEqual(new Uint8Array([80,75]));
  const {default:ExcelJS}=await import('exceljs');const copy=new ExcelJS.Workbook();
  await copy.xlsx.load(b);expect(copy.getWorksheet('Session list')!.getCell('B4').value).toBe('10:00');
 },120_000);
 it('uses unique valid sheet names',()=>{expect(safeSheetName('branch/x',['branch-x'])).toBe('branch-x 2');expect(safeSheetName('a'.repeat(40),[])).toHaveLength(31)});
});
