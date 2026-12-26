/* Tests a GitHub Pages-style static 404 + nested build. Uses only fictional
 * transport responses and an ephemeral loopback server; never a live API. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const base='/ChronoPlan/';
const fixtureOrigin='https://chronoplan-fixture.invalid';
const slug='fixture-academy',token='a'.repeat(64),boardToken='b'.repeat(64),masterToken='c'.repeat(64),week='2027-01-04';
const dist=path.resolve(process.env.CHRONOPLAN_PAGES_DIST||path.join(__dirname,'../../apps/web/dist'));
const contentTypes={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
test('nested Pages build: 404 restoration, public schedule/board, scoped assets/worker and auth redirects',async()=>{
 let server,browser;
 try{
  const entries=[];
  server=http.createServer(async(req,res)=>{
   const url=new URL(req.url,'http://localhost');entries.push(url.pathname);
   if(!url.pathname.startsWith(base)){res.writeHead(404);return res.end('Outside application')}
   const rel=url.pathname.slice(base.length)||'index.html';
   const candidate=path.resolve(dist,rel);
   if(candidate!==dist&&!candidate.startsWith(dist+path.sep)){res.writeHead(403);return res.end()}
   let file=candidate,status=200;
   try{const st=await fs.stat(file);if(st.isDirectory())file=path.join(file,'index.html');await fs.access(file)}
   catch{file=path.join(dist,'404.html');status=404}
   try{const data=await fs.readFile(file);res.writeHead(status,{'Content-Type':contentTypes[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data)}
   catch{res.writeHead(500);res.end('Missing built asset')}
  });
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
  const origin='http://127.0.0.1:'+server.address().port;
  const root=origin+base,expected=root+'schedule/'+slug+'/'+token+'?week='+week,boardExpected=root+'board/'+slug+'/'+boardToken,masterExpected=root+'master-schedule/'+slug+'/'+masterToken+'?week='+week;
  const CORS={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version'};
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
  let scheduleCalls=0,boardCalls=0,masterCalls=0;let masterEnabled=true;const errors=[],blocked=[],recover=[];
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===origin)return route.continue();
   if(u.origin!==fixtureOrigin){blocked.push('other origin');return route.abort()}
   if(req.method()==='OPTIONS')return route.fulfill({status:200,headers:CORS,body:''});
   const json=(body,status=200)=>route.fulfill({status,headers:{...CORS,'content-type':'application/json'},body:JSON.stringify(body)});
   if(u.pathname==='/rest/v1/rpc/cp_public_schedule'){
    assert.deepEqual(req.postDataJSON(),{slug,token,w:week});scheduleCalls++;
    return json({organization:'Fictional Academy',batch:'Example Batch',branch:'Example Campus',version:'v-fixture',weekStart:week,publishedAt:'2027-01-03T12:00:00Z',entries:[{id:'fixture-entry',title:'Example lesson',start:'2027-01-04T08:00:00+05:30',end:'2027-01-04T09:00:00+05:30',teacherNames:['Fictional Teacher'],subject:'Example Subject',roomNames:[],batchNames:['Example Batch'],branch:'Example Campus',status:'scheduled',type:'Regular lecture'}]});
   }
   if(u.pathname==='/rest/v1/rpc/cp_public_board'){
    assert.deepEqual(req.postDataJSON(),{slug,token:boardToken});boardCalls++;
    return json({organization:'Fictional Academy',branch:'Example Campus',timezone:'Asia/Kolkata',weekStart:week,publishedAt:'2027-01-03T12:00:00Z',now:'2027-01-04T03:00:00Z',entries:[{id:'fixture-entry',title:'Example board lesson',start:'2027-01-04T08:00:00+05:30',end:'2027-01-04T09:00:00+05:30',teacherNames:['Fictional Teacher'],subject:'Example Subject',roomNames:[],batchNames:['Example Batch'],branch:'Example Campus',status:'scheduled',type:'Regular lecture'}]});
   }
   if(u.pathname==='/rest/v1/rpc/cp_public_master_schedule'){
    assert.deepEqual(req.postDataJSON(),{slug,token:masterToken,w:week});masterCalls++;
    if(!masterEnabled)return json(null);
    const e={id:'master-entry',title:'Class',start:'2027-01-04T08:00:00+05:30',end:'2027-01-04T09:00:00+05:30',teacherNames:['Fictional Teacher'],subject:'Master Subject',roomNames:[],batchNames:['Combined A','Combined B'],branch:'Example Campus',status:'scheduled',type:'Regular lecture'};
    return json({organization:'Fictional Academy',timezone:'Asia/Kolkata',version:'v-fixture',weekStart:week,publishedAt:'2027-01-03T12:00:00Z',entries:[e,{...e,id:'master-annex',subject:'Other Subject',batchNames:['Annex Batch'],branch:'Annex'}]});
   }
   if(u.pathname==='/auth/v1/recover'){
    recover.push(u.searchParams.get('redirect_to'));
    return json({});
   }
   blocked.push('unexpected backend route');return json({message:'Unexpected mocked route'},400);
  });
  const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.name));
  const statuses=[];page.on('response',response=>{if(response.url().startsWith(origin))statuses.push([new URL(response.url()).pathname,response.status()])});
  await page.goto(root);
  await page.getByRole('heading',{name:'Welcome back'}).waitFor({timeout:20000});
  // Verify built manifest link/worker installation have the repository prefix.
  const manifest=await page.locator('link[rel=manifest]').getAttribute('href');
  assert.equal(new URL(manifest,root).href,root+'manifest.webmanifest');
  await page.waitForFunction(async ()=>(await navigator.serviceWorker.getRegistration())?.active?.state==='activated',{timeout:20000});
  assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistration()).scope),root);
  const m=await (await fetch(root+'manifest.webmanifest')).json();
  assert.equal(new URL(m.start_url,root+'manifest.webmanifest').href,root);
  assert.equal(new URL(m.scope,root+'manifest.webmanifest').href,root);
  // Real browser exercises a nested auth redirect with mock transport.
  await page.getByRole('button',{name:'Forgot password?'}).click();
  await page.getByLabel('Email address').fill('fixture@example.invalid');
  await page.getByRole('button',{name:'Send reset link'}).click();
  await page.waitForFunction(()=>!document.querySelector('button[disabled]')||document.body.innerText.includes('Check your email'),{timeout:10000});
  for(let i=0;!recover.length&&i<30;i++)await new Promise(r=>setTimeout(r,100));
  assert.deepEqual(recover,[root],'auth redirect must retain repository base path');
  // Simulated GitHub Pages returns 404 for this path; script redirects to
  // root and restores original public route/query before app initialization.
  try{await page.goto(expected,{waitUntil:'domcontentloaded'})}catch(err){if(!String(err).includes('ERR_ABORTED'))throw err}
  await page.getByRole('heading',{name:'Fictional Academy'}).waitFor({timeout:20000});
  await page.getByText('Example Batch',{exact:false}).first().waitFor();
  await page.getByText('Example Subject',{exact:false}).first().waitFor();
  assert.equal(page.url(),expected);
  assert.ok(scheduleCalls>=1);
  assert.ok(statuses.some(([p,s])=>p===new URL(expected).pathname&&s===404),'schedule custom 404 actually exercised');
  try{await page.goto(boardExpected,{waitUntil:'domcontentloaded'})}catch(err){if(!String(err).includes('ERR_ABORTED'))throw err}
  await page.getByRole('heading',{name:'Fictional Academy'}).waitFor({timeout:20000});
  await page.getByRole('heading',{name:'Scheduled now'}).waitFor({timeout:20000});
  await page.getByText('Example Subject',{exact:true}).first().waitFor();
  assert.equal(page.url(),boardExpected);assert.ok(boardCalls>=1);
  assert.ok(statuses.some(([p,s])=>p===new URL(boardExpected).pathname&&s===404),'board custom 404 actually exercised');
  try{await page.goto(masterExpected,{waitUntil:'domcontentloaded'})}catch(err){if(!String(err).includes('ERR_ABORTED'))throw err}
  await page.getByText('Master Subject',{exact:true}).waitFor({timeout:20000});
  await page.getByText('Other Subject',{exact:true}).waitFor();
  assert.equal(page.url(),masterExpected);assert.ok(masterCalls>=1);
  assert.ok(statuses.some(([p,s])=>p===new URL(masterExpected).pathname&&s===404),'master schedule custom 404 actually exercised');
  await page.getByLabel('Filter branches').selectOption('Example Campus');
  assert.equal(await page.getByText('Other Subject',{exact:true}).count(),0);
  await page.getByLabel('Filter batches').selectOption('Combined B');
  assert.equal(await page.getByText('Master Subject',{exact:true}).count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'master schedule fits phone width');
  masterEnabled=false;await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByText(/This master link is inactive/).waitFor();
  assert.equal(await page.getByText('Master Subject',{exact:true}).count(),0);
  assert.ok(entries.some(p=>p.startsWith(base+'assets/')),'nested assets requested');
  assert.ok(!entries.some(p=>p.startsWith('/assets/')),'no root assets requested');
  assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
  await ctx.close();
 }finally{await browser?.close();if(server)await new Promise(r=>server.close(r))}
});
