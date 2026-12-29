/* Real bundled browser workflow. No live database, service, or account. */
const {test}=require('node:test'); const assert=require('node:assert/strict'); const {chromium}=require('playwright');
const base=process.env.CHRONOPLAN_TEST_URL||'http://127.0.0.1:4173';
for(const [name,width] of [['desktop',1440],['mobile',390]])test('V9 isolated lab '+name,async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{const ctx=await b.newContext({viewport:{width,height:900},acceptDownloads:true,serviceWorkers:'block'});const external=[],errors=[];
 await ctx.route('**/*',r=>{if(r.request().url().startsWith(base))return r.continue();external.push(r.request().url());return r.abort()});
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());
 await p.goto(base);await p.getByRole('link',{name:'Try Test Timetable Lab'}).click();await p.getByRole('heading',{name:'Test Timetable Lab',exact:true}).waitFor();
 await p.getByLabel('From',{exact:true}).fill('2027-01-04');await p.getByLabel('To',{exact:true}).fill('2027-01-10');await p.getByRole('button',{name:'Generate Test Timetable',exact:true}).click();
 await p.getByText('Generated 60 / 60 fictional lectures.',{exact:false}).waitFor();assert.equal(await p.locator('.lab-page section:last-child tbody tr').count(),60);
 assert.ok(await p.getByText('Validated for teacher, batch and room overlap',{exact:false}).isVisible());assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.equal(await p.getByRole('button',{name:/publish/i}).count(),0);const dl=p.waitForEvent('download');await p.getByRole('button',{name:'Download TEST CSV'}).click();assert.match((await dl).suggestedFilename(),/TEST-ONLY/);
 await p.getByRole('button',{name:'Regenerate (new seed)'}).click();await p.getByText('Generated 60 / 60 fictional lectures.',{exact:false}).waitFor();
 await p.getByRole('button',{name:'Clear test draft'}).click();await p.getByText('Test draft cleared.',{exact:true}).waitFor();assert.equal(await p.locator('.lab-page section:last-child tbody tr').count(),0);
 await p.getByRole('button',{name:'← Return to ChronoPlan'}).click();await p.getByRole('heading',{name:'Connect your database'}).waitFor();assert.deepEqual(external,[]);assert.deepEqual(errors,[]);await ctx.close();
 }finally{await b.close()}
});
