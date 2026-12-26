/* Actual Chromium tests against fictional isolated transport. No external data or writes. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',api='https://chronoplan-fixture.invalid';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),o=uid(1),b=uid(2),batchId=uid(3),t=uid(4),entryId=uid(5),version=uid(6);
const org={id:o,slug:'fictional-academy',name:'Fictional Academy'},branch={id:b,organization_id:o,name:'Fictional Main Branch',code:'MAIN',active:true,open:'08:00:00',close:'20:00:00'},token='a'.repeat(64),boardToken='b'.repeat(64);
const week='2026-12-21',instant='2026-12-25T03:00:00Z',lesson={id:entryId,title:'Physics class',subject:'Physics',start:'2026-12-25T02:30:00Z',end:'2026-12-25T03:30:00Z',status:'scheduled',teacherNames:['Fictional Teacher'],roomNames:['Room 12'],batchNames:['Fictional Batch'],branch:branch.name,type:'Regular lecture'};
const exam={...lesson,id:uid(7),title:'Major test',subject:'Chemistry',start:'2026-12-25T04:00:00Z',end:'2026-12-25T05:00:00Z',type:'Major test'};
const cancelled={...lesson,id:uid(8),title:'Cancelled lecture',subject:'Mathematics',start:'2026-12-25T06:00:00Z',end:'2026-12-25T07:00:00Z',status:'cancelled'};
const snapshot={organization:org.name,branch:branch.name,timezone:'Asia/Kolkata',weekStart:week,publishedAt:'2026-12-21T02:00:00Z',now:instant,entries:[lesson,exam,cancelled]};
const user={id:t,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-21T00:00:00Z'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:t,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
const session={access_token:jwt,refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const publicPath=origin+'/schedule/'+org.slug+'/'+token+'?week='+week,boardPath=origin+'/board/'+org.slug+'/'+boardToken;
async function context(browser,role,width,shared={enabled:false}){
 const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),errors=[],routes=[];
 await c.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin===origin)return r.continue();if(u.origin!==api)return r.abort();
  const cors={'access-control-allow-origin':'*','access-control-allow-methods':'POST,GET,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile'};
  if(req.method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
  const path=u.pathname,body=req.postDataJSON()||{},json=(x,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(x)});
  routes.push(path);
  try{
   if(role==='guest')assert.ok(['/rest/v1/rpc/cp_public_board','/rest/v1/rpc/cp_public_schedule'].includes(path),'Guest must not read private tables');
   if(role==='teacher'&&path.startsWith('/rest/v1/'))assert.ok(['/rest/v1/organizations','/rest/v1/rpc/cp_member_role','/rest/v1/rpc/cp_get_branding','/rest/v1/rpc/cp_teacher_portal','/rest/v1/rpc/cp_teacher_public_links','/rest/v1/rpc/cp_public_schedule','/rest/v1/rpc/cp_list_notifications'].includes(path),'Teacher only allowed approved portal RPCs');
   if(path==='/auth/v1/token')return json(session);if(path==='/auth/v1/user')return json(user);
   if(path==='/rest/v1/organizations')return json([org]);
   if(path==='/rest/v1/rpc/cp_get_branding'){assert.equal(body.o,o);return json({})}
   if(path==='/rest/v1/rpc/cp_member_role'){assert.equal(body.o,o);return json(role)}
   if(path==='/rest/v1/rpc/cp_teacher_portal'){assert.equal(role,'teacher');assert.equal(body.o,o);const w=body.w||week;return json({teacher:'Fictional Teacher',teacherId:t,weekStart:w,entries:[{id:entryId,title:'Physics class',subject:'Physics',start:w+'T02:30:00Z',end:w+'T03:30:00Z',status:'scheduled',branch:branch.name,batches:['Fictional Batch'],rooms:['Room 12'],actual:'confirmed_completed'}],leaves:[]})}
   if(path==='/rest/v1/rpc/cp_teacher_public_links'){assert.equal(role,'teacher');assert.equal(body.o,o);return json([{batchId,batchName:'Fictional Batch',branchName:branch.name,slug:org.slug,token,weekStart:week,publishedAt:snapshot.publishedAt}])}
   if(path==='/rest/v1/rpc/cp_list_board_links'){assert.equal(role,'owner');assert.equal(body.o,o);return json(shared.enabled?[{branchId:b,token:boardToken,enabled:true}]:[])}
   if(path==='/rest/v1/rpc/cp_set_board_link'){assert.equal(role,'owner');assert.equal(body.o,o);assert.equal(body.b,b);shared.enabled=body.enabled;return json(shared.enabled?boardToken:null)}
   if(path==='/rest/v1/rpc/cp_public_board'){assert.equal(role,'guest');assert.equal(body.slug,org.slug);assert.equal(body.token,boardToken);return json(shared.enabled?snapshot:null)}
   if(path==='/rest/v1/rpc/cp_public_schedule'){assert.equal(body.slug,org.slug);assert.equal(body.token,token);assert.equal(body.w,week);return json({organization:org.name,batch:'Fictional Batch',branch:branch.name,version,weekStart:week,publishedAt:snapshot.publishedAt,entries:[lesson]})}
   if(path==='/rest/v1/branches')return json([branch]);
   if(path==='/rest/v1/organization_settings')return json([{organization_id:o,timezone:'Asia/Kolkata',rooms_required:false,branding:{}}]);
   if(path.startsWith('/rest/v1/')&&req.method()==='GET'&&!path.includes('/rpc/'))return json([]);
   return json([]);
  }catch(e){errors.push(String(e));return json({message:'Fixture assertion failed'},500)}
 });
 const p=await c.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(String(e)));
 return {c,p,errors,routes};
}
async function login(p){await p.goto(origin);await p.getByRole('heading',{name:'Welcome back'}).waitFor();await p.getByLabel('Email address').fill(user.email);await p.locator('input[type=password]').fill('fictional-password');await p.getByRole('button',{name:'Sign in',exact:true}).click()}
async function width(p){const x=await p.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);assert.equal(x[0],x[1])}
const launch=()=>chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
test('linked teacher can browse original published batch link at mobile widths without reading editor data',async()=>{
 const browser=await launch();try{
 const h=await context(browser,'teacher',390);await login(h.p);await h.p.getByRole('heading',{name:'My timetable'}).waitFor();
 await h.p.getByLabel('Selected published week summary').waitFor();
 for(const n of [390,360]){await h.p.setViewportSize({width:n,height:844});await width(h.p);
 await h.p.getByRole('button',{name:'Batch timetables',exact:true}).click();
 const link=h.p.getByRole('link',{name:'Open Fictional Batch published timetable'});await link.waitFor();assert.equal(await link.getAttribute('href'),publicPath);await width(h.p);
 await h.p.getByLabel('Search published batch timetables').fill('unknown');await h.p.getByText('No matching batches.').waitFor();await h.p.getByLabel('Search published batch timetables').fill('');
 await h.p.getByRole('button',{name:'My timetable',exact:true}).last().click();
 }
 const guest=await context(browser,'guest',390);await guest.p.goto(publicPath);await guest.p.getByRole('heading',{name:org.name}).waitFor();await guest.p.getByRole('button',{name:'Week',exact:true}).click();await guest.p.getByText('Fictional Teacher',{exact:false}).first().waitFor();await width(guest.p);
 assert.deepEqual(h.errors,[]);assert.deepEqual(guest.errors,[]);await h.c.close();await guest.c.close();
 }finally{await browser.close()}
});
test('manager enables display; public board shows live, upcoming, exam, cancelled and revokes without private data',async()=>{
 const browser=await launch();try{
 const shared={enabled:false},owner=await context(browser,'owner',1440,shared);await login(owner.p);await owner.p.getByRole('heading',{name:'Overview'}).waitFor();await owner.p.getByRole('button',{name:'Reception board',exact:true}).first().click();await owner.p.getByRole('heading',{name:'Reception board'}).waitFor();
 await owner.p.getByRole('button',{name:'Enable display link'}).click();await owner.p.getByLabel('Reception board link').waitFor();assert.equal(await owner.p.getByLabel('Reception board link').inputValue(),boardPath);
 const kiosk=await context(browser,'guest',1440,shared);await kiosk.p.goto(boardPath);await kiosk.p.getByRole('heading',{name:org.name}).waitFor();await kiosk.p.getByRole('heading',{name:'Scheduled now'}).waitFor();
 for(const title of ['Upcoming today','Examination alerts','Cancelled sessions'])assert.ok(await kiosk.p.getByRole('heading',{name:title}).isVisible());
 assert.ok(await kiosk.p.getByText('Physics',{exact:true}).isVisible());assert.ok(await kiosk.p.getByText('Chemistry',{exact:true}).first().isVisible());assert.ok(await kiosk.p.getByText('Mathematics',{exact:true}).isVisible());
 await width(kiosk.p);await kiosk.p.setViewportSize({width:390,height:844});await width(kiosk.p);await kiosk.p.setViewportSize({width:1440,height:900});
 await kiosk.p.getByRole('button',{name:'Full screen',exact:true}).click();
 await kiosk.p.waitForFunction(()=>!!document.fullscreenElement||document.querySelector('.reception-warning'));
 if(await kiosk.p.evaluate(()=>!!document.fullscreenElement)){await kiosk.p.getByRole('button',{name:'Exit full screen'}).click();await kiosk.p.waitForFunction(()=>!document.fullscreenElement)}
 owner.p.once('dialog',d=>d.accept());await owner.p.getByRole('button',{name:'Disable link'}).click();await owner.p.getByRole('button',{name:'Enable display link'}).waitFor();assert.equal(shared.enabled,false);
 await kiosk.p.getByRole('button',{name:'Refresh',exact:true}).click();await kiosk.p.getByText('This reception board is inactive').waitFor();assert.equal(await kiosk.p.getByText('Physics',{exact:true}).count(),0);
 assert.deepEqual(owner.errors,[]);assert.deepEqual(kiosk.errors,[]);await owner.c.close();await kiosk.c.close();
 }finally{await browser.close()}
});
