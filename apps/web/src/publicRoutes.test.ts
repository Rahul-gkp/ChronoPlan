import {describe,expect,it} from 'vitest';
import {matchPublicRoute} from './publicRoutes';
describe('public token routes',()=>{
 it('recognizes board and schedule on the exact app path',()=>{
  expect(matchPublicRoute('/','/board/example/abc')).toEqual({kind:'board',slug:'example',token:'abc'});
  expect(matchPublicRoute('/ChronoPlan/','/ChronoPlan/board/example/abc/')).toEqual({kind:'board',slug:'example',token:'abc'});
  expect(matchPublicRoute('/ChronoPlan/','/ChronoPlan/schedule/example/abc')).toEqual({kind:'schedule',slug:'example',token:'abc'});
  expect(matchPublicRoute('/ChronoPlan/','/ChronoPlan/master-schedule/example/abc')).toEqual({kind:'master-schedule',slug:'example',token:'abc'});
  expect(matchPublicRoute('/ChronoPlan/','/Other/master-schedule/example/abc')).toBeNull();
 });
 it('rejects sibling, root or malformed paths for project sites',()=>{
  expect(matchPublicRoute('/ChronoPlan/','/OtherRepo/board/example/abc')).toBeNull();
  expect(matchPublicRoute('/ChronoPlan/','/board/example/abc')).toBeNull();
  expect(matchPublicRoute('/ChronoPlan/','/ChronoPlan/board/example')).toBeNull();
  expect(matchPublicRoute('/','/board/example/%E0%A4')).toEqual({kind:'invalid'});
  expect(matchPublicRoute('/','/board/example/a%2Fb')).toEqual({kind:'invalid'});
 });
});
