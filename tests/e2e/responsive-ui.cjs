/* Isolated visual fixture. No real data or service request is used. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',mockOrigin='https://chronoplan-fixture.invalid';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const dayNow=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); const nowDay=new Date(dayNow+'T12:00Z'); nowDay.setUTCDate(nowDay.getUTCDate()-((nowDay.getUTCDay()+6)%7)); const week=nowDay.toISOString().slice(0,10);const dplus=(date,n)=>{const d=new Date(date+'T12:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};const displayDay=dayNow===week?week:dplus(dayNow,-1);const account=uid(1),org=uid(2),branch=uid(3),version=uid(4);
const row=(id,fields)=>({id,organization_id:org,...fields});
const subjects=['Mathematics','Physics','Chemistry','Biology'];
const codes=['MAT','PHY','CHE','BIO'];
const batches=['B01','B02','B03','B04'];
const teachers=['T01','T02','T03','T04'];
const rooms=['R101','R102','R103','R104'];
const period=[['08:00','09:00'],['09:20','10:20'],['11:00','12:00'],['14:00','15:15'],['16:00','17:00'],['18:30','19:30']];
const sid=i=>uid(100+i),tid=i=>uid(200+i),bid=i=>uid(300+i),rid=i=>uid(400+i);
const types=[row(uid(500),{name:'Regular lecture',code:'LEC',color:'#4F46E5'}),row(uid(501),{name:'Revision',code:'REV',color:'#F59E0B'}),row(uid(502),{name:'Doubt session',code:'DOUBT',color:'#0891B2'})].map(x=>({...x,teacher_required:true,room_required:true,batch_required:true,blocks_resources:true,counts_workload:true,student_visible:true}));
const fixture={
 organizations:[{id:org,name:'Example Academy',slug:'example-academy'}],organization_settings:[{organization_id:org,timezone:'Asia/Kolkata',rooms_required:true,branding:{}}],
 branches:[row(branch,{code:'MAIN',name:'Demo Campus',active:true,open:'08:00:00',close:'16:00:00'})],
 subjects:subjects.map((name,i)=>row(sid(i),{code:codes[i],name,active:true})),
 batches:batches.map((code,i)=>row(bid(i),{code,name:'Batch '+String(i+1),branch_id:branch,course_id:null,active:true,strength:30,operating_days:[1,2,3,4,5,6,7],max_daily_classes:5})),
 teachers:teachers.map((code,i)=>row(tid(i),{code,name:subjects[i]+' Teacher',active:true,weekly_offs:[],max_daily_lectures:6,max_weekly_lectures:45,max_daily_minutes:360,max_consecutive:4,min_break_minutes:5,substitute_eligible:true,email:'',mobile:''})),
 classrooms:rooms.map((code,i)=>row(rid(i),{code,name:'Room '+code.slice(1),branch_id:branch,active:true,capacity:70,equipment:[]})),
 time_slots:period.map(([start_time,end_time],i)=>row(uid(600+i),{branch_id:branch,label:'Period '+String(i+1),start_time:start_time+':00',end_time:end_time+':00',days:[1,2,3,4,5,6,7]})),
 session_types:types,
 teacher_subjects:teachers.map((_,i)=>({organization_id:org,teacher_id:tid(i),subject_id:sid(i)})),
 teacher_batches:teachers.flatMap((_,i)=>batches.map((_,j)=>({organization_id:org,teacher_id:tid(i),batch_id:bid(j)}))),
 teacher_branches:teachers.map((_,i)=>({organization_id:org,teacher_id:tid(i),branch_id:branch})),
 batch_subjects:batches.flatMap((_,i)=>subjects.map((_,j)=>({organization_id:org,batch_id:bid(i),subject_id:sid(j)}))),
 schedule_versions:[row(version,{week_start:week,state:'draft',revision:7})],
 schedule_entries:[],schedule_entry_batches:[],schedule_entry_teachers:[],schedule_entry_rooms:[]
};
let n=1000;
for(let day=0;day<7;day++)for(let slot=0;slot<period.length;slot++)for(let b=0;b<batches.length;b++){
 const combined=day===0&&slot===2&&b===0;if(day===0&&slot===2&&b===1)continue;
 const lesson=(day+slot+b)%4;
 const dayString=dplus(week,day);
 const type=day===2&&slot===2?1:day===4&&slot===2?2:0;
 const id=uid(n++);
 fixture.schedule_entries.push(row(id,{version_id:version,branch_id:branch,subject_id:sid(lesson),type_id:types[type].id,title:subjects[lesson]+(type===1?' revision':type===2?' doubt session':''),locked:day===0&&slot===0&&b===3,status:dayString<dayNow&&slot<3?'confirmed_completed':'scheduled',starts_at:dayString+'T'+period[slot][0]+':00+05:30',ends_at:dayString+'T'+period[slot][1]+':00+05:30'}));
 for(const j of combined?[0,1]:[b])fixture.schedule_entry_batches.push({organization_id:org,entry_id:id,batch_id:bid(j)});
 fixture.schedule_entry_teachers.push({organization_id:org,entry_id:id,teacher_id:tid(lesson)});
 fixture.schedule_entry_rooms.push({organization_id:org,entry_id:id,room_id:rid(b)});
}
const user={id:account,aud:'authenticated',role:'authenticated',email:'demo@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-25T00:00:00Z'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:account,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
const session={access_token:jwt,refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const {test}=require('node:test');
const path=require('node:path');
test('Responsive planner, master data and dashboard at 1440/390/360px',async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
 for(const spec of [{width:1440,height:1050,label:'Desktop'},{width:390,height:844,label:'Mobile'},{width:360,height:800,label:'360px'}]){
  const ctx=await b.newContext({viewport:{width:spec.width,height:spec.height},deviceScaleFactor:1,serviceWorkers:'block'});
  const errors=[];const blocked=[];let healthRequests=0;
  const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile','access-control-expose-headers':'content-range'};
  await ctx.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());if(u.origin===origin)return r.continue();if(u.origin!==mockOrigin){blocked.push('other origin');return r.abort()}
   const path=u.pathname;const json=(x,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(x)});
   if(req.method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
   if(path==='/auth/v1/token')return json(session);
   if(path==='/auth/v1/user')return json(user);
   if(path==='/rest/v1/rpc/cp_member_role')return json('owner');
   if(path==='/rest/v1/rpc/cp_draft_history_state'){assert.deepEqual(req.postDataJSON(),{o:org,v:version});return json({canUndo:false,canRedo:false})}
   if(path==='/rest/v1/rpc/cp_list_public_batches')return json([]);
   if(path==='/rest/v1/rpc/cp_get_master_link')return json(null);
   if(path==='/functions/v1/scheduler-proxy'){const body=req.postDataJSON();assert.equal(body.organizationId,org);if(body.action==='health'){healthRequests++;assert.equal(body.payload,undefined);return json({preferred:'primary',selected:'fallback',checkedAt:'2026-12-26T00:00:00Z',backends:[{id:'primary',state:'unavailable'},{id:'fallback',state:'ready'}]})}assert.equal(body.action,'list');assert.equal(body.payload.draftId,version);return json([])}

   if(path.startsWith('/rest/v1/')&&req.method()==='GET'&&!path.includes('/rpc/'))return json(fixture[path.split('/').at(-1)]||[]);
   blocked.push(path);return json({message:'Synthetic fixture only'},400);
  });
  const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('pageerror',x=>errors.push(String(x)));
  await p.goto(origin);await p.getByRole('heading',{name:'Welcome back'}).waitFor();
  await p.getByLabel('Email address').fill(user.email);await p.locator('input[type=password]').fill('fictional-password');
  await p.getByRole('button',{name:'Sign in',exact:true}).click();
  await p.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  const width=async(name)=>{const x=await p.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));console.log(spec.label,name,x.client,x.scroll);assert.ok(x.scroll<=x.client+2,spec.label+' '+name+' body overflow '+JSON.stringify(x));};
  await p.getByLabel('Date',{exact:true}).fill(displayDay);await p.locator('h1').first().click();
  await p.waitForFunction(()=>document.fonts.status==='loaded');await width('Dashboard');
  if(spec.width<600){
    const filters=p.getByRole('button',{name:'Filters',exact:true});await filters.click();
    for(const name of ['Branch','Course','Batch','Teacher','Version'])assert.ok(await p.getByLabel(name,{exact:true}).isVisible(),name+' filter');
    await p.getByLabel('Branch',{exact:true}).selectOption(branch);
    await p.getByRole('button',{name:/Hide filters/}).click();
    assert.ok(await p.getByLabel('Date',{exact:true}).isVisible());
    await width('Dashboard filters');
  }
  const nav=spec.width<600?p.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:'Timetable Studio',exact:true}):p.getByRole('button',{name:'Timetable Studio',exact:true}).first();
  await nav.click();await p.getByRole('heading',{name:'Timetable Studio'}).waitFor();
  await p.getByLabel('View',{exact:true}).selectOption('planner');
  await p.waitForFunction(()=>document.fonts.status==='loaded');await width('Studio');
  await p.getByLabel('Planner date').fill(displayDay);
  const first=p.locator('.planner-event').first();await first.waitFor();
  assert.ok(await p.locator('.planner-event').count()>0);
  if(spec.width<600){
    await p.getByRole('button',{name:'Manage timetable',exact:true}).click();
    const management=p.getByRole('dialog',{name:'Manage timetable'});
    await management.waitFor();assert.ok(await management.getByRole('button',{name:'Auto generate'}).isVisible());
    await p.getByRole('button',{name:'Close timetable management'}).click();
    await p.locator('button[aria-controls="studio-filters"]').click();
    assert.ok(await p.getByLabel('Branch filter').isVisible());
    await p.getByRole('button',{name:'Close filters'}).click();
    const prev=p.getByRole('button',{name:'Previous day',exact:true});if(await prev.isEnabled())await prev.click();else await p.getByRole('button',{name:'Next day',exact:true}).click();
    if(process.env.CHRONOPLAN_RESPONSIVE_SCREENSHOTS&&spec.width===390){await p.locator('.planner-event').first().scrollIntoViewIfNeeded();await p.evaluate(()=>window.scrollBy(0,260));await p.screenshot({path:path.join(process.env.CHRONOPLAN_RESPONSIVE_SCREENSHOTS,'ChronoPlan_Redesigned_Studio_Agenda_Mobile.png'),animations:'disabled'});}
  }
  await p.locator('.planner-event').first().click();
  const editor=p.getByRole('dialog',{name:'Session details editor'});await editor.waitFor();
  assert.ok(await editor.getByLabel('Title',{exact:true}).isVisible());
  await width('Session editor');
  await p.keyboard.press('Escape');
  if(await editor.isVisible())await editor.getByRole('button',{name:'Close',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await p.getByLabel('View',{exact:true}).selectOption('matrix');
  await p.locator('.studio-matrix').first().waitFor();
  assert.ok(await p.locator('.studio-matrix').count()>=1);
  await width('Weekly matrix');
  const next=(label)=>spec.width<600?p.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:label,exact:true}):p.getByRole('button',{name:label,exact:true}).first();
  await next('Master data').click();await p.getByRole('heading',{name:'Master data'}).waitFor();
  await p.getByRole('button',{name:'Add branches'}).first().click();
  await p.getByRole('heading',{name:'New record'}).waitFor();await p.getByLabel('Name',{exact:true}).fill('Example branch');
  await width('Master form');await p.getByRole('button',{name:'Close editor'}).click();
  await next('Reports').click();await p.getByRole('heading',{name:/reports/i}).first().waitFor();await width('Reports');
  if(spec.width<600)await p.getByRole('button',{name:'More',exact:true}).click();
  await p.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Settings',exact:true}).click();
  await p.getByRole('heading',{name:'Scheduler connection'}).waitFor();
  assert.equal(healthRequests,0,'no automatic worker wake-up');
  await p.getByRole('button',{name:'Check connection'}).click();
  await p.getByText('Worker ready',{exact:true}).waitFor();
  assert.equal(healthRequests,1);
  assert.ok(await p.getByText('Unavailable',{exact:true}).isVisible());await width('Scheduler connection');
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  await ctx.close();
 }
 }finally{await b.close()}
});
