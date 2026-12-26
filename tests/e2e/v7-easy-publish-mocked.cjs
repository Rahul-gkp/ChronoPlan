/* Isolated mobile quick publication Studio browser test. Vite runs synthetic data only;
 * all network requests outside the local fixture origin are aborted. */
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const web=path.resolve(__dirname,'../../apps/web');
const port=Number(process.env.CHRONOPLAN_EASY_PUBLISH_UI_PORT||4387);
const fixtureMain="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport Studio from '__WEB__/src/Studio.tsx';\nimport '__WEB__/src/styles.css';\nconst teacher={id:'t',name:'Fixture teacher',code:'F',active:true,subjectIds:['s'],batchIds:['b'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:8,maxWeeklyLectures:20,maxDailyMinutes:480,maxConsecutive:6,minBreakMinutes:0,substituteEligible:true,aliases:[]};\nconst m={timezone:'Asia/Kolkata',branches:[{id:'br',name:'HQ',code:'HO',active:true,open:'08:00',close:'20:00'}],subjects:[{id:'s',name:'Physics',code:'PHY',active:true}],courses:[],teachers:[teacher],batches:[{id:'b',name:'Fixture batch',code:'F1',active:true,branchId:'br',courseId:null,strength:20,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:8}],rooms:[{id:'r',name:'Room 1',code:'R1',active:true,branchId:'br',capacity:30,equipment:[]}],slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{id:'l',name:'Lecture',code:'L',color:'#4f46e5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],blockedEvents:[],roomsRequired:true};\nconst e={id:'one',branchId:'br',subjectId:'s',batchIds:['b'],teacherIds:['t'],roomIds:['r'],typeId:'l',title:'Touch Physics',locked:false,status:'scheduled',start:'2027-01-04T02:30:00Z',end:'2027-01-04T03:30:00Z'};\nconst initial={id:'v',weekStart:'2027-01-04',state:'draft',revision:0,entries:[e,{...e,id:'two',title:'Second Physics',start:'2027-01-04T04:30:00Z',end:'2027-01-04T05:30:00Z'}]};\nfunction App(){const [v,setV]=useState(initial),[notice,setNotice]=useState('');return <main style={{padding:10}}><Studio o=\"org\" m={m as any} versions={[v] as any} refresh={async()=>setV(await (await fetch('https://chronoplan-fixture.invalid/fixture')).json())} report={setNotice} role={new URLSearchParams(location.search).get(\"role\")==\"operator\"?\"operator\":\"owner\"}/><div role=\"status\">{notice}</div></main>}\ncreateRoot(document.getElementById('root')!).render(<App/>)\n";
async function run(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chronoplan-easy-publish-'));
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
 let state=structuredClone(initial),conflicted=true,replaceRevision=7,rejectNext=false;const commits=[],previews=[],oldStages=[],errors=[];
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version'};
 await ctx.route('**/*',async r=>{
  const url=new URL(r.request().url());if(url.origin===base)return r.continue();if(url.origin!==origin)return r.abort();
  if(r.request().method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
  const json=(value,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
  const body=r.request().postDataJSON()||{},p=url.pathname;
  if(p==='/fixture')return json(state);
  if(p.endsWith('/scheduler-proxy'))return json([]);
  if(p.endsWith('/cp_draft_history_state'))return json({revision:state.revision,canUndo:false,canRedo:false});
  if(p.endsWith('/cp_automation_overview'))return json({settings:{enabled:false,weekday:5,hour:17,nextRunAt:null},runs:[]});
  if(p.endsWith('/cp_v7_publish_preview')){
   assert.deepEqual(body,{o:'org',v:'v',expected:state.revision});previews.push(body);
   return json({versionId:'v',revision:state.revision,weekStart:state.weekStart,state:state.state,
    previousPublishedId:'published-old',previousPublishedRevision:replaceRevision,sessionCount:2,activeSessionCount:2,
    branches:[{branchId:'br',name:'HQ',sessions:2,activeSessions:2,previousSessions:2,previousActiveSessions:2},{branchId:'old-annex',name:'Annex',sessions:0,activeSessions:0,previousSessions:1,previousActiveSessions:1}],
    conflictCount:conflicted?1:0,conflicts:conflicted?[{code:'TEACHER_UNAVAILABLE',severity:'critical',message:'Teacher unavailable',sessionIds:['one']}]:[]});
  }
  if(p.endsWith('/cp_v7_easy_publish')){
   assert.deepEqual(body,{o:'org',v:'v',expected:state.revision,previous_id:'published-old',previous_revision:replaceRevision,confirmed:true});
   commits.push(body);assert.equal(conflicted,false);
   if(rejectNext){rejectNext=false;replaceRevision++;return json({message:'The current published timetable changed; review the replacement again'},409)}
   state={...state,state:'published',revision:3};return json({versionId:'v',state:'published',weekStart:state.weekStart,revision:3,archivedVersionId:'published-old'});
  }
  if(p.endsWith('/cp_review')){oldStages.push(p);assert.ok(operator);state={...state,state:'under_review',revision:1};return json(null)}
  if(p.endsWith('/cp_approve')||p.endsWith('/cp_publish')){oldStages.push(p);throw Error('Quick flow unexpectedly used individual stage call')}
  return json({message:'Unexpected mock path '+p},404);
 });
 const page=await ctx.newPage();page.on('pageerror',x=>errors.push(String(x)));await page.goto(base+(operator?'?role=operator':''));await page.getByText('Touch Physics',{exact:true}).first().waitFor();
 return {ctx,page,commits,previews,oldStages,errors,setConflicted:v=>conflicted=v,setReject:()=>rejectNext=true,state:()=>state};
}
async function verify(){
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const f=await fixture(browser),p=f.page;
  await p.getByRole('button',{name:'Review & publish',exact:true}).click();
  const d=p.getByRole('dialog',{name:'Review and publish timetable'});await d.getByText('1 conflicts must be resolved before publishing.').waitFor();
  const confirm=d.getByRole('button',{name:'Approve & publish timetable',exact:true});assert.equal(await confirm.isDisabled(),true);assert.equal(f.commits.length,0);
  await d.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(f.state().state,'draft');
  f.setConflicted(false);f.setReject();await p.getByRole('button',{name:'Review & publish',exact:true}).click();
  await d.getByText('No conflicts found by the current server validator.',{exact:false}).waitFor();
  await d.getByText('Active session count decreased in Annex.',{exact:false}).waitFor();assert.equal(f.commits.length,0);assert.ok(await confirm.isEnabled());
  const dimensions=await d.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify(dimensions));
  await confirm.click();await d.getByRole('alert').filter({hasText:'The current published timetable changed'}).waitFor();assert.equal(f.state().state,'draft');assert.ok(await confirm.isDisabled());
  await d.getByRole('button',{name:'Recheck'}).click();await d.getByText('No conflicts found by the current server validator.',{exact:false}).waitFor();
  assert.ok(await confirm.isEnabled());await confirm.click();await p.getByText('Timetable published for the entire week.',{exact:true}).waitFor();
  assert.deepEqual(f.commits.map(x=>x.previous_revision),[7,8]);assert.deepEqual(f.oldStages,[]);assert.equal(f.state().state,'published');assert.deepEqual(f.errors,[]);
  console.log('PASS mobile Studio: preview only, conflicts blocked, omitted branch warning, explicit confirm, stale replacement recheck, one atomic success');
  await f.ctx.close();
  const op=await fixture(browser,true);const q=op.page;
  assert.equal(await q.getByRole('button',{name:'Review & publish',exact:true}).count(),0);
  await q.getByRole('button',{name:'Send for approval',exact:true}).click();
  await q.getByText('Submitted for review',{exact:true}).waitFor();assert.equal(op.state().state,'under_review');assert.deepEqual(op.commits,[]);assert.equal(op.oldStages.length,1);assert.deepEqual(op.errors,[]);
  console.log('PASS mobile operator Studio: single send-for-approval handoff, no direct publication');
  await op.ctx.close();
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
