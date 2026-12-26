import {describe,expect,it} from 'vitest';
import type {Master} from './api';
import {roomDisplay,roomGroups,roomReadiness,roomSetupArgs,type RoomSetupInput} from './roomDirectory';

describe('V8 building / classroom directory',()=>{
 const mk=(id:string,branchId:string,building_name:string,name:string)=>({id,name,code:id,branch_id:branchId,building_name,active:true});
 const branches=[{id:'ho',name:'Head Office',active:true},{id:'k',name:'Khajanchi',active:true}] as Master['branches'];
 const input:RoomSetupInput={branchId:'ho',building:'  A ',namePrefix:'Room',codePrefix:'A-',first:'1',last:'12',capacity:''};
 it('groups and naturally sorts identical numbers by branch and building',()=>{
  const gs=roomGroups([mk('a10','ho','A','Room 10'),mk('k1','k','A','Room 1'),mk('a2','ho','a','Room 2'),mk('b1','ho','B','Room 1'),mk('z','ho','','Room 1')],branches);
  expect(gs.map(g=>g.label)).toEqual(['Head Office · Building not set','Head Office · a','Head Office · B','Khajanchi · A']);
  expect(gs[1].rows.map(r=>r.name)).toEqual(['Room 2','Room 10']);
  expect(roomDisplay({name:'Room 1',buildingName:'A'})).toEqual('Room 1 · A');
  expect(roomDisplay({name:'Room 1'})).toEqual('Room 1');
 });
 it('never assumes room capacities; requires the reviewed fingerprint to apply',()=>{
  expect(roomSetupArgs('o',input)).toEqual({o:'o',br:'ho',building:'A',name_prefix:'Room',code_prefix:'A-',first_number:1,last_number:12,seats:null,apply:false,expected:null});
  expect(roomSetupArgs('o',{...input,capacity:'54'},true,'fingerprint').seats).toEqual(54);
  expect(()=>roomSetupArgs('o',input,true)).toThrow('Preview');
  for(const delta of [{last:'101'},{capacity:'0'},{capacity:'10.5'},{first:'3',last:'1'},{building:' '},{branchId:''}])expect(()=>roomSetupArgs('o',{...input,...delta})).toThrow();
 });
 it('blocks room allocation until batch strength, per-branch and combined capacities are verified',()=>{
  const master={branches,batches:[{id:'x',name:'A',branchId:'ho',strength:20,active:true},{id:'y',name:'B',branchId:'ho',strength:20,active:true},{id:'k',name:'C',branchId:'k',strength:0,active:true}],
   rooms:[{id:'r',name:'R',branchId:'ho',active:true,capacity:0}],requirements:[{id:'c',branchId:'ho',count:2,batchIds:['x','y']}]} as unknown as Master;
  const issues=roomReadiness(master).issues.join(' ');
  expect(issues).toContain('Verify seats or archive R');expect(issues).toContain('Enter student strength for C');expect(issues).toContain('combined lecture');
  const next={...master,batches:master.batches.map(b=>({...b,strength:20})),rooms:[{id:'r',name:'R',branchId:'ho',active:true,capacity:40},{id:'k1',name:'R',branchId:'k',active:true,capacity:20}]} as unknown as Master;
  expect(roomReadiness(next).ready).toBe(true);
  expect(roomReadiness({...next,rooms:next.rooms.filter(r=>r.branchId==='ho')}).ready).toBe(false);
 });
});
