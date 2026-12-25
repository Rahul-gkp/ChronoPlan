import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Master} from './api';
import type {AcademicEvent,Session,ScheduleVersion} from '../../../packages/shared-types';
import CalendarEvents,{calendarGroups,eventScopes} from './CalendarEvents';
import StudioReports,{reportCounts} from './StudioReports';
import Settings from './Settings';
import Notifications from './Notifications';
import AdminMembers from './AdminMembers';
const m:Master={timezone:'Asia/Kolkata',branches:[{id:'b',name:'Long Fictional Branch',code:'BR',active:true,open:'08:00',close:'18:00'}],teachers:[{id:'t',name:'Fictional Teacher',code:'T1',active:true,subjectIds:[],batchIds:['batch'],branchIds:['b'],weeklyOffs:[],maxDailyLectures:6,maxWeeklyLectures:30,maxDailyMinutes:360,maxConsecutive:3,minBreakMinutes:0,substituteEligible:true,aliases:[]}],batches:[{id:'batch',name:'Example Batch',code:'B1',active:true,branchId:'b',courseId:null,strength:20,subjectIds:[],operatingDays:[1,2,3,4,5],maxDailyClasses:5}],rooms:[],courses:[],subjects:[],sessionTypes:[{id:'type',name:'Regular lecture',code:'regular',color:'#4f46e5',teacherRequired:true,roomRequired:false,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],availability:[],travel:[],slots:[],requirements:[],blockedEvents:[],roomsRequired:false};
const event:AcademicEvent={id:'event',title:'Fictional event',category:'holiday',start:'2026-12-20T20:00:00Z',end:'2026-12-21T02:30:00Z',branchId:'b',teacherIds:['t'],batchIds:['batch'],blocksScheduling:true};
const entry:Session={id:'e',branchId:'b',subjectId:null,batchIds:['batch'],teacherIds:['t'],roomIds:[],typeId:'type',title:'Fictional class',locked:false,status:'scheduled',start:'2026-12-21T02:30:00Z',end:'2026-12-21T03:30:00Z'};
const v:ScheduleVersion={id:'v',weekStart:'2026-12-21',state:'draft',revision:1,entries:[entry,{...entry,id:'e2',status:'cancelled'}]};
const refresh=async()=>{},report=()=>{};
describe('secondary operational pages',()=>{
 it('calendar groups actual dates in IST and resolves observed scope',()=>{
  const next={...event,id:'event2',start:'2026-12-21T19:00:00Z',end:'2026-12-21T20:00:00Z'};
  expect(calendarGroups([next,event]).map(g=>g.map(e=>e.id))).toEqual([['event'],['event2']]);
  expect(eventScopes(event,m)).toEqual(['Long Fictional Branch','Fictional Teacher','Example Batch']);
 });
 it('calendar read-only mode shows real agenda without mutation controls',()=>{
  const html=renderToStaticMarkup(<CalendarEvents o="fiction" m={{...m,blockedEvents:[event]}} refresh={refresh} report={report} readOnly/>);
  expect(html).toContain('Fictional event');expect(html).toContain('Blocks scheduling');expect(html).not.toContain('Add event');expect(html).not.toContain('Remove Fictional event');
 });
 it('editable empty calendar does not invent sample dates and offers add',()=>{
  const html=renderToStaticMarkup(<CalendarEvents o="fiction" m={m} refresh={refresh} report={report}/>);
  expect(html).toContain('No events yet');expect(html).toContain('Add first event');expect(html).not.toContain('Fictional event');
 });
 it('report totals never infer elapsed completion, and cancelled overrides actual status',()=>{
  expect(reportCounts([entry,{...entry,id:'c',status:'cancelled',actualStatus:'confirmed_completed'},{...entry,id:'actual',actualStatus:'confirmed_completed'},{...entry,id:'old',status:'confirmed_completed',actualStatus:'reported_cancelled'}])).toEqual({scheduled:3,completed:1,cancelled:1});
 });
 it('report shows actual rows and preserves CSV/print actions with responsive labels',()=>{
  const html=renderToStaticMarkup(<StudioReports m={m} versions={[v]}/>);
  expect(html).toContain('Fictional Teacher');expect(html).toContain('Example Batch');expect(html).toContain('Print / PDF');expect(html).toContain('data-label="Scheduled hours"');expect(html).toContain('No classroom records match');
 });
 it('report without a version has genuine empty state',()=>{
  expect(renderToStaticMarkup(<StudioReports m={m} versions={[]}/>)).toContain('No timetable to report on');
 });
 it('settings non-manager does not expose public-link controls or enable save',()=>{
  const html=renderToStaticMarkup(<Settings o="fiction" org={{id:'fiction',name:'Example Organisation',slug:'example'}} data={m} role="viewer" refresh={refresh} report={report}/>);
  expect(html).toContain('Read only');expect(html).not.toContain('Public batch links');expect(html).toContain('disabled=""');
 });
 it('notifications initially states loading, not a fabricated inbox',()=>{
  const html=renderToStaticMarkup(<Notifications o="fiction" report={report}/>);expect(html).toContain('Loading notifications');expect(html).toContain('Workspace inbox');
 });
 it('member administration uses existing account UUID and no owner role option',()=>{
  const html=renderToStaticMarkup(<AdminMembers o="fiction" report={report}/>);expect(html).toContain('Account UUID');expect(html).not.toContain('<option value="owner"');expect(html).toContain('Loading members');
 });
});
