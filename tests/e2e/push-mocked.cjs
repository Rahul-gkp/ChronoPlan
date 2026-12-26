/* Actual Chromium UI with an entirely fictional auth/backend and browser push
 * adapter. No real permission prompts, subscriptions, notifications or sends. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',api='https://chronoplan-fixture.invalid';
const org={id:'00000000-0000-4000-8000-000000000001',name:'Fixture Academy',slug:'fixture-academy'};
const user={id:'00000000-0000-4000-8000-000000000002',aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-21T00:00:00Z'};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const session={access_token:enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:user.id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture',refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const point=Buffer.alloc(65,1);point[0]=4;const key=point.toString('base64url'),endpoint='https://fcm.googleapis.com/fcm/send/fictional';
async function setup(browser,{supported=true,permissionResult='granted',configured=true,width=390}={}){
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
 const counts={subscribe:0,unsubscribe:0,detach:0},errors=[],mutations=[];
 let enabled=false,leadMinutes=15,activeKey=key;
 await ctx.addInitScript(({supported,permissionResult,endpoint})=>{
  const local={permission:'default',prompts:0,subscribes:0,unsubscribes:0};window.__fixturePush=local;
  let sub=null;
  class FixtureNotification {static get permission(){return local.permission}static async requestPermission(){local.prompts++;local.permission=permissionResult;return local.permission}}
  Object.defineProperty(window,'Notification',{configurable:true,value:supported?FixtureNotification:undefined});
  Object.defineProperty(window,'PushManager',{configurable:true,value:supported?function(){}:undefined});
  const registration={scope:window.location.origin+'/',active:{postMessage(_msg,ports){ports[0].postMessage({webPush:true})}},waiting:null,pushManager:{
   async getSubscription(){return sub},
   async subscribe(options){local.subscribes++;sub={endpoint,options:{applicationServerKey:options.applicationServerKey.buffer},toJSON(){return {endpoint,keys:{p256dh:'fictional-public',auth:'fictional-auth'}}},async unsubscribe(){local.unsubscribes++;sub=null;return true}};return sub}
  }};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{getRegistration:async()=>registration,ready:Promise.resolve(registration)}});
 },{supported,permissionResult,endpoint});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile'};
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin===origin)return r.continue();
  if(u.origin!==api)return r.abort();
  if(req.method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
  const body=req.postDataJSON()||{},path=u.pathname,json=(x,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(x)});
  const deviceStatus=()=>({enabled,eligible:true,deviceLinked:enabled,deviceCount:enabled?1:0,leadMinutes});
  try{
   if(path==='/auth/v1/token')return json(session);
   if(path==='/auth/v1/user')return json(user);
   if(path==='/auth/v1/logout')return r.fulfill({status:204,headers:cors});
   if(path==='/rest/v1/organizations')return json([org]);
   if(path==='/rest/v1/rpc/cp_member_role'){assert.equal(body.o,org.id);return json('teacher')}
   if(path==='/rest/v1/rpc/cp_get_branding'){assert.equal(body.o,org.id);return json({})}
   if(path==='/rest/v1/notifications'){assert.equal(u.searchParams.get('organization_id'),'eq.'+org.id);return json([])}
   if(path==='/functions/v1/push-config')return json({configured,publicKey:configured?activeKey:null,state:configured?'ready':'disabled'});
   if(path==='/rest/v1/rpc/cp_push_status'){assert.equal(body.o,org.id);assert.ok(body.endpoint===null||body.endpoint===endpoint);return json(deviceStatus())}
   if(path==='/rest/v1/rpc/cp_push_subscribe'){assert.deepEqual({...body,minutes:undefined},{o:org.id,endpoint,p256dh:'fictional-public',auth_key:'fictional-auth',minutes:undefined});assert.ok(Number.isInteger(body.minutes)&&body.minutes>=5&&body.minutes<=60);counts.subscribe++;mutations.push('subscribe');enabled=true;leadMinutes=body.minutes;return json(deviceStatus())}
   if(path==='/rest/v1/rpc/cp_push_unsubscribe'){assert.equal(body.o,org.id);assert.equal(body.endpoint,endpoint);counts.unsubscribe++;mutations.push('unsubscribe');enabled=false;return json(deviceStatus())}
   if(path==='/rest/v1/rpc/cp_push_detach_device'){assert.equal(body.endpoint,endpoint);counts.detach++;mutations.push('detach');const prev=enabled;enabled=false;return json(prev)}
   throw Error('Unexpected fixture route '+path);
  }catch(e){errors.push(String(e));return json({message:'Fixture assertion failed'},500);}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(origin+'/#notifications');
 await page.getByRole('heading',{name:'Welcome back'}).waitFor();
 await page.getByLabel('Email address').fill(user.email);await page.locator('input[type=password]').fill('fictional-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:'Notifications',exact:true}).waitFor();await page.getByRole('region',{name:'Web push reminder settings'}).waitFor();await page.getByRole('button',{name:'Refresh device status'}).waitFor();
 const panel=page.getByRole('region',{name:'Web push reminder settings'});
 await page.waitForFunction(()=>!document.querySelector('.push-device-panel button:last-child')?.disabled);
 return {ctx,page,panel,counts,errors,mutations,rotateKey:()=>{const rotated=Buffer.from(point);rotated[1]^=1;activeKey=rotated.toString('base64url')},local:()=>page.evaluate(()=>({...window.__fixturePush}))};
}
async function launch(){return chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']})}
test('unsupported and unconfigured push settings do not prompt or make mutations',async()=>{
 const browser=await launch();try{
  for(const opts of [{supported:false},{configured:false}]){
   const f=await setup(browser,opts);
   assert.equal(await f.panel.getByRole('button',{name:'Enable class reminders'}).isDisabled(),true);
   assert.equal((await f.local()).prompts,0);assert.deepEqual(f.mutations,[]);assert.deepEqual(f.errors,[]);
   assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));await f.ctx.close();
  }
 }finally{await browser.close()}
});
test('denied notification permission is reported without subscribing',async()=>{
 const browser=await launch();try{
  const f=await setup(browser,{permissionResult:'denied'});
  await f.panel.getByRole('button',{name:'Enable class reminders'}).click();
  await f.panel.getByText(/Notifications are blocked/).first().waitFor();
  assert.equal((await f.local()).prompts,1);assert.equal((await f.local()).subscribes,0);assert.deepEqual(f.mutations,[]);assert.deepEqual(f.errors,[]);
  await f.ctx.close();
 }finally{await browser.close()}
});
test('explicit enable, lead update, device disable and sign-out detach with synthetic push',async()=>{
 const browser=await launch();try{
  const f=await setup(browser,{width:360});
  assert.equal((await f.local()).prompts,0);
  await f.panel.getByRole('button',{name:'Enable class reminders'}).click();
  await f.panel.getByText('Linked on this device',{exact:true}).waitFor();
  await f.panel.getByLabel('Reminder lead minutes').fill('30');
  await f.panel.getByRole('button',{name:'Save reminder time'}).click();
  await f.panel.getByText('Reminder time was saved for this browser.').waitFor();
  assert.equal((await f.local()).prompts,1);assert.equal((await f.local()).subscribes,1);assert.equal(f.counts.subscribe,2);
  await f.panel.getByRole('button',{name:'Disable for this workspace'}).click();
  await f.panel.getByText('Not enabled',{exact:true}).waitFor();
  assert.equal((await f.local()).unsubscribes,1);assert.equal(f.counts.unsubscribe,1);
  await f.panel.getByRole('button',{name:'Enable class reminders'}).click();
  await f.panel.getByText('Linked on this device',{exact:true}).waitFor();
  assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  await f.page.getByRole('button',{name:'More',exact:true}).click();
  await f.page.getByRole('button',{name:'Sign out',exact:true}).click();
  await f.page.getByRole('heading',{name:'Welcome back'}).waitFor();
  assert.equal(f.counts.detach,1);assert.equal((await f.local()).unsubscribes,2);assert.deepEqual(f.errors,[]);
  await f.ctx.close();
 }finally{await browser.close()}
});

test('key rotation is diagnosed before prompting; local device can revoke and re-enrol',async()=>{
 const browser=await launch();try{
  const f=await setup(browser,{width:360});
  await f.panel.getByRole('button',{name:'Enable class reminders'}).click();
  await f.panel.getByText('Linked on this device',{exact:true}).waitFor();
  f.rotateKey();await f.panel.getByRole('button',{name:'Refresh device status'}).click();
  await f.panel.getByText('Key changed',{exact:true}).waitFor();
  await f.panel.getByLabel('Reminder lead minutes').fill('30');
  assert.equal(await f.panel.getByRole('button',{name:'Save reminder time'}).isDisabled(),true);
  assert.equal(f.counts.subscribe,1);assert.equal((await f.local()).prompts,1);
  await f.panel.getByRole('button',{name:'Disable for this workspace'}).click();
  await f.panel.getByText('Not enabled',{exact:true}).waitFor();
  await f.panel.getByRole('button',{name:'Enable class reminders'}).click();
  await f.panel.getByText('Linked on this device',{exact:true}).waitFor();
  assert.equal(f.counts.unsubscribe,1);assert.equal(f.counts.subscribe,2);
  assert.equal((await f.local()).prompts,1);assert.deepEqual(f.errors,[]);
  await f.ctx.close();
 }finally{await browser.close()}
});
