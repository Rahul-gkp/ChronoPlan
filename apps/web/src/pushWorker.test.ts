import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe,it,expect,vi} from 'vitest';
function worker(){
 const handlers:Record<string,(e:any)=>void>={};
 const showNotification=vi.fn(async()=>{}),openWindow=vi.fn(async()=>({})),focus=vi.fn(async()=>{}),navigate=vi.fn(async()=>({focus}));
 const matchAll=vi.fn(async()=>[{url:'https://owner.github.io/Other/#teacher',navigate,focus},{url:'https://owner.github.io/ChronoPlan/board/example/token',navigate,focus}]);
 const self={registration:{scope:'https://owner.github.io/ChronoPlan/',showNotification},clients:{openWindow,matchAll},addEventListener:(type:string,f:(e:any)=>void)=>{handlers[type]=f}};
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL,Promise,Set});
 const dispatch=async(type:string,event:Record<string,unknown>)=>{let task:Promise<void>|undefined;handlers[type]({...event,waitUntil:(p:Promise<void>)=>{task=p}});await task};
 return {dispatch,handlers,showNotification,openWindow,focus,navigate,matchAll};
}
describe('push service worker scoping',()=>{
 it('shows only safe reminder text and scoped icon; rejects arbitrary sensitive message payloads',async()=>{
  const w=worker();
  await w.dispatch('push',{data:{json:()=>({title:'Sensitive field',body:'Private contact name',target:'https://outside.example/',tag:'external'})}});
  expect(w.showNotification).toHaveBeenCalledWith('ChronoPlan update',expect.objectContaining({body:'Open ChronoPlan to review your latest update.',icon:'https://owner.github.io/ChronoPlan/icon-192.png',data:{target:'notifications'}}));
  await w.dispatch('push',{data:{json:()=>({title:'Upcoming class',body:'Your published class starts at 08:00 AM (IST).',target:'teacher',tag:'chronoplan-reminder-test'})}});
  expect(w.showNotification).toHaveBeenLastCalledWith('Upcoming class',expect.objectContaining({body:'Your published class starts at 08:00 AM (IST).',data:{target:'teacher'}}));
  await w.dispatch('push',{data:{json:()=>({title:'Upcoming class',body:'Your published class starts at private contact 123 (IST).',target:'teacher'})}});
  expect(w.showNotification).toHaveBeenLastCalledWith('Upcoming class',expect.objectContaining({body:'Open ChronoPlan to review your latest update.'}));
 });
 it('responds to capability check without exposing private data',()=>{
  const w=worker(),send=vi.fn();w.handlers.message({data:{type:'CP_PUSH_CAPABILITIES'},ports:[{postMessage:send}]});
  expect(send).toHaveBeenCalledWith({webPush:true});
 });
 it('never navigates another project, kiosk, or external URL on notification click',async()=>{
  const w=worker(),close=vi.fn();
  await w.dispatch('notificationclick',{notification:{close,data:{target:'https://evil.example/'}}});
  expect(close).toHaveBeenCalled();expect(w.navigate).not.toHaveBeenCalled();expect(w.openWindow).toHaveBeenCalledWith('https://owner.github.io/ChronoPlan/#notifications');
 });
 it('focuses an existing matching workspace instead of opening another tab',async()=>{
  const w=worker();w.matchAll.mockResolvedValueOnce([{url:'https://owner.github.io/ChronoPlan/#teacher',navigate:w.navigate,focus:w.focus}]);
  await w.dispatch('notificationclick',{notification:{close:vi.fn(),data:{target:'teacher'}}});
  expect(w.focus).toHaveBeenCalled();expect(w.openWindow).not.toHaveBeenCalled();
 });
});
