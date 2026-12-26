/** Real mobile app entry point with strictly mocked, synthetic Supabase data.
 * No network outside local Vite and intercepted fixture.invalid. */
const {test}=require('node:test');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const app=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',api='https://chronoplan-fixture.invalid';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const o=uid(1),account=uid(2),br=uid(3),annex=uid(4),s=uid(5),b1=uid(6),b2=uid(7),b3=uid(8),t1=uid(9),t2=uid(10),ty=uid(11),v=uid(12),week='2027-01-04';
const record=(id,name,code,fields={})=>({id,organization_id:o,name,code,active:true,...fields});
const user={id:account,aud:'authenticated',role:'authenticated',email:'reviewer@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-25T00:00:00Z'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:account,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
const auth={access_token:token,refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const batchFields={strength:20,operating_days:[1,2,3,4,5,6,7],course_id:null,max_daily_classes:5};
const teacherFields={email:null,mobile:null,weekly_offs:[],max_daily_lectures:6,max_weekly_lectures:30,max_daily_minutes:540,max_consecutive:4,min_break_minutes:0,substitute_eligible:true};
const initial={organizations:[{id:o,name:'Fixture academy',slug:'fixture-academy'}],organization_settings:[{organization_id:o,timezone:'Asia/Kolkata',rooms_required:false,branding:{}}],
 branches:[record(br,'Head Office','HO',{open:'08:00:00',close:'20:00:00'}),record(annex,'Annex','AX',{open:'08:00:00',close:'20:00:00'})],
 subjects:[record(s,'Physics','PHY')],batches:[record(b1,'Combined A','A',{...batchFields,branch_id:br}),record(b2,'Combined B','B',{...batchFields,branch_id:br}),record(b3,'Other branch batch','AX-B',{...batchFields,branch_id:annex})],
 teachers:[record(t1,'Eligible teacher','T1',teacherFields),record(t2,'Unqualified teacher','T2',teacherFields)],teacher_subjects:[{organization_id:o,teacher_id:t1,subject_id:s}],
 teacher_batches:[{organization_id:o,teacher_id:t1,batch_id:b1},{organization_id:o,teacher_id:t1,batch_id:b2},{organization_id:o,teacher_id:t2,batch_id:b1}],
 teacher_branches:[{organization_id:o,teacher_id:t1,branch_id:br},{organization_id:o,teacher_id:t2,branch_id:br}],batch_subjects:[{organization_id:o,batch_id:b1,subject_id:s}],
 session_types:[record(ty,'Regular lecture','LEC',{color:'#4F46E5',teacher_required:true,room_required:false,batch_required:true,blocks_resources:true,counts_workload:true,student_visible:true})],
 schedule_versions:[{id:v,organization_id:o,week_start:week,state:'draft',revision:0}],schedule_entries:[],schedule_entry_batches:[],schedule_entry_teachers:[],schedule_entry_rooms:[]};
async function fixture(browser,role,width){
 const fixture=structuredClone(initial),calls=[],errors=[],blocked=[];
 const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile','access-control-expose-headers':'content-range'};
 let saveAttempt=0;
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());if(u.origin===app)return r.continue();if(u.origin!==api){blocked.push(u.origin);return r.abort()}
  const path=u.pathname,b=req.postDataJSON()||{};const json=(value,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
  if(req.method()==='OPTIONS')return json({});
  if(path==='/auth/v1/token')return json(auth);if(path==='/auth/v1/user')return json(user);
  if(path==='/rest/v1/rpc/cp_member_role')return json(role);
  if(path==='/rest/v1/rpc/cp_get_branding')return json({});
  if(path==='/rest/v1/rpc/cp_draft_history_state')return json({revision:fixture.schedule_versions[0].revision,canUndo:false,canRedo:false});
  if(path.startsWith('/functions/v1/'))return json([]);
  if(path==='/rest/v1/rpc/cp_v8_assign_batch_subject'){
   calls.push({name:'link',b});assert.equal(role,'owner');assert.deepEqual(b,{o,br,s,batch_ids:[b2]});
   fixture.batch_subjects.push({organization_id:o,batch_id:b2,subject_id:s});return json({added:1,requested:1});
  }
  if(path==='/rest/v1/rpc/cp_save_entry'){
   calls.push({name:'save',b});assert.equal(role,'owner');assert.equal(b.o,o);assert.equal(b.v,v);assert.equal(b.expected,0);assert.deepEqual([...b.e.batchIds].sort(),[b1,b2]);assert.deepEqual(b.e.teacherIds,[t1]);assert.deepEqual(b.e.roomIds,[]);
   if(++saveAttempt===1)return json({message:'BATCH_SUBJECT: Subject is not assigned to this batch'},400);
   fixture.schedule_versions[0].revision=1;fixture.schedule_entries.push({id:b.e.id,organization_id:o,version_id:v,branch_id:br,subject_id:s,type_id:ty,title:b.e.title,locked:b.e.locked,status:b.e.status,starts_at:b.e.start,ends_at:b.e.end});fixture.schedule_entry_batches.push(...b.e.batchIds.map(batch_id=>({organization_id:o,entry_id:b.e.id,batch_id})));fixture.schedule_entry_teachers.push({organization_id:o,entry_id:b.e.id,teacher_id:t1});return json(1);
  }
  if(path.startsWith('/rest/v1/')&&!path.includes('/rpc/')&&req.method()==='GET')return json(fixture[path.split('/').at(-1)]||[]);
  blocked.push(path);return json({message:'Unexpected request'},404);
 });
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(20000);
 await p.goto(app);await p.getByRole('heading',{name:'Welcome back'}).waitFor();
 await p.getByLabel('Email address').fill(user.email);await p.locator('input[type=password]').fill('fictional-password');await p.getByRole('button',{name:'Sign in',exact:true}).click();await p.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 const nav=width<600?p.getByRole('navigation',{name:'Mobile navigation'}):p.getByRole('navigation',{name:'Workspace navigation'});
 await nav.getByRole('button',{name:'Timetable Studio',exact:true}).click();await p.getByRole('heading',{name:'Timetable Studio'}).waitFor();
 await p.getByRole('button',{name:'New session',exact:true}).click();const editor=p.getByRole('dialog',{name:'Session details editor'});await editor.waitFor();
 await editor.getByLabel('Title',{exact:true}).fill('Combined Physics fixture');await editor.getByLabel('Subject',{exact:true}).selectOption(s);await editor.getByLabel('Combined A',{exact:true}).check();await editor.getByLabel('Combined B',{exact:true}).check();
 return {ctx,p,editor,fixture,calls,errors,blocked};
}
test('mobile session eligibility: explicit selected subject links, teacher checks, inline server rejection; operator cannot alter master links',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const {ctx,p,editor,fixture:data,calls,errors,blocked}=await fixture(browser,'owner',390);
  const save=editor.getByRole('button',{name:'Save session',exact:true});assert.equal(await save.isDisabled(),true);
  const missing=editor.getByRole('region',{name:'Missing subject assignments'});assert.match(await missing.innerText(),/Physics is not assigned to Combined B/);assert.equal(await editor.getByLabel('Other branch batch',{exact:true}).count(),0);
  await editor.getByRole('button',{name:'See 1 ineligible teachers and reasons'}).click();
  assert.equal(await editor.getByLabel('Unqualified teacher',{exact:true}).isDisabled(),true);assert.match(await editor.locator('#Teachers-reason-'+t2).innerText(),/Subject not eligible.*Batch eligibility missing/);
  await editor.getByRole('button',{name:'Review adding subject links'}).click();assert.equal(await editor.getByRole('button',{name:'Confirm subject links'}).isDisabled(),true);
  await editor.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(calls.length,0);
  await editor.getByRole('button',{name:'Review adding subject links'}).click();await editor.getByLabel('I confirm this subject is taught to every listed batch.').check();
  await editor.getByRole('button',{name:'Confirm subject links'}).click();await editor.getByText('Subject links were saved.',{exact:false}).waitFor();assert.equal(calls.filter(x=>x.name==='link').length,1);assert.equal(data.batch_subjects.length,2);assert.equal(data.schedule_entries.length,0);
  await editor.getByLabel('Eligible teacher',{exact:true}).check();assert.equal(await save.isEnabled(),true);
  await save.click();await editor.getByRole('alert').filter({hasText:'A selected batch does not have this subject assigned.'}).waitFor();assert.equal(data.schedule_entries.length,0);
  await editor.getByRole('button',{name:'Refresh eligibility data'}).click();await save.click();
  await p.getByRole('button',{name:/Combined Physics fixture/}).first().waitFor();assert.equal(data.schedule_entries.length,1);assert.equal(calls.filter(x=>x.name==='save').length,2);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);await ctx.close();
  const op=await fixture(browser,'operator',360);
  await op.editor.getByText(/Ask an owner or academic manager to confirm/).waitFor();
  assert.equal(await op.editor.getByRole('button',{name:'Review adding subject links'}).count(),0);
  assert.equal(await op.editor.getByRole('button',{name:'Save session',exact:true}).isDisabled(),true);assert.equal(op.calls.length,0);
  const overflow=await op.p.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:document.documentElement.clientWidth}));assert.ok(overflow.scroll<=overflow.width+2,JSON.stringify(overflow));
  assert.deepEqual(op.errors,[]);assert.deepEqual(op.blocked,[]);await op.ctx.close();
 }finally{await browser.close()}
});
