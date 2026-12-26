import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import AlternativeComparison from './AlternativeComparison';
import type {GenerationResult} from '../../../packages/shared-types';
const option=(count:number,score:number):GenerationResult=>({status:'feasible',entries:[],conflicts:[],unmet:[{requirementId:'r',count,reason:'missing'}],elapsedSeconds:1,revision:0,quality:{score,components:{balance:80,travel:60}}});
describe('V6 comparable alternatives',()=>{
 it('renders both options, score components, missing counts and accessible selection',()=>{
  const view=renderToStaticMarkup(<AlternativeComparison results={[option(2,82),option(7,91)]} index={1} onSelect={()=>{}}/>);
  expect(view).toContain('Option 1');expect(view).toContain('Option 2');expect(view).toContain('82');expect(view).toContain('91');
  expect(view).toContain('Workload balance');expect(view).toContain('Travel efficiency');expect(view).toContain('7 missing');
  expect(view).toContain('aria-pressed="true"');expect(view).toContain('Generated alternative');
 });
});
