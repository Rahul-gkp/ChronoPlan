import type {ScheduleVersion,Session} from '../../../packages/shared-types';
import type {Master} from './api';
import {resized,shiftedDay,shiftedTime,withinDraft,type GestureMode} from './draftEditing';
import {mins} from './studioUtils';
export type QuickAdjustment={key:string;label:string;entry:Session;mode:GestureMode};
/** Tap-friendly choices only propose changes; the normal reviewed mutation flow validates them. */
export function quickAdjustments(entry:Session,version:ScheduleVersion,m:Master):QuickAdjustment[]{
 if(entry.locked||entry.status==='cancelled'||version.state!=='draft'||!version.entries.some(e=>e.id===entry.id))return [];
 const options:{key:string;label:string;mode:GestureMode;build:()=>Session}[]=[
  {key:'earlier',label:'Move 15 min earlier',mode:'move',build:()=>shiftedTime(entry,-15)},
  {key:'later',label:'Move 15 min later',mode:'move',build:()=>shiftedTime(entry,15)},
  {key:'previous',label:'Move to previous day',mode:'move',build:()=>shiftedDay(entry,-1,m.timezone)},
  {key:'next',label:'Move to next day',mode:'move',build:()=>shiftedDay(entry,1,m.timezone)},
  {key:'shorter',label:'Shorten by 15 min',mode:'resize',build:()=>resized(entry,Math.round(mins(entry))-15,m)},
  {key:'longer',label:'Extend by 15 min',mode:'resize',build:()=>resized(entry,Math.round(mins(entry))+15,m)},
 ];
 return options.flatMap(({build,...option})=>{try{const proposal=build();return withinDraft(proposal,version,m.timezone)?[{...option,entry:proposal}]:[]}catch{return []}});
}
