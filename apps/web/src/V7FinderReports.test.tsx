import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import V7Finder from './V7Finder';
import V7DailyReports from './V7DailyReports';
import type {Master} from './api';
import type {ScheduleVersion} from '../../../packages/shared-types';
const m:Master={timezone:'Asia/Kolkata',roomsRequired:false,branches:[{id:'branch',name:'HQ',code:'HQ',active:true,open:'08:00',close:'19:00'}],courses:[],subjects:[],rooms:[],teachers:[],availability:[],travel:[],slots:[],requirements:[],blockedEvents:[],sessionTypes:[],batches:[]};
const v:ScheduleVersion={id:'v',weekStart:'2027-01-04',revision:1,state:'published',entries:[{id:'one',branchId:'branch',subjectId:null,batchIds:[],teacherIds:[],roomIds:[],typeId:'type',title:'Sample class',locked:false,status:'scheduled',actualStatus:'reported_cancelled',start:'2027-01-04T03:30:00Z',end:'2027-01-04T04:30:00Z'}]};
const props={o:'org',m,versions:[v],refresh:async()=>{},report:()=>{},role:'owner'};
describe('V7 screens',()=>{
 it('renders the finder with precise controls and confirms no verified action before a search',()=>{const s=renderToStaticMarkup(<V7Finder {...props}/>);expect(s).toContain('Find free resources');expect(s).toContain('Duration (minutes)');expect(s).toContain('Start time (empty = configured slots)');expect(s).not.toContain('Server verified, not saved');expect(s).not.toContain('Add verified class to draft')});
 it('renders separate manager-reported and scheduled cancellations and supports CSV / printing',()=>{const s=renderToStaticMarkup(<V7DailyReports {...props}/>);expect(s).toContain('Reported cancellations');expect(s).toContain('Scheduled cancellations');expect(s).toContain('Reported cancellation');expect(s).toContain('Print / PDF');expect(s).toContain('Sample class')});
 it('renders schedule-only for an operator and never presents actual reports',()=>{const s=renderToStaticMarkup(<V7DailyReports {...props} role="operator"/>);expect(s).toContain('Schedule-only view');expect(s).not.toContain('Reported cancellations');expect(s).toContain('Scheduled only')});
});
