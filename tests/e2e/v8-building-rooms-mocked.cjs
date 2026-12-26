/* Full authenticated app, fictional persisted records, no real network or data. */
const {test}=require('node:test');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const app=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',api='https://chronoplan-fixture.invalid';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const org=uid(1),account=uid(2),branch=uid(3),subject=uid(4),batch=uid(5),teacher=uid(6),annex=uid(20),eq=id=>'eq.'+id;
const record=(id,name,code,fields={})=>({id,organization_id:org,name,code,active:true,...fields});
const user={id:account,aud:'authenticated',role:'authenticated',email:'demo@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-25T00:00:00Z'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:account,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
const session={access_token:token,refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const initial={
 organizations:[{id:org,name:'Fixture academy',slug:'fixture-academy'}],organization_settings:[{organization_id:org,timezone:'Asia/Kolkata',rooms_required:false,branding:{}}],
 branches:[record(branch,'Head Office','H',{open:'08:00:00',close:'20:00:00'}),record(annex,'Annex campus','A',{open:'08:00:00',close:'20:00:00'})],classrooms:[record(uid(21),'Room 1','R1',{branch_id:branch,building_name:'Main',capacity:45}),record(uid(22),'Room 1','R1',{branch_id:annex,building_name:'Annex',capacity:35})],subjects:[record(subject,'Test physics','PHY')],
 batches:[record(batch,'Test batch','B1',{branch_id:branch,course_id:null,strength:28,operating_days:[1,2,3,4,5,6,7],max_daily_classes:6})],
 teachers:[record(teacher,'Test teacher','T1',{email:'',mobile:'',weekly_offs:[],max_daily_lectures:6,max_weekly_lectures:30,max_daily_minutes:540,max_consecutive:4,min_break_minutes:0,substitute_eligible:true})],
 teacher_subjects:[{organization_id:org,teacher_id:teacher,subject_id:subject}],teacher_batches:[{organization_id:org,teacher_id:teacher,batch_id:batch}],teacher_branches:[{organization_id:org,teacher_id:teacher,branch_id:branch}],
 teacher_aliases:[{organization_id:org,teacher_id:teacher,alias:'Old teacher code'}],batch_subjects:[{organization_id:org,batch_id:batch,subject_id:subject}],
 batch_lecture_requirements:[{id:uid(7),organization_id:org,branch_id:branch,subject_id:subject,count:1,duration_minutes:80,priority:1}],requirement_batches:[{organization_id:org,requirement_id:uid(7),batch_id:batch}],
};
test('V8 classroom directory: branch/building grouping, preview + confirm, verified capacity, archive and restore',async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{for(const width of [1440,390]){
  const fixture=structuredClone(initial),writes=[],errors=[],blocked=[];
  const ctx=await b.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile','access-control-expose-headers':'content-range'};
  await ctx.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());if(u.origin===app)return r.continue();
   if(u.origin!==api){blocked.push(u.origin);return r.abort()}
   const path=u.pathname;const json=(value,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
   if(req.method()==='OPTIONS')return json({});
   if(path==='/auth/v1/token')return json(session);
   if(path==='/auth/v1/user')return json(user);
   if(path==='/rest/v1/rpc/cp_member_role')return json('owner');
   if(path==='/rest/v1/rpc/cp_list_public_batches')return json([]);
   if(path==='/rest/v1/rpc/cp_v8_room_setup'){
    const a=req.postDataJSON();assert.equal(a.o,org);assert.equal(a.br,branch);assert.equal(a.building,'Main');assert.equal(a.first_number,1);assert.equal(a.last_number,12);assert.equal(a.seats,null);
    const rooms=Array.from({length:12},(_,i)=>({number:i+1,name:'Room '+(i+1),code:'R'+(i+1),buildingName:'Main',capacity:0,active:false,existing:i===0?[{...fixture.classrooms[0],buildingName:'Main'}]:[]}));
    if(a.apply){assert.equal(a.expected,'fixture-reviewed');writes.push({table:'bulk_room_setup',method:'POST'});for(const r of rooms.filter(x=>!x.existing.length))fixture.classrooms.push(record(uid(100+r.number),r.name,r.code,{branch_id:branch,building_name:'Main',capacity:0,active:false}));}
    return json({fingerprint:'fixture-reviewed',rooms,wouldCreate:11,existingRetained:1,created:a.apply?11:0});
   }
   if(path==='/rest/v1/rpc/cp_get_master_link')return json(null);
   if(path.startsWith('/rest/v1/')&&!path.includes('/rpc/')){
    const table=path.split('/').at(-1),records=fixture[table]||[];
    if(req.method()==='GET')return json(records);
    if(!['classrooms'].includes(table)){blocked.push(path);return json({message:'Unexpected write'},400)}
    const fields=req.postDataJSON();writes.push({table,method:req.method(),fields,query:Object.fromEntries(u.searchParams)});
    if(req.method()==='POST'){assert.equal(fields.organization_id,org);assert.equal(fields.active,true);records.push(fields);return r.fulfill({status:201,headers:cors})}
    if(req.method()==='PATCH'){
      assert.equal(u.searchParams.get('organization_id'),eq(org));const row=records.find(x=>eq(x.id)===u.searchParams.get('id'));
      assert.ok(row);assert.equal(Object.hasOwn(fields,'id'),false);assert.equal(Object.hasOwn(fields,'organization_id'),false);
      if(Object.hasOwn(fields,'active')){assert.deepEqual(Object.keys(fields),['active']);assert.equal(u.searchParams.get('active'),eq(String(row.active)))}
      Object.assign(row,fields);return json({id:row.id,active:row.active});
    }
    blocked.push('DELETE');return json({message:'Hard deletions not allowed'},400)
   }
   blocked.push(path);return json({message:'Unexpected synthetic request'},400)
  });
  const p=await ctx.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(app);await p.getByRole('heading',{name:'Welcome back'}).waitFor();
  await p.getByLabel('Email address').fill(user.email);await p.locator('input[type=password]').fill('fictional-password');
  await p.getByRole('button',{name:'Sign in',exact:true}).click();await p.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  const nav=width<600?p.getByRole('navigation',{name:'Mobile navigation'}):p.getByRole('navigation',{name:'Workspace navigation'});
  await nav.getByRole('button',{name:'Master data',exact:true}).click();await p.getByRole('heading',{name:'Master data'}).waitFor();

  await p.getByRole('navigation',{name:'Master data categories'}).getByRole('button',{name:'Classrooms',exact:true}).click();
  await p.getByText('Head Office · Main · 1 rooms',{exact:true}).first().waitFor({state:'attached'});
  await p.getByText('Annex campus · Annex · 1 rooms',{exact:true}).first().waitFor({state:'attached'});
  await p.getByLabel('Classroom branch filter').selectOption(branch);
  assert.equal(await p.locator('.master-record-card').getByText('Annex campus · Annex · 1 rooms',{exact:true}).count(),0);
  await p.getByRole('button',{name:'Set up a room range'}).click();
  await p.getByLabel('Room setup branch').selectOption(branch);
  await p.getByLabel('Room setup building').fill('Main');
  await p.getByRole('button',{name:'Preview rooms',exact:true}).click();
  await p.getByText('11 new rooms · 1 existing retained').waitFor();
  assert.equal(fixture.classrooms.length,2);
  await p.getByRole('button',{name:'Confirm create 11 rooms'}).click();
  await p.getByText('Head Office · Main · 11 rooms',{exact:true}).first().waitFor({state:'attached'});
  assert.equal(fixture.classrooms.length,13);
  assert.equal(fixture.classrooms.filter(x=>x.active===false&&x.capacity===0).length,11);
  const edit=p.getByRole('button',{name:'Edit Room 2',exact:true});await edit.click();
  const editor=p.locator('.master-editor');await editor.getByRole('heading',{name:'Edit classroom'}).waitFor();
  assert.equal(await editor.getByRole('button',{name:'Restore classroom'}).isEnabled(),false);
  await editor.getByLabel('Verified seating capacity',{exact:true}).fill('40');
  await editor.getByRole('button',{name:'Save changes',exact:true}).click();
  await editor.getByRole('button',{name:'Restore classroom'}).waitFor();await editor.getByRole('button',{name:'Restore classroom'}).click();
  await p.getByRole('button',{name:'Confirm restore'}).click();
  await editor.getByRole('button',{name:'Archive classroom'}).waitFor();
  assert.equal(fixture.classrooms.find(x=>x.id===uid(102)).capacity,40);
  assert.equal(fixture.classrooms.find(x=>x.id===uid(102)).active,true);
  assert.equal(await editor.getByRole('button',{name:'Delete',exact:true}).count(),0);
  await editor.getByRole('button',{name:'Archive classroom'}).click();await p.getByRole('button',{name:'Confirm archive'}).click();
  await editor.getByRole('button',{name:'Restore classroom'}).waitFor();assert.equal(fixture.classrooms.find(x=>x.id===uid(102)).active,false);
  const viewport=await p.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(viewport.scroll<=viewport.client+2,JSON.stringify(viewport));
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.equal(writes.filter(x=>x.table==='bulk_room_setup').length,1);
  assert.deepEqual(fixture.classrooms.find(x=>x.id===uid(21)),initial.classrooms[0]);
  await ctx.close();console.log('PASS',width,'grouped classrooms, explicit preview/confirm, capacity checks, reversible archive.');
 }}finally{await b.close()}
});
