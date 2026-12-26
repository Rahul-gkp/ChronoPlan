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
 organizations:[{id:org,name:'Example Academy',slug:'example-academy'}],organization_settings:[{organization_id:org,timezone:'Asia/Kolkata',rooms_required:true,branding:{appName:'Example Academic',accent:'#4F46E5',logo:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAIAAABt+uBvAAACEElEQVR4nO2cS04DMRBECeJKSLCHU3MAJLgUC2+ConH509Vdlupto9jOmzeTmRhx+3j7eTLXPFcvQB0LAlgQwIIAFgSwIIAFASwIYEEACwJYEMCCABYEkBP09f1avYR/yAlSQ0tQy0cqIi1BgggJug9HJyIhQZqoCHpMRiQiFUGySAi6ikUhIglBytQL6mdSHlG9IHGKBY0EUhuRCwJUChpPozAiFwQoEzQbRVVELghQI6iTw+f778K7eLggQIEgmI9URC4IkC1o8OqjE5ELAqQKijr4mRGpFPR4TnXOskzyBMUe9rSIVAqSJUlQ/4BfnU39sywnIhcEyBC0ls/IqwkRuSAAXRD7ILPHLy5o5Gan9oaIKyjni4Y6S2VB42kURkQUlPnExJvrhTTuCOXbyiOwCsr/8KQZfR8EoAiqOncY87ogQLyg2ktv+OwuCBAsSOGbO3YNLggQKUghn0bgSlwQIEyQTj6NqPVkP4uFPJeft3E4uOKoXy0Gxwnx6GsQIEBQcj5To+1H5IIAu4JK8pkaczMiFwTYElSYz9TIOxG5IMC6ILVb5z7Lq6UXxN7SYo+/KOisfBpra+YWlLMjSp1lRdCJ+TQWVk4sKHNDnTfXtKBz82nMrp9VUP7fY5BmnBN0ej6NqU9x8z/c7uNHDYAFASwIYEEACwJYEMCCABYEsCCABQEsCGBBAAsCWBDgDwAEosIfRLSzAAAAAElFTkSuQmCC'}}],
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

const {test}=require('node:test'),path=require('node:path');
test('Mocked real Chromium: branded workspace, live independent clock, scoped save, desktop and mobile',async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  for(const spec of [{width:1440,height:1000,label:'desktop',time:'07:18:24',phase:'sunrise'},{width:390,height:844,label:'mobile',time:'17:42:16',phase:'dusk'}]){
   const ctx=await b.newContext({viewport:{width:spec.width,height:spec.height},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'});
   const errors=[],blocked=[];let saved=0;
   const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile','access-control-expose-headers':'content-range'};
   await ctx.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url());if(u.origin===origin)return r.continue();if(u.origin!==mockOrigin){blocked.push(u.origin);return r.abort()}
    const json=(x,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(x)});
    if(req.method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
    if(u.pathname==='/auth/v1/token')return json(session);
    if(u.pathname==='/auth/v1/user')return json(user);
    if(u.pathname==='/rest/v1/rpc/cp_member_role')return json('owner');
    if(u.pathname==='/rest/v1/rpc/cp_list_public_batches')return json([]);
    if(u.pathname==='/rest/v1/rpc/cp_get_master_link')return json(null);
    if(u.pathname==='/rest/v1/rpc/cp_get_board_links')return json([]);
    if(u.pathname==='/rest/v1/rpc/cp_save_branding'){
     const args=req.postDataJSON();assert.equal(args.o,org);assert.equal(args.p.appName,'Example Academic Updated');assert.equal(args.p.accent,'#0F766E');
     assert.match(args.p.logo,/^data:image\/(png|webp|jpeg);base64,/);assert.ok(args.p.logo.length<=200000);
     fixture.organization_settings[0].branding=args.p;saved++;return json(args.p)
    }
    if(u.pathname.startsWith('/rest/v1/')&&req.method()==='GET'&&!u.pathname.includes('/rpc/'))return json(fixture[u.pathname.split('/').at(-1)]||[]);
    blocked.push(u.pathname);return json({message:'Synthetic fixture only'},400)
   });
   const p=await ctx.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(String(e)));
   // Run a real ticking clock at a controlled local time without changing system
   // timezone or making network requests. Date constructors still parse normally.
   await p.addInitScript(({target})=>{const Native=Date,offset=target-Native.now();class Clock extends Native{constructor(...args){super(...(args.length?args:[Native.now()+offset]))}static now(){return Native.now()+offset}}window.Date=Clock},{target:Date.parse(dayNow+'T'+spec.time+'+05:30')});
   await p.goto(origin);await p.getByRole('heading',{name:'Welcome back'}).waitFor();await p.getByLabel('Email address').fill(user.email);await p.locator('input[type=password]').fill('fictional-password');await p.getByRole('button',{name:'Sign in',exact:true}).click();await p.getByRole('heading',{name:'Overview',exact:true}).waitFor();
   await p.locator('.campus-hero[data-campus-phase="'+spec.phase+'"]').waitFor();assert.ok(await p.locator('.campus-live').getByText(/Live · IST/).isVisible());const time=p.locator('.campus-clock');const first=await time.getAttribute('datetime');await p.waitForTimeout(1200);assert.notEqual(await time.getAttribute('datetime'),first,'clock ticks independently');
   await p.getByLabel('Date',{exact:true}).fill(displayDay);assert.equal(await p.locator('.campus-hero').getAttribute('data-campus-phase'),spec.phase);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no page overflow');assert.equal(await p.locator('.sidebar-top .brand-logo').count(),1);assert.equal(await p.locator('.sidebar-top .brand-icon svg').count(),0,'generic mark replaced, not duplicated');
   if(spec.width>600){await p.getByRole('button',{name:'Expand sidebar'}).click();assert.ok(await p.locator('.brand-wordmark').getByText('Example Academic',{exact:true}).isVisible());assert.equal(await p.locator('.workspace-brand-logo').isVisible(),false,'desktop header does not duplicate logo');const icons=await p.locator('.side-nav button > svg').evaluateAll(nodes=>nodes.map(n=>[...n.classList].find(c=>c.startsWith('lucide-'))));assert.equal(new Set(icons).size,icons.length,'each sidebar route has a distinct icon')}
   else {assert.ok(await p.locator('.workspace-brand-logo').isVisible(),'mobile where sidebar hidden')}
   await p.evaluate(()=>scrollTo(0,0));if(process.env.CP_BRANDING_SCREENSHOTS)await p.screenshot({path:path.join(process.env.CP_BRANDING_SCREENSHOTS,'branding-'+spec.label+'.png'),animations:'disabled'});
   if(spec.width>600){
    await p.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Settings',exact:true}).click();
    await p.getByRole('heading',{name:'Branding & appearance'}).waitFor();await p.getByLabel('App name').fill('Example Academic Updated');await p.getByRole('button',{name:'Teal accent'}).click();
    await p.getByRole('button',{name:'Save branding'}).click();await p.getByText('Organisation branding saved.',{exact:true}).waitFor();assert.equal(saved,1);assert.equal(await p.locator('.app-shell').evaluate(el=>getComputedStyle(el).getPropertyValue('--cp-brand-primary').trim()),'#0F766E');
    assert.ok(await p.locator('.sidebar-top .brand-wordmark').getByText('Example Academic Updated',{exact:true}).isVisible());
    if(process.env.CP_BRANDING_SCREENSHOTS){await p.getByRole('heading',{name:'Branding & appearance'}).scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.CP_BRANDING_SCREENSHOTS,'branding-settings.png'),animations:'disabled'})}
   }
   assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);console.log('PASS '+spec.label+' campus scene, live ticking clock, scoped brand and no horizontal overflow');await ctx.close();
  }
 }finally{await b.close()}
});
