import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {activeLessons,dayInitial,lessonTiming,lessonsForDay,periodName,lessonTone,type PortalLesson} from './portalPlannerUtils';
import {PortalHero,PortalAgenda} from './PortalPlanner';
const sample=(id:string,start:string,end:string,status='scheduled'):PortalLesson=>({id,title:'Fictional '+id,subject:'Subject '+id,start,end,status,detail:['Example branch']});
const a=sample('A','2027-01-04T08:00:00+05:30','2027-01-04T09:00:00+05:30');
const b=sample('B','2027-01-04T09:10:00+05:30','2027-01-04T10:10:00+05:30');
const cancelled=sample('C','2027-01-05T08:00:00+05:30','2027-01-05T09:00:00+05:30','cancelled');
describe('Published day planner',()=>{
 it('sorts actual published intervals in India time, with cancelled entries visible only in agenda',()=>{
  expect(lessonsForDay([cancelled,b,a],'2027-01-04').map(x=>x.id)).toEqual(['A','B']);
  expect(lessonsForDay([cancelled,b,a],'2027-01-05')).toEqual([cancelled]);
  expect(activeLessons([cancelled,b,a]).map(x=>x.id)).toEqual(['A','B']);
 });
 it('derives schedule now/next from actual intervals without reporting cancelled slots',()=>{
  const current=lessonTiming([b,cancelled,a],Date.parse('2027-01-04T08:20:00+05:30'));expect(current.current?.id).toBe('A');expect(current.next?.id).toBe('B');
  expect(lessonTiming([a,b],Date.parse(a.end)).current).toBeUndefined();
  expect(lessonTiming([cancelled],Date.parse('2027-01-05T08:30:00+05:30')).current).toBeUndefined();
 });
 it('uses today when in selected week, else first distinct noncancelled session day; empty weeks remain honest',()=>{
  expect(dayInitial('2027-01-04',[b,a],'2027-01-06')).toBe('2027-01-06');
  expect(dayInitial('2027-01-04',[cancelled,b,a],'2027-01-01')).toBe('2027-01-04');
  expect(dayInitial('2027-01-04',[],'2027-01-21')).toBe('2027-01-04');
 });
 it('uses local morning/afternoon/evening groups and stable type colours',()=>{
  expect(periodName(a.start)).toBe('Morning');
  expect(periodName('2027-01-04T12:00:00+05:30')).toBe('Afternoon');
  expect(periodName('2027-01-04T18:00:00+05:30')).toBe('Evening');
  expect(lessonTone({...a,type:'Exam'})).toBe('#d97706');
  expect(lessonTone(cancelled)).toBe('#64748b');
  expect(lessonTone(a)).toBe(lessonTone(a));
 });
 it('server renders actual schedule and day controls, but does not suggest empty schedule if data unavailable',()=>{
  const unavailable=renderToStaticMarkup(<PortalHero title="Student timetable" subtitle="Loading" entries={[]} now={Date.parse(a.start)} available={false}/>);
  expect(unavailable).not.toContain('No class scheduled now');
  const hero=renderToStaticMarkup(<PortalHero title="Example Academy" subtitle="Fixture cohort" entries={[a,b]} now={Date.parse(a.start)+60000}/>);
  expect(hero).toContain('Subject A');expect(hero).toContain('Subject B');
  const agenda=renderToStaticMarkup(<PortalAgenda weekStart="2027-01-04" entries={[a,b,cancelled]} now={Date.parse(a.start)}/>);
  expect(agenda).toContain('portal-day-strip');expect(agenda).toContain('Your day');expect(agenda).toContain('Subject A');expect(agenda).toContain('portal-print-week');expect(agenda).toContain('Cancelled');
 });
});
