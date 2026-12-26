/* Real Chromium, fictional component fixture only. Exact examined HTTP RPC
 * arguments are asserted; database reservation constraints independently tested
 * by tests/db/v7-exams.test.mjs. No external network or hosted credentials. */
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{chromium}=require('playwright');
const web=path.resolve(__dirname,'../../apps/web'),port=Number(process.env.CP_V7_EXAM_TEST_PORT||4391),base='http://127.0.0.1:'+port,origin='https://chronoplan-fixture.invalid';
const teacher=id=>({id,name:'Invigilator '+id,code:id,active:true,subjectIds:['s'],batchIds:['b1','b2'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:8,maxWeeklyLectures:20,maxDailyMinutes:480,maxConsecutive:6,minBreakMinutes:0,substituteEligible:true,aliases:[]});
const master={timezone:'Asia/Kolkata',branches:[{id:'br',name:'HQ',code:'HO',active:true,open:'08:00',close:'20:00'}],subjects:[{id:'s',name:'Physics',code:'PHY',active:true}],courses:[],teachers:['t1','t2'].map(teacher),batches:['b1','b2'].map(id=>({id,name:'Batch '+id,code:id,active:true,branchId:'br',courseId:null,strength:30,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:8})),rooms:['r1','r2'].map(id=>({id,name:'Room '+id,code:id,active:true,branchId:'br',capacity:35,equipment:[]})),slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{id:'exam',name:'Major test',code:'MRTS',color:'#4f46e5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],blockedEvents:[],roomsRequired:true};
const initial={id:'v',weekStart:'2027-01-04',state:'draft',revision:0,entries:[]};
async function run(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'v7-exams-ui-'));let server,browser;
 try{
  await fs.symlink(path.join(web,'node_modules'),path.join(dir,'node_modules'),'junction');
  await fs.writeFile(path.join(dir,'index.html'),'<!doctype html><html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script></html>');
  await fs.writeFile(path.join(dir,'main.tsx'),`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import V7Exams from ${JSON.stringify(path.join(web,'src/V7Exams.tsx'))};import ${JSON.stringify(path.join(web,'src/styles.css'))};const m=${JSON.stringify(master)},initial=${JSON.stringify(initial)};function App(){const [v,setV]=useState(initial),[notice,setNotice]=useState('');return <main style={{padding:10}}><V7Exams o="org" m={m as any} versions={[v] as any} refresh={async()=>setV(await (await fetch('${origin}/fixture')).json())} report={setNotice} role="owner"/><div role="status">{notice}</div></main>}createRoot(document.getElementById('root')!).render(<App/>);`);
  await fs.writeFile(path.join(dir,'vite.config.mjs'),`import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';export default defineConfig({plugins:[react()],server:{host:'127.0.0.1',port:${port},strictPort:true,fs:{allow:[${JSON.stringify(web)},${JSON.stringify(dir)}]}}});`);
  server=spawn(process.execPath,[path.join(web,'node_modules/vite/bin/vite.js'),'--config',path.join(dir,'vite.config.mjs')],{cwd:dir,env:{...process.env,VITE_SUPABASE_URL:origin,VITE_SUPABASE_ANON_KEY:'fictional-key'},stdio:['ignore','ignore','inherit']});
  let ready=false;for(let i=0;i<150;i++){try{if((await fetch(base)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,150))}assert.ok(ready,'Local Vite fixture started');
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  let state=structuredClone(initial);const previews=[],commits=[],errors=[],external=[];
  const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version'};
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin===base)return route.continue();if(u.origin!==origin){external.push(u.origin);return route.abort()}
   if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers:cors,body:''});
   const json=value=>route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
   if(u.pathname==='/fixture')return json(state);
   const b=route.request().postDataJSON();assert.equal(b.o,'org');assert.equal(b.v,'v');assert.equal(b.expected,state.revision);assert.deepEqual(b.delete_ids,[]);assert.equal(b.upserts.length,1);
   if(u.pathname.endsWith('/cp_preview_draft_edit')){previews.push(b);return json({valid:true,conflicts:[]})}
   if(u.pathname.endsWith('/cp_edit_draft')){commits.push(b);const entry=b.upserts[0];assert.deepEqual(entry,previews.at(-1).upserts[0]);state={...state,revision:state.revision+1,entries:[...state.entries.filter(x=>x.id!==entry.id),entry]};return json(state.revision)}
   throw Error('Unexpected fixture request '+u.pathname);
  });
  const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(String(e)));await p.goto(base);
  await p.getByRole('heading',{name:'Examination planner'}).waitFor();await p.getByRole('button',{name:'New examination'}).click();
  const editor=p.getByLabel('Examination editor');
  await editor.getByLabel('Examination name / reference').fill('Major test 04');await editor.locator('select:has(option[value=s])').selectOption('s');
  await editor.getByLabel('Start time').fill('09:00');await editor.getByLabel('End time').fill('10:20');
  for(const n of ['Batch b1','Batch b2','Room r1','Room r2','Invigilator t1','Invigilator t2'])await editor.getByRole('checkbox',{name:new RegExp(n)}).check();
  await p.getByRole('button',{name:'Preview and validate examination'}).click();await p.getByText('Server validation passed',{exact:true}).waitFor();
  assert.equal(commits.length,0);assert.equal(previews.length,1);const exam=previews[0].upserts[0];
  assert.deepEqual(exam.batchIds,['b1','b2']);assert.deepEqual(exam.teacherIds,['t1','t2']);assert.deepEqual(exam.roomIds,['r1','r2']);assert.equal(exam.typeId,'exam');assert.equal(exam.start,'2027-01-04T03:30:00.000Z');assert.equal(exam.end,'2027-01-04T04:50:00.000Z');
  await p.getByRole('button',{name:'Apply examination to draft'}).click();await p.getByRole('button',{name:'Edit Major test 04'}).waitFor();assert.equal(commits.length,1);assert.equal(state.entries.length,1);assert.equal(state.revision,1);
  console.log('PASS mobile examination creation: explicit preview before normalized multi-resource commit');
  await p.getByRole('button',{name:'Edit Major test 04'}).click();await editor.getByLabel('Examination name / reference').fill('Major test 04 revised');await editor.getByLabel('End time').fill('10:30');await p.getByRole('button',{name:'Preview and validate examination'}).click();await p.getByText('Server validation passed',{exact:true}).waitFor();assert.equal(commits.length,1);assert.equal(previews.at(-1).upserts[0].id,exam.id);assert.equal(previews.at(-1).upserts[0].end,'2027-01-04T05:00:00.000Z');await p.getByRole('button',{name:'Apply examination to draft'}).click();await p.getByRole('button',{name:'Edit Major test 04 revised'}).waitFor();assert.equal(state.revision,2);assert.equal(state.entries.length,1);
  await p.locator('select:has(option[value=duties])').selectOption('duties');await p.getByRole('table',{name:'Invigilation schedule'}).waitFor();assert.equal(await p.getByRole('table',{name:'Invigilation schedule'}).locator('tbody tr').count(),2);
  assert.equal(await p.getByRole('table',{name:'Invigilation schedule'}).getByText('Invigilator t1',{exact:true}).count(),1);assert.equal(await p.getByRole('table',{name:'Invigilation schedule'}).getByText('Invigilator t2',{exact:true}).count(),1);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS edit retains identity and current revision; two invigilator duties rendered; no external request or page error');
 }finally{await browser?.close();if(server?.exitCode===null)server.kill();await fs.rm(dir,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
