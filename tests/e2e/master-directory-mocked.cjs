/* Full authenticated app, fictional persisted records, no real network or data. */
const {test}=require('node:test');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const app=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',api='https://chronoplan-fixture.invalid';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const org=uid(1),account=uid(2),branch=uid(3),subject=uid(4),batch=uid(5),teacher=uid(6),eq=id=>'eq.'+id;
const record=(id,name,code,fields={})=>({id,organization_id:org,name,code,active:true,...fields});
const user={id:account,aud:'authenticated',role:'authenticated',email:'demo@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-25T00:00:00Z'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:account,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
const session={access_token:token,refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const initial={
 organizations:[{id:org,name:'Fixture academy',slug:'fixture-academy'}],organization_settings:[{organization_id:org,timezone:'Asia/Kolkata',rooms_required:false,branding:{}}],
 branches:[record(branch,'North campus','N',{open:'08:00:00',close:'20:00:00'})],subjects:[record(subject,'Test physics','PHY')],
 batches:[record(batch,'Test batch','B1',{branch_id:branch,course_id:null,strength:28,operating_days:[1,2,3,4,5,6,7],max_daily_classes:6})],
 teachers:[record(teacher,'Test teacher','T1',{email:'',mobile:'',weekly_offs:[],max_daily_lectures:6,max_weekly_lectures:30,max_daily_minutes:540,max_consecutive:4,min_break_minutes:0,substitute_eligible:true})],
 teacher_subjects:[{organization_id:org,teacher_id:teacher,subject_id:subject}],teacher_batches:[{organization_id:org,teacher_id:teacher,batch_id:batch}],teacher_branches:[{organization_id:org,teacher_id:teacher,branch_id:branch}],
 teacher_aliases:[{organization_id:org,teacher_id:teacher,alias:'Old teacher code'}],batch_subjects:[{organization_id:org,batch_id:batch,subject_id:subject}],
 batch_lecture_requirements:[{id:uid(7),organization_id:org,branch_id:branch,subject_id:subject,count:1,duration_minutes:80,priority:1}],requirement_batches:[{organization_id:org,requirement_id:uid(7),batch_id:batch}],
};
test('Master Data identity lifecycle: add, edit, search, archive, restore on desktop and mobile',async()=>{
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
   if(path==='/rest/v1/rpc/cp_get_master_link')return json(null);
   if(path.startsWith('/rest/v1/')&&!path.includes('/rpc/')){
    const table=path.split('/').at(-1),records=fixture[table]||[];
    if(req.method()==='GET')return json(records);
    if(!['subjects','batches','teachers'].includes(table)){blocked.push(path);return json({message:'Unexpected write'},400)}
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
  for(const [label,table,id,oldName,newName,newCode] of [
   ['Subjects','subjects',subject,'Test physics','Created subject','CS'],
   ['Batches','batches',batch,'Test batch','Created batch','CB'],
   ['Teachers','teachers',teacher,'Test teacher','Created teacher','CT'],
  ]){
   const singular=table==='batches'?'batch':label.slice(0,-1).toLowerCase();await p.getByRole('navigation',{name:'Master data categories'}).getByRole('button',{name:label,exact:true}).click();
   const edit=p.getByRole('button',{name:'Edit '+oldName,exact:true});
   await edit.waitFor();if(table==='teachers'){await p.getByRole('textbox',{name:'Search teachers'}).fill('Old teacher code');await edit.waitFor();await p.getByRole('button',{name:'Clear search'}).click()}
   await edit.click();const editor=p.locator('.master-editor');
   await editor.getByRole('heading',{name:'Edit '+singular}).waitFor();
   assert.equal(await editor.getByRole('button',{name:'Delete',exact:true}).count(),0);
   const before=writes.length;await editor.getByRole('button',{name:'Archive '+singular}).click();
   const confirm=p.getByRole('alertdialog',{name:'Archive '+singular});await confirm.waitFor();
   assert.ok(await confirm.getByText(/does not delete/).isVisible());
   if(table==='teachers')assert.ok(await confirm.getByText(/not a sign-in account revocation/).isVisible());
   await confirm.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(writes.length,before);
   await editor.getByRole('button',{name:'Archive '+singular}).click();await confirm.getByRole('button',{name:'Confirm archive'}).click();
   await p.getByRole('button',{name:'Restore '+singular}).waitFor();
   assert.equal(fixture[table].find(x=>x.id===id).active,false);
   await editor.getByRole('button',{name:'Restore '+singular}).click();await p.getByRole('button',{name:'Confirm restore'}).click();
   await p.getByRole('button',{name:'Archive '+singular}).waitFor();assert.equal(fixture[table].find(x=>x.id===id).active,true);
   await editor.getByLabel('Name',{exact:true}).fill(oldName+' revised');
   assert.equal(await editor.getByRole('button',{name:'Archive '+singular}).isEnabled(),false);
   await editor.getByRole('button',{name:'Save changes'}).click();await p.getByRole('button',{name:'Edit '+oldName+' revised',exact:true}).waitFor();
   assert.equal(fixture[table].find(x=>x.id===id).name,oldName+' revised');
   await editor.getByRole('button',{name:'Close editor'}).click();
   await p.getByRole('button',{name:'Add '+singular,exact:true}).first().click();
   await editor.getByLabel('Name',{exact:true}).fill(newName);await editor.getByLabel('Code',{exact:true}).fill(newCode);
   if(table==='batches')await editor.getByLabel('Branch',{exact:true}).selectOption(branch);
   await editor.getByRole('button',{name:'Create '+singular}).click();await p.getByRole('button',{name:'Edit '+newName,exact:true}).waitFor();
   assert.ok(fixture[table].some(x=>x.name===newName&&x.active));
   const viewport=await p.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(viewport.scroll<=viewport.client+2,JSON.stringify(viewport));
   await editor.getByRole('button',{name:'Close editor'}).click();
  }
  assert.deepEqual(fixture.teacher_subjects,initial.teacher_subjects);assert.deepEqual(fixture.requirement_batches,initial.requirement_batches);
  assert.deepEqual(fixture.batch_subjects,initial.batch_subjects);assert.deepEqual(fixture.teacher_aliases,initial.teacher_aliases);
  assert.equal(writes.filter(x=>x.method==='POST').length,3);assert.equal(writes.filter(x=>x.method==='PATCH'&&Object.hasOwn(x.fields,'active')).length,6);
  assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS',width,'directory lifecycle with exact org-scoped PATCH, no deletions, links retained');
 }}finally{await b.close()}
});
