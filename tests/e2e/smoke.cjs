/* Browser smoke of the actual production build without credentials. No live Supabase calls. */
const {test, before, after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.CHRONOPLAN_TEST_URL||'http://127.0.0.1:4173';
let browser;
before(async ()=>{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
});
after(async ()=>{await browser?.close()});

async function open(viewport,path='/'){
 const ctx=await browser.newContext({viewport});
 // Prevent real backend/internet ingress for this no-credentials fixture.
 await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const res=await page.goto(base+path);
 assert.ok(res&&res.ok(),'UI must resolve through actual HTTP entry');
 return {ctx,page,errors};
}
for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
 test(name+' missing configuration has actionable screen and no crash',async()=>{
  const {ctx,page,errors}=await open(viewport);
  try{
   await page.getByRole('heading',{name:'Connect your database'}).waitFor();
   assert.ok(await page.getByText('Never put a service-role key in the browser.').isVisible());
   assert.ok((await page.title()).includes('ChronoPlan'));
   assert.equal(await page.locator('input[type=password]').count(),0,'credentials cannot be submitted against an unconfigured backend');
   if(name==='mobile')assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'mobile body must not overflow horizontally');
   assert.deepEqual(errors,[], 'no uncaught browser errors');
  } finally {await ctx.close()}
 });
}
test('deep public-route refresh resolves static SPA without uncaught error',async()=>{
 const {ctx,page,errors}=await open({width:400,height:800},'/schedule/test-organisation/test-token');
 try {
  await page.getByRole('heading',{name:'Connect your database'}).waitFor();
  assert.deepEqual(errors,[]);
  // No fake published class or contact data should be shown when backend is missing.
  assert.equal(await page.locator('.session').count(),0);
 } finally {await ctx.close()}
});
