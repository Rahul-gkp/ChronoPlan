import {describe,expect,it} from 'vitest';
import type {Master} from './api';
import {archiveImpact,directorySearch,isArchivalTable,statusMatches} from './masterDirectory';

describe('academic directory lifecycle',()=>{
 it('provides archive/restore only for the requested academic identity tables',()=>{
  expect(['teachers','batches','subjects'].every(isArchivalTable)).toBe(true);
  expect(isArchivalTable('session_types')).toBe(false);
 });
 it('filters active and archived independently',()=>{
  expect(statusMatches({active:true},'active')).toBe(true);
  expect(statusMatches({active:false},'archived')).toBe(true);
  expect(statusMatches({active:false},'active')).toBe(false);
  expect(statusMatches({active:false},'all')).toBe(true);
 });
 it('searches names, codes and resolved labels without leaking internal ids',()=>{
  const row={id:'internal-uuid',name:'Test faculty',code:'T-1'};
  expect(directorySearch(row,'faculty T-1',['name','code'])).toBe(true);
  expect(directorySearch(row,'old alias',['name','code'],['Old Alias'])).toBe(true);
  expect(directorySearch(row,'internal-uuid',['name','code'])).toBe(false);
 });
 it('warns of scheduling consequences and distinct sign-in account permissions',()=>{
  const data={teachers:[{id:'t',subjectIds:['s'],batchIds:['b'],branchIds:['br']}],batches:[{id:'b',subjectIds:['s']}],requirements:[{id:'r',batchIds:['b'],subjectId:'s'}]} as unknown as Master;
  expect(archiveImpact('teachers','t',data).join(' ')).toContain('not a sign-in account revocation');
  expect(archiveImpact('batches','b',data).join(' ')).toContain('student timetable link becomes unavailable');
  expect(archiveImpact('subjects','s',data).join(' ')).toContain('1 lecture requirements');
 });
});
