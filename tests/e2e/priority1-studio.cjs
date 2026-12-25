/* Isolated 360/390px Studio browser test. Vite runs synthetic data only;
 * all network requests outside the local fixture origin are aborted. */
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const web=path.resolve(__dirname,'../../apps/web');
const port=Number(process.env.CHRONOPLAN_PRIORITY1_UI_PORT||4381);
const fixtureMain="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport Studio from '__WEB__/src/Studio.tsx';\nimport '__WEB__/src/styles.css';\nconst teacher={id:'t',name:'Fixture teacher',code:'F',active:true,subjectIds:['s'],batchIds:['b'],branchIds:['br'],weeklyOffs:[],maxDailyLectures:8,maxWeeklyLectures:20,maxDailyMinutes:480,maxConsecutive:6,minBreakMinutes:0,substituteEligible:true,aliases:[]};\nconst m={timezone:'Asia/Kolkata',branches:[{id:'br',name:'HQ',code:'HO',active:true,open:'08:00',close:'20:00'}],subjects:[{id:'s',name:'Physics',code:'PHY',active:true}],courses:[],teachers:[teacher],batches:[{id:'b',name:'Fixture batch',code:'F1',active:true,branchId:'br',courseId:null,strength:20,subjectIds:['s'],operatingDays:[1,2,3,4,5,6,7],maxDailyClasses:8}],rooms:[{id:'r',name:'Room 1',code:'R1',active:true,branchId:'br',capacity:30,equipment:[]}],slots:[],availability:[],travel:[],requirements:[],sessionTypes:[{id:'l',name:'Lecture',code:'L',color:'#4f46e5',teacherRequired:true,roomRequired:true,batchRequired:true,blocksResources:true,countsWorkload:true,studentVisible:true}],blockedEvents:[],roomsRequired:true};\nconst e={id:'one',branchId:'br',subjectId:'s',batchIds:['b'],teacherIds:['t'],roomIds:['r'],typeId:'l',title:'Touch Physics',locked:false,status:'scheduled',start:'2027-01-04T02:30:00Z',end:'2027-01-04T03:30:00Z'};\nconst initial={id:'v',weekStart:'2027-01-04',state:'draft',revision:0,entries:[e,{...e,id:'two',title:'Second Physics',start:'2027-01-04T04:30:00Z',end:'2027-01-04T05:30:00Z'}]};\nfunction App(){const [v,setV]=useState(initial),[notice,setNotice]=useState('');return <main style={{padding:10}}><Studio o=\"org\" m={m as any} versions={[v] as any} refresh={async()=>setV(await (await fetch('https://chronoplan-fixture.invalid/fixture')).json())} report={setNotice} role=\"owner\"/><div role=\"status\">{notice}</div></main>}\ncreateRoot(document.getElementById('root')!).render(<App/>)\n";
async function run(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chronoplan-priority1-ui-'));
 let server;
 try{
  await fs.symlink(path.join(web,'node_modules'),path.join(dir,'node_modules'),'junction');
  await fs.writeFile(path.join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
  const webImport=web.replaceAll('\\','/');
  await fs.writeFile(path.join(dir,'main.tsx'),fixtureMain.replaceAll('__WEB__',webImport));
  await fs.writeFile(path.join(dir,'vite.config.mjs'),`import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';export default defineConfig({plugins:[react()],server:{host:'127.0.0.1',port:${port},strictPort:true,fs:{allow:[${JSON.stringify(web)},${JSON.stringify(dir)}]}}});`);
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
const initialEntry={id:'one',branchId:'br',subjectId:'s',batchIds:['b'],teacherIds:['t'],roomIds:['r'],typeId:'l',title:'Touch Physics',locked:false,status:'scheduled',start:'2027-01-04T02:30:00Z',end:'2027-01-04T03:30:00Z'};
const initial={id:'v',weekStart:'2027-01-04',state:'draft',revision:0,entries:[initialEntry,{...initialEntry,id:'two',title:'Second Physics',start:'2027-01-04T04:30:00Z',end:'2027-01-04T05:30:00Z'}]};
async function fixture(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:820},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});
 let state=structuredClone(initial),past=[],future=[],previews=[],commits=[],errors=[];
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version'};
 await ctx.route('**/*',async r=>{
  let url=new URL(r.request().url());if(url.origin===base)return r.continue();if(url.origin!==origin)return r.abort();
  if(r.request().method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
  const json=(value)=>r.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
  let body=r.request().postDataJSON()||{};
  const path=url.pathname;
  if(path==='/fixture')return json(state);
  if(path.endsWith('/cp_draft_history_state'))return json({revision:state.revision,canUndo:past.length>0,canRedo:future.length>0});
  if(path.endsWith('/cp_preview_draft_edit')){assert.equal(body.expected,state.revision);previews.push(body);return json({valid:true,conflicts:[]})}
  if(path.endsWith('/cp_edit_draft')){
   assert.equal(body.expected,state.revision);commits.push(body);past.push(structuredClone(state.entries));future=[];
   const map=new Map(state.entries.filter(e=>!body.delete_ids.includes(e.id)).map(e=>[e.id,e]));for(const item of body.upserts)map.set(item.id,item);state={...state,revision:state.revision+1,entries:[...map.values()]};return json(state.revision)
  }
  if(path.endsWith('/cp_undo_draft')){assert.equal(body.expected,state.revision);future.push(structuredClone(state.entries));state={...state,revision:state.revision+1,entries:past.pop()};return json(state.revision)}
  if(path.endsWith('/cp_redo_draft')){assert.equal(body.expected,state.revision);past.push(structuredClone(state.entries));state={...state,revision:state.revision+1,entries:future.pop()};return json(state.revision)}
  if(path.endsWith('/scheduler-proxy'))return json([]);
  console.error('unexpected mock request',path);return r.fulfill({status:404,headers:cors,body:'{}'});
 });
 const page=await ctx.newPage();page.on('pageerror',x=>errors.push(String(x)));await page.goto(base);await page.getByText('Touch Physics',{exact:true}).first().waitFor();
 const overflow=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(overflow.scroll<=overflow.width+1,JSON.stringify(overflow));
 return {ctx,page,state:()=>state,previews,commits,errors};
}
async function touchDrag(page,button,dy){
 await button.scrollIntoViewIfNeeded();const r=await button.boundingBox();const x=r.x+r.width/2,y=r.y+r.height/2;
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
 for(let i=1;i<=4;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+dy*i/4,id:1}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await cdp.detach();
}
async function verify(){
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const a=await fixture(browser,360);const p=a.page;
  await p.getByRole('button',{name:'Arrange',exact:true}).click();
  await touchDrag(p,p.getByRole('button',{name:'Move Touch Physics',exact:true}),28);
  await p.getByRole('heading',{name:'Review moved session'}).waitFor({timeout:6000});
  assert.equal(a.commits.length,0);await p.getByRole('button',{name:'Preview and validate',exact:true}).click();
  await p.getByRole('button',{name:'Apply 1 change to draft'}).click();
  assert.equal(a.commits.length,1);assert.equal(Date.parse(a.state().entries.find(x=>x.id==='one').start),Date.parse('2027-01-04T02:40Z'));
  await p.getByRole('button',{name:'Undo draft edit'}).click();await p.waitForFunction(()=>document.body.innerText.includes('Last draft edit undone.'));
  assert.equal(Date.parse(a.state().entries.find(x=>x.id==='one').start),Date.parse(initialEntry.start));
  await touchDrag(p,p.getByRole('button',{name:'Resize Touch Physics',exact:true}),42);
  await p.getByRole('heading',{name:'Review resized session'}).waitFor({timeout:6000});assert.equal(a.commits.length,1);
  await p.getByRole('button',{name:'Preview and validate',exact:true}).click();await p.getByRole('button',{name:'Apply 1 change to draft'}).click();
  assert.equal(Date.parse(a.state().entries.find(x=>x.id==='one').end),Date.parse('2027-01-04T03:45Z'));
  assert.deepEqual(a.errors,[]);console.log('360px actual CDP touch move + resize, explicit preview/apply, undo, no overflow: PASS');
  await a.ctx.close();
  const b=await fixture(browser,390);const q=b.page;
  await q.getByRole('button',{name:'Select sessions',exact:true}).click();await q.getByRole('button',{name:'Select visible',exact:true}).click();
  await q.getByRole('button',{name:'Bulk edit',exact:true}).click();await q.getByLabel('Minutes (±)',{exact:true}).fill('30');
  await q.getByRole('button',{name:'Preview and validate'}).click();await q.getByText('Server validation passed',{exact:true}).waitFor();assert.equal(b.commits.length,0);
  await q.getByRole('button',{name:'Apply 2 changes to draft'}).click();assert.equal(b.commits.length,1);assert.equal(b.commits[0].upserts.length,2);
  await q.getByRole('button',{name:'Undo draft edit'}).click();await q.getByRole('button',{name:'Redo draft edit'}).click();assert.equal(Date.parse(b.state().entries[0].start),Date.parse('2027-01-04T03:00Z'));
  await q.getByRole('button',{name:'Select sessions',exact:true}).click();await q.getByRole('button',{name:'Select visible',exact:true}).click();
  await q.getByRole('button',{name:'Bulk edit',exact:true}).click();await q.getByRole('combobox',{name:'Bulk action'}).selectOption('delete');await q.getByRole('button',{name:'Preview and validate'}).click();
  const apply=q.getByRole('button',{name:'Apply 2 changes to draft'});await q.getByText('Server validation passed',{exact:true}).waitFor();assert.equal(await apply.isDisabled(),true);
  await q.getByRole('checkbox',{name:/I confirm deleting/}).check();assert.equal(await apply.isEnabled(),true);
  await q.getByRole('button',{name:'Close draft change review'}).click();assert.equal(b.state().entries.length,2);
  assert.deepEqual(b.errors,[]);console.log('390px multiple selection + atomic preview/apply + undo/redo + destructive confirmation + no overflow: PASS');
  await b.ctx.close();
 }finally{await browser.close()}
}

run().catch(e=>{console.error(e);process.exitCode=1});
