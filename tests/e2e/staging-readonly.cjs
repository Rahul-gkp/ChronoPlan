/*
 * Opt-in smoke against an already provisioned, disposable ChronoPlan staging app.
 * This script signs in/out of a prepared fictional test account and reads pages.
 * It never signs up, creates an organisation, edits a draft, generates, or publishes.
 * Run only after separately approving provisioned staging access; never point it at production.
 */
const {chromium}=require('playwright');
const e=process.env;
const required=['CHRONOPLAN_STAGING_URL','CHRONOPLAN_STAGING_SUPABASE_URL','CHRONOPLAN_STAGING_EMAIL','CHRONOPLAN_STAGING_PASSWORD','CHRONOPLAN_STAGING_ORG_ID','CHRONOPLAN_STAGING_ROLE'];
let phase='configuration';
function ensure(ok,message){if(!ok)throw Error(message)}
function origin(v){
 const url=new URL(v);
 ensure(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname),'Use HTTPS staging or loopback');
 ensure(!url.username&&!url.password,'Do not pass URL credentials');
 return url.origin;
}
async function run(){
 ensure(e.CHRONOPLAN_STAGING_READONLY==='YES','Set CHRONOPLAN_STAGING_READONLY=YES only for a disposable staging project');
 for(const name of required)ensure(e[name],name+' is required');
 const app=origin(e.CHRONOPLAN_STAGING_URL),supabase=origin(e.CHRONOPLAN_STAGING_SUPABASE_URL);
 const role=e.CHRONOPLAN_STAGING_ROLE;
 ensure(['owner','academic_manager','operator','teacher'].includes(role),'Specify a supported staging role');
 if(role==='teacher')ensure(e.CHRONOPLAN_STAGING_TEACHER_EXPECTED,'Specify the fictional linked teacher name');
 ensure(/^[a-f\d-]{36}$/i.test(e.CHRONOPLAN_STAGING_ORG_ID),'Set the fictional organisation UUID');
 let publicUrl;
 if(e.CHRONOPLAN_STAGING_PUBLIC_URL){
  publicUrl=new URL(e.CHRONOPLAN_STAGING_PUBLIC_URL);
  ensure(publicUrl.origin===app&&/^\/schedule\/[^/]+\/[^/]+\/?$/.test(publicUrl.pathname),'Public link must refer to the staging app');
  ensure(e.CHRONOPLAN_STAGING_PUBLIC_EXPECTED,'Provide an expected fictional published name or subject');
 }
 const proxy=e.CHRONOPLAN_BROWSER_USE_ENV_PROXY==='YES'?new URL(e.HTTPS_PROXY||e.https_proxy):null;
 if(proxy)ensure(['http:','https:','socks5:'].includes(proxy.protocol),'Unsupported configured browser proxy');
 const browser=await chromium.launch({headless:true,...(e.CHROMIUM_PATH?{executablePath:e.CHROMIUM_PATH}:{}),...(proxy?{proxy:{server:proxy.origin,bypass:'127.0.0.1,localhost',...(proxy.username?{username:decodeURIComponent(proxy.username),password:decodeURIComponent(proxy.password)}:{})}}:{}),args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  const policyFailures=[],errors=[];
  await ctx.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());if(![app,supabase].includes(url.origin)){policyFailures.push('unexpected origin');return r.abort()}
   if(url.origin===supabase&&req.method()!=='OPTIONS'&&req.method()!=='GET'){
    // Supabase read RPCs use POST; permit only this explicit list and auth session traffic.
    const allowed=['/auth/v1/token','/auth/v1/logout','/rest/v1/rpc/cp_member_role','/rest/v1/rpc/cp_get_branding','/rest/v1/rpc/cp_teacher_portal','/rest/v1/rpc/cp_teacher_schedule'];
    if(!allowed.includes(url.pathname)){policyFailures.push('unexpected mutation or RPC');return r.abort()}
   }
   if(url.origin===app&&!['GET','HEAD','OPTIONS'].includes(req.method())){policyFailures.push('unexpected app mutation');return r.abort()}
   return r.continue();
  });
  const page=await ctx.newPage();page.on('pageerror',()=>errors.push('uncaught render error'));
  phase='open configured staging login';await page.goto(app);
  await page.getByRole('heading',{name:'Welcome back'}).waitFor({timeout:30000});
  phase='sign in fictional staging account';
  await page.getByLabel('Email address').fill(e.CHRONOPLAN_STAGING_EMAIL);
  await page.locator('input[type=password]').fill(e.CHRONOPLAN_STAGING_PASSWORD);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  phase='verify intended organisation';
  const selector=page.getByLabel('Current organisation');await selector.waitFor({timeout:30000});
  await selector.selectOption(e.CHRONOPLAN_STAGING_ORG_ID);
  await page.locator('.account small').filter({hasText:role.replaceAll('_',' ')}).waitFor({timeout:30000});
  ensure((await page.locator('.account small').innerText()).trim().toLowerCase()===role.replaceAll('_',' '),'Actual role differs from requested test role');
  if(role==='teacher'){
   phase='verify linked teacher portal';
   await page.getByRole('heading',{name:'My timetable'}).waitFor();
   if(e.CHRONOPLAN_STAGING_TEACHER_EXPECTED)await page.getByText(e.CHRONOPLAN_STAGING_TEACHER_EXPECTED,{exact:false}).first().waitFor();
   if(e.CHRONOPLAN_STAGING_WEEK){
    ensure(/^\d{4}-\d{2}-\d{2}$/.test(e.CHRONOPLAN_STAGING_WEEK),'Invalid fictional week');
    await page.getByLabel('Week start',{exact:true}).fill(e.CHRONOPLAN_STAGING_WEEK);
    if(e.CHRONOPLAN_STAGING_TEACHER_SESSION_EXPECTED)await page.locator('.week-grid').getByText(e.CHRONOPLAN_STAGING_TEACHER_SESSION_EXPECTED,{exact:false}).first().waitFor({timeout:30000});
   }
   ensure(await page.getByRole('button',{name:'Timetable Studio',exact:true}).count()===0,'Teacher editor navigation must be absent');
  }else{
   phase='verify workspace and studio';
   await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
   await page.getByRole('button',{name:'Timetable Studio',exact:true}).first().click();
   await page.getByRole('heading',{name:'Timetable Studio'}).waitFor();
   if(e.CHRONOPLAN_STAGING_VERSION_ID)await page.getByLabel('Version',{exact:true}).selectOption(e.CHRONOPLAN_STAGING_VERSION_ID);
   if(role==='operator')ensure(await page.getByRole('button',{name:'Members & roles',exact:true}).count()===0,'Operator owner navigation must be absent');
  }
  phase='sign out fictional test account';
  await page.getByRole('button',{name:'Sign out',exact:true}).first().click();
  await page.getByRole('heading',{name:'Welcome back'}).waitFor();
  ensure(!errors.length,'Uncaught frontend error');ensure(!policyFailures.length,'Unexpected network action blocked');
  await ctx.close();

  if(publicUrl){
   phase='open published timetable as signed-out guest';
   const guest=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
   const failures=[];
   await guest.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.origin===app&&['GET','HEAD','OPTIONS'].includes(req.method()))return r.continue();
    if(u.origin===supabase&&req.method()==='OPTIONS')return r.continue();
    if(u.origin===supabase&&u.pathname==='/rest/v1/rpc/cp_public_schedule'&&req.method()==='POST')return r.continue();
    failures.push('unexpected guest request');return r.abort()
   });
   const publicPage=await guest.newPage();publicPage.on('pageerror',()=>failures.push('guest render error'));
   await publicPage.goto(publicUrl.href);
   await publicPage.getByText(e.CHRONOPLAN_STAGING_PUBLIC_EXPECTED,{exact:false}).first().waitFor({timeout:30000});
   if(e.CHRONOPLAN_STAGING_FORBIDDEN_SENTINEL)ensure(!(await publicPage.locator('body').innerText()).includes(e.CHRONOPLAN_STAGING_FORBIDDEN_SENTINEL),'A private-data sentinel appeared on the public page');
   ensure(!failures.length,'Unexpected guest request blocked or render error');
   await guest.close();
  }
  console.log('PASS: configured staging sign-in, scoped role/navigation, and optional published guest route. No timetable writes attempted.');
 }finally{await browser.close()}
}
run().catch(()=>{console.error('FAIL: '+phase+'. Check the staging URL, account role, configuration and fixture records locally. Credentials, account IDs, tokens and private data are not printed.');process.exitCode=1});
