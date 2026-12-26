import type {Master,Row} from './api';
import type {Room} from '../../../packages/shared-types';

export const roomDisplay=(r:Pick<Room,'name'|'buildingName'>)=>r.buildingName?.trim()?r.name+' · '+r.buildingName:r.name;
export const labeledRooms=(rooms:Room[])=>rooms.map(r=>({...r,name:roomDisplay(r)}));
export const roomBuilding=(r:Row)=>String(r.building_name??'').trim();
export const roomBuildingKey=(r:Row)=>roomBuilding(r).toLocaleLowerCase();
export type RoomGroup={key:string;label:string;rows:Row[]};

/** The same room number may appear in another building or branch. Group by both. */
export function roomGroups(records:Row[],branches:Master['branches']):RoomGroup[]{
 const groups=new Map<string,RoomGroup>();
 const sorted=[...records].sort((a,b)=>{
  const bn=(r:Row)=>branches.find(x=>x.id===r.branch_id)?.name??'Unknown branch';
  return bn(a).localeCompare(bn(b),'en-IN',{numeric:true})||roomBuilding(a).localeCompare(roomBuilding(b),'en-IN',{numeric:true,sensitivity:'base'})||String(a.name).localeCompare(String(b.name),'en-IN',{numeric:true})||String(a.code).localeCompare(String(b.code));
 });
 for(const r of sorted){const key=String(r.branch_id)+'|'+roomBuildingKey(r);const label=(branches.find(x=>x.id===r.branch_id)?.name??'Unknown branch')+' · '+(roomBuilding(r)||'Building not set');const g=groups.get(key)??{key,label,rows:[]};g.rows.push(r);groups.set(key,g)}
 return [...groups.values()];
}

export function roomReadiness(m:Master){
 const issues:string[]=[];
 const activeBatches=m.batches.filter(b=>b.active&&m.branches.some(x=>x.active&&x.id===b.branchId));
 const eligible=m.rooms.filter(r=>r.active&&r.capacity>0);
 if(!activeBatches.length)issues.push('Create active batches before requiring classroom allocation.');
 for(const r of m.rooms.filter(r=>r.active&&r.capacity<=0))issues.push('Verify seats or archive '+roomDisplay(r)+'.');
 for(const b of activeBatches){
  if(b.strength<=0)issues.push('Enter student strength for '+b.name+'.');
  else if(!eligible.some(r=>r.branchId===b.branchId&&r.capacity>=b.strength))issues.push('No verified classroom at its branch fits '+b.name+' ('+b.strength+' students).')
 }
 for(const r of m.requirements.filter(r=>r.count>0&&r.batchIds.length>1&&m.branches.some(b=>b.active&&b.id===r.branchId))){
  const batches=r.batchIds.map(id=>activeBatches.find(b=>b.id===id&&b.branchId===r.branchId));
  const name=batches.map(b=>b?.name??'Unavailable batch').join(' + ');
  const count=batches.reduce((n,b)=>n+(b?.strength??0),0);
  if(batches.some(b=>!b||b.strength<=0)||!eligible.some(x=>x.branchId===r.branchId&&x.capacity>=count))issues.push('Verify a classroom for combined lecture '+name+'.');
 }
 return {ready:issues.length===0,issues,eligible};
}

export type RoomSetupInput={branchId:string;building:string;namePrefix:string;codePrefix:string;first:string;last:string;capacity:string};
export type RoomSetupRow={number:number;name:string;code:string;buildingName:string;capacity:number;active:boolean;existing:{id:string;name:string;code:string;buildingName:string;capacity:number;active:boolean}[]};
export type RoomSetupPreview={fingerprint:string;rooms:RoomSetupRow[];wouldCreate:number;existingRetained:number;created:number};
export function roomSetupArgs(o:string,input:RoomSetupInput,apply=false,expected:string|null=null){
 const first=Number(input.first),last=Number(input.last),seats=input.capacity.trim()?Number(input.capacity):null;
 if(!input.branchId)throw Error('Choose an active branch.');
 if(!input.building.trim()||input.building.trim().length>80)throw Error('Enter a building name (1–80 characters).');
 if(!input.namePrefix.trim()||input.namePrefix.length>80||input.codePrefix.length>50)throw Error('Check room name and code prefixes.');
 if(!input.first.trim()||!input.last.trim()||!Number.isInteger(first)||!Number.isInteger(last)||first<1||last>9999||last<first||last-first>=100)throw Error('Choose a range of 1–100 rooms (numbers 1–9999).');
 if(seats!==null&&(!Number.isInteger(seats)||seats<=0||seats>100000))throw Error('Enter verified positive seating capacity or leave it blank.');
 if(apply&&!expected)throw Error('Preview the room list first.');
 return {o,br:input.branchId,building:input.building.trim(),name_prefix:input.namePrefix,code_prefix:input.codePrefix,first_number:first,last_number:last,seats,apply,expected};
}
