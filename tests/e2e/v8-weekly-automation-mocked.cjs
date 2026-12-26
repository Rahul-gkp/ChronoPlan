/* Isolated mobile V8 weekly automation Studio browser test. Vite runs synthetic data only;
 * all network requests outside the local fixture origin are aborted. */
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const web=path.resolve(__dirname,'../../apps/web');
const port=Number(process.env.CHRONOPLAN_WEEKLY_UI_PORT||4493);
const fixtureMain="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport Studio from '__WEB__/src/Studio.tsx';\nimport '__WEB__/src/styles.css';\nconst teacher={id:'t',name:'Fixture teacher',code:'F',active:true,subjectIds:['s'],batchIds:['b'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:8,maxWeeklyLectures:20,maxDailyMinutes:480,maxConsecutive:6,minBreakMinutes:0,substituteEligible:true,aliases:[]};\nconst m={timezone:'Asia/Kolkata',branches:[{id:'br',name:'HQ',code:'HO',active:true,open:'08:00',close:'20:00'}],subjects:[{id:'s',name:'Physics',code:'PHY',active:true}],courses:[],teachers:[teacher],batches:[{id:'b',name:'Fixture batch',code:'F1',active:true,branchId:'br',courseId:null,strength:20,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:8}],rooms:[{id:'r',name:'Room 1',code:'R1',active:true,branchId:'br',capacity:30,equipment:[]}],slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{id:'l',name:'Lecture',code:'L',color:'#4f46e5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],blockedEvents:[],roomsRequired:true};\nconst e={id:'one',branchId:'br',subjectId:'s',batchIds:['b'],teacherIds:['t'],roomIds:['r'],typeId:'l',title:'Touch Physics',locked:false,status:'scheduled',start:'2027-01-04T02:30:00Z',end:'2027-01-04T03:30:00Z'};\nconst initial={id:'v',weekStart:'2027-01-04',state:'draft',revision:0,entries:[e,{...e,id:'two',title:'Second Physics',start:'2027-01-04T04:30:00Z',end:'2027-01-04T05:30:00Z'}]};\nfunction App(){const [v,setV]=useState(initial),[notice,setNotice]=useState('');return <main style={{padding:10}}><Studio o=\"org\" m={m as any} versions={[v] as any} refresh={async()=>setV(await (await fetch('https://chronoplan-fixture.invalid/fixture')).json())} report={setNotice} role={new URLSearchParams(location.search).get(\"role\")==\"operator\"?\"operator\":\"owner\"}/><div role=\"status\">{notice}</div></main>}\ncreateRoot(document.getElementById('root')!).render(<App/>)\n";
async function run(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chronoplan-v8-weekly-'));
 let server;
 try{
  await fs.symlink(path.join(web,'node_modules'),path.join(dir,'node_modules'),'junction');
  await fs.writeFile(path.join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
  const dependencyRoot=await fs.realpath(path.join(web,'node_modules'));
  const webImport=web.replaceAll('\\','/');
  await fs.writeFile(path.join(dir,'main.tsx'),fixtureMain.replaceAll('__WEB__',webImport));
  await fs.writeFile(path.join(dir,'vite.config.mjs'),`import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';export default defineConfig({plugins:[react()],server:{host:'127.0.0.1',port:${port},strictPort:true,fs:{allow:[${JSON.stringify(web)},${JSON.stringify(dir)},${JSON.stringify(dependencyRoot)}]}}});`);
  server=spawn(process.execPath,[path.join(web,'node_modules/vite/bin/vite.js'),'--config',path.join(dir,'vite.config.mjs')],{cwd:dir,env:{...process.env,VITE_SUPABASE_URL:'https://chronoplan-fixture.invalid',VITE_SUPABASE_ANON_KEY:'synthetic-public-key'},stdio:['ignore','ignore','inherit']});
  let ready=false;
  for(let i=0;i<100;i++){try{const r=await fetch(base);if(r.ok){ready=true;break}}catch{}if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,100))}
  if(!ready)throw Error('Synthetic browser fixture did not start.');
  await verify();
 }finally{if(server&&server.exitCode===null)server.kill();await fs.rm(dir,{recursive:true,force:true})}
}

const {chromium}=require(process.env.CHRONOPLAN_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+port;
const origin='https://chronoplan-fixture.invalid';
const fixtureEntry={id:'one',branchId:'br',subjectId:'s',batchIds:['b'],teacherIds:['t'],roomIds:['r'],typeId:'l',title:'Touch Physics',locked:false,status:'scheduled',start:'2027-01-04T02:30:00Z',end:'2027-01-04T03:30:00Z'};
const initial={id:'v',weekStart:'2027-01-04',state:'draft',revision:0,entries:[fixtureEntry,{...fixtureEntry,id:'two',title:'Second Physics',start:'2027-01-04T04:30:00Z',end:'2027-01-04T05:30:00Z'}]};

async function fixture(browser,operator=false){
 const ctx=await browser.newContext({viewport:{width:390,height:820},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});
 let state=structuredClone(initial),settings={enabled:false,engine:'logic',weekday:5,hour:18,minute:0,timezone:'Asia/Kolkata',nextRunAt:null};
 let legacy=true,runs=[],calls=[],errors=[];
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version'};
 await ctx.route('**/*',async r=>{
  const url=new URL(r.request().url());if(url.origin===base)return r.continue();if(url.origin!==origin)return r.abort();
  if(r.request().method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
  const json=(value,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
  const body=r.request().postDataJSON()||{},p=url.pathname;
  if(p==='/fixture')return json(state);
  if(p.endsWith('/scheduler-proxy')||p.endsWith('/logic-scheduler-proxy'))return json([]);
  if(p.endsWith('/cp_draft_history_state'))return json({revision:state.revision,canUndo:false,canRedo:false});
  if(p.endsWith('/cp_automation_overview'))return json({settings:{enabled:legacy,weekday:5,hour:17,nextRunAt:null},runs:[]});
  if(p.endsWith('/cp_v8_weekly_overview')){assert.ok(!operator);return json({settings,legacyEnabled:legacy,runs})}
  if(p.endsWith('/cp_v8_set_weekly')){
   assert.ok(!operator);calls.push({p,body});assert.equal(body.o,'org');
   settings={enabled:body.enabled_arg,engine:body.engine_arg,weekday:body.d,hour:body.h,minute:body.mi,timezone:body.tz,nextRunAt:'2027-01-08T13:00:00Z'};
   if(settings.enabled)legacy=false;
   return json(null)
  }
  if(p.endsWith('/cp_v8_weekly_cancel')){
   assert.ok(!operator);calls.push({p,body});runs=runs.map(x=>x.id===body.rid?{...x,state:'cancelled',message:'Cancelled; draft remains intact'}:x);
   return json(null)
  }
  if(p.endsWith('/cp_publish')||p.endsWith('/cp_v7_easy_publish')||p.endsWith('/cp_approve'))throw Error('Automation must never publish or approve');
  return json({message:'Unexpected mock path '+p},404);
 });
 const page=await ctx.newPage();page.on('pageerror',x=>errors.push(String(x)));await page.goto(base+(operator?'?role=operator':''));await page.getByText('Touch Physics',{exact:true}).first().waitFor();
 return {ctx,page,calls,errors,setRuns:x=>{runs=x},settings:()=>settings};
}
async function verify(){
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const f=await fixture(browser),p=f.page;
  await p.getByText('Intelligent scheduling automation',{exact:false}).first().click();
  const section=p.getByRole('region',{name:'Automatic weekly drafts'});
  await section.getByText('Your previous weekly schedule is enabled.',{exact:false}).waitFor();
  const enable=section.getByLabel('Enable automatic next-week drafts');assert.equal(await enable.isChecked(),false);await enable.check();
  await section.getByLabel('Scheduling engine').selectOption('logic');
  await section.getByLabel('Weekday').selectOption('6');
  await section.getByLabel('Weekly generation time').fill('19:45');
  await section.getByLabel('Trigger timezone').fill('Mars/Olympus');
  const save=section.getByRole('button',{name:'Save weekly schedule'});assert.equal(await save.isDisabled(),true);
  await section.getByLabel('Trigger timezone').fill('Asia/Kolkata');assert.equal(await save.isEnabled(),true);
  p.once('dialog',d=>d.accept());
  await save.click();await section.getByText('Next trigger:',{exact:false}).waitFor();
  assert.deepEqual(f.calls[0].body,{o:'org',enabled_arg:true,engine_arg:'logic',d:6,h:19,mi:45,tz:'Asia/Kolkata'});
  const dimensions=await section.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify(dimensions));
  f.setRuns([{id:'run-1',weekStart:initial.weekStart,engine:'logic',state:'ready',draftId:'v',entryCount:2,unmetCount:1,message:'Manager review required'},{id:'run-2',weekStart:'2027-01-11',engine:'python',state:'queued',draftId:'v',jobStatus:'queued'}]);
  await section.getByRole('button',{name:'Refresh weekly status'}).click();
  await section.getByText('2 scheduled sessions · 1 unmet lectures').waitFor();
  await section.getByRole('button',{name:'Review draft'}).click();
  await p.getByText('Touch Physics',{exact:true}).first().waitFor();
  p.once('dialog',d=>d.accept());await section.getByRole('button',{name:'Cancel run'}).click();await section.getByText('Cancelled; draft remains intact').waitFor();
  assert.equal(f.calls.filter(x=>x.p.endsWith('/cp_v8_weekly_cancel')).length,1);
  assert.equal(f.calls.length,2);assert.deepEqual(f.errors,[]);
  await f.ctx.close();console.log('PASS actual mobile Studio manager weekly enable, engine/timezone settings, ready draft review, cancellation; no auto approval or publication');
  const op=await fixture(browser,true);assert.equal(await op.page.getByText('Intelligent scheduling automation',{exact:false}).count(),0);assert.deepEqual(op.calls,[]);await op.ctx.close();
  console.log('PASS operator cannot access automatic weekly manager settings');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
