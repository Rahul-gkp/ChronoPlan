import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ScheduleVersion} from '../../../packages/shared-types';
import ReviewPublishDialog,{QuickPublishCard,canConfirmPublish,publishRequest,type PublishPreview} from './ReviewPublishDialog';
const version:ScheduleVersion={id:'draft',weekStart:'2027-01-04',revision:2,state:'draft',entries:[]};
const preview:PublishPreview={versionId:version.id,weekStart:version.weekStart,revision:2,state:'draft',previousPublishedId:'previous',previousPublishedRevision:7,sessionCount:2,activeSessionCount:2,branches:[],conflicts:[],conflictCount:0};
describe('guided approval boundaries',()=>{
 it('shows manager action and operator handoff; no quick-publish control for teachers',()=>{
  const render=(role:string)=>renderToStaticMarkup(<QuickPublishCard version={version} role={role} busy={false} onReview={()=>{}} onSubmit={()=>{}}/>);
  expect(render('owner')).toContain('Review &amp; publish');
  expect(render('academic_manager')).toContain('Review &amp; publish');
  expect(render('operator')).toContain('Send for approval');expect(render('operator')).not.toContain('Review &amp; publish');
  expect(render('teacher')).toBe('');expect(render('branch_manager')).toBe('');
 });
 it('initial review only loads preview, with publish button disabled',()=>{
  const html=renderToStaticMarkup(<ReviewPublishDialog o="org" version={version} currentVersion={version} onClose={()=>{}} onPublished={()=>{}}/>);
  expect(html).toContain('Entire organisation');expect(html).toContain('Checking the current server timetable');
  expect(html).toMatch(/<button type="button" disabled=""[^>]*>.*Approve &amp; publish timetable<\/button>/);
 });
 it('passes exact revision and old publication revision with explicit confirmation',()=>{
  expect(canConfirmPublish(preview,version,version)).toBe(true);
  expect(publishRequest('org',version,preview,version)).toEqual({o:'org',v:'draft',expected:2,previous_id:'previous',previous_revision:7,confirmed:true});
  expect(canConfirmPublish({...preview,previousPublishedId:null,previousPublishedRevision:null},version,version)).toBe(true);
 });
 it('blocks stale state/version, conflict, malformed previous publication and empty plans',()=>{
  expect(canConfirmPublish(preview,version,{...version,revision:3})).toBe(false);
  expect(canConfirmPublish(preview,version,{...version,id:'other'})).toBe(false);
  expect(canConfirmPublish(preview,version,{...version,state:'under_review'})).toBe(false);
  expect(canConfirmPublish({...preview,conflictCount:1},version,version)).toBe(false);
  expect(canConfirmPublish({...preview,sessionCount:0},version,version)).toBe(false);
  expect(canConfirmPublish({...preview,previousPublishedRevision:null},version,version)).toBe(false);
  expect(()=>publishRequest('org',version,{...preview,conflictCount:1},version)).toThrow(/blocked or stale/);
 });
});
