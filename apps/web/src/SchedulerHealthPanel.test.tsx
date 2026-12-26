import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import SchedulerHealthPanel,{parseSchedulerHealth} from './SchedulerHealthPanel';
const fixture={preferred:'primary',selected:'fallback',checkedAt:'2026-12-26T00:00:00Z',backends:[{id:'primary',state:'unavailable'},{id:'fallback',state:'ready'}]};
describe('scheduler readiness UI',()=>{
 it('shows unverified initial state and a manual check, no automatic request',()=>{
  const html=renderToStaticMarkup(<SchedulerHealthPanel o="fictional"/>);
  expect(html).toContain('No connection check yet.');expect(html).toContain('Check connection');expect(html).not.toContain('Worker ready');
 });
 it('keeps only diagnostic fields and does not expose arbitrary response data',()=>{
  const health=parseSchedulerHealth({...fixture,token:'never-visible',backends:[{...fixture.backends[0],url:'https://private.invalid'},fixture.backends[1]]});
  expect(health).toEqual(fixture);expect(JSON.stringify(health)).not.toContain('private.invalid');
 });
 it('rejects legacy, forged or contradictory results instead of displaying ready',()=>{
  for(const raw of [[],{...fixture,selected:'primary'},{...fixture,preferred:'toString'},{...fixture,backends:[fixture.backends[0],fixture.backends[0]]},{...fixture,checkedAt:'invalid'}])expect(()=>parseSchedulerHealth(raw)).toThrow();
 });
});
