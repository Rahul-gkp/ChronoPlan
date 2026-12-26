import {describe,it,expect} from 'vitest';
import {buildRulePatch,changedRuleFields,filterRuleTargets,initialRuleForm,displayRuleValue,type RuleState,type RuleTarget} from './v7Rules';

describe('No-code operating rule payloads',()=>{
 it('batch days are replaced only when explicitly enabled and sorted',()=>{
  const form=initialRuleForm('batch');
  expect(()=>buildRulePatch('batch',form)).toThrow(/at least one/i);
  expect(buildRulePatch('batch',{...form,daysEnabled:true,days:[7,1,4],limits:{max_daily_classes:'3'}})).toEqual({operating_days:[1,4,7],max_daily_classes:3});
 });
 it('supports clearing teacher recurring weekly offs without changing limits',()=>{
  expect(buildRulePatch('teacher',{...initialRuleForm('teacher'),daysEnabled:true,days:[]})).toEqual({weekly_offs:[]});
  expect(buildRulePatch('teacher',{...initialRuleForm('teacher'),limits:{min_break_minutes:'0',max_weekly_lectures:'20'}})).toEqual({max_weekly_lectures:20,min_break_minutes:0});
 });
 it('rejects zero batch operating days, duplicate or non-ISO days and fractional workload',()=>{
  for(const days of [[],[1,1],[0],[8]])expect(()=>buildRulePatch('batch',{...initialRuleForm('batch'),daysEnabled:true,days})).toThrow(/weekday/i);
  for(const val of ['1.5','-1','1e2','0','100000'])expect(()=>buildRulePatch('teacher',{...initialRuleForm('teacher'),limits:{max_daily_lectures:val}})).toThrow(/whole number/i);
 });
 it('handles branch and generation slot timings correctly including seconds',()=>{
  expect(buildRulePatch('branch',{...initialRuleForm('branch'),start:'08:30:00',end:'09:00'})).toEqual({open:'08:30:00',close:'09:00'});
  expect(()=>buildRulePatch('branch',{...initialRuleForm('branch'),start:'22:00',end:'08:00'})).toThrow(/later end/);
  expect(buildRulePatch('slot',{...initialRuleForm('slot'),daysEnabled:true,days:[2,6]})).toEqual({days:[2,6]});
  expect(buildRulePatch('slot',{...initialRuleForm('slot'),timesEnabled:true,start:'08:00',end:'09:20'})).toEqual({start_time:'08:00',end_time:'09:20'});
 });
 it('finds cross-branch teacher assignments and filters targets safely',()=>{
  const rows:RuleTarget[]=[{id:'1',label:'Cross branch',code:'T1',active:true,branchIds:['A','B']},{id:'2',label:'Batch 2',code:'P2',active:true,branchIds:['B'],courseId:'X'}];
  expect(filterRuleTargets(rows,'A','','cross').map(t=>t.id)).toEqual(['1']);
  expect(filterRuleTargets(rows,'B','X','P2').map(t=>t.id)).toEqual(['2']);
  expect(filterRuleTargets(rows,'A','X','')).toEqual([]);
 });
 it('shows only actual rule changes and safe weekday labels',()=>{
  const before={id:'a',label:'A',operating_days:[1,2],max_daily_classes:6} as RuleState;
  const after={...before,operating_days:[1,3]};
  expect(changedRuleFields(before,after)).toEqual(['operating_days']);
  expect(displayRuleValue(after.operating_days)).toBe('Mon, Wed');
  expect(displayRuleValue([])).toBe('None');
 });
});
