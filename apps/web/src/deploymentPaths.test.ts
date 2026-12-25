import {describe,it,expect} from 'vitest';
import {appPath,appRelativePath,appRootUrl,normalizeBasePath} from './deploymentPaths';
describe('deployment base paths',()=>{
 it('defaults to root and preserves existing root auth redirects',()=>{
  expect(normalizeBasePath('')).toBe('/');
  expect(appPath('/','schedule/org/token')).toBe('/schedule/org/token');
  expect(appRootUrl('/','https://example.test')).toBe('https://example.test');
  expect(appRelativePath('/','/schedule/org/token')).toBe('/schedule/org/token');
 });
 it('scopes project routes and auth redirects to repository path',()=>{
  expect(normalizeBasePath('/ChronoPlan')).toBe('/ChronoPlan/');
  expect(appPath('/ChronoPlan','schedule/org/token')).toBe('/ChronoPlan/schedule/org/token');
  expect(appRootUrl('/ChronoPlan','https://owner.github.io')).toBe('https://owner.github.io/ChronoPlan/');
  expect(appRelativePath('/ChronoPlan/','/ChronoPlan/schedule/org/token')).toBe('/schedule/org/token');
  expect(appRelativePath('/ChronoPlan/','/ChronoPlan')).toBe('/');
  expect(appRelativePath('/ChronoPlan/','/OtherRepo/schedule/org/token')).toBeNull();
 });
 it('rejects path traversal and external origins as build configuration',()=>{
  for(const v of ['https://example.test','/../oops','/p?q=x','/p#x','/p\\q'])expect(()=>normalizeBasePath(v)).toThrow();
 });
});
