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

const entry=uid(1000),start=week+'T09:20:00+05:30',end=week+'T10:20:00+05:30';
fixture.schedule_entries=[row(entry,{version_id:version,branch_id:branch,subject_id:sid(0),type_id:types[0].id,title:'Combined teaching',locked:false,status:'scheduled',starts_at:start,ends_at:end})];
fixture.schedule_entry_batches=[{organization_id:org,entry_id:entry,batch_id:bid(0)}];
fixture.schedule_entry_teachers=[tid(0),tid(1)].map(teacher_id=>({organization_id:org,entry_id:entry,teacher_id}));
fixture.schedule_entry_rooms=[{organization_id:org,entry_id:entry,room_id:rid(0)}];
fixture.teacher_subjects.push({organization_id:org,teacher_id:tid(1),subject_id:sid(0)},{organization_id:org,teacher_id:tid(2),subject_id:sid(0)});
fixture.teacher_availability=[row(uid(999),{teacher_id:tid(1),branch_id:branch,state:'approved_leave',starts_at:start,ends_at:end})];
const user={id:account,aud:'authenticated',role:'authenticated',email:'demo@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-12-25T00:00:00Z'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:account,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture';
const session={access_token:jwt,refresh_token:'fictional-refresh',expires_in:3600,token_type:'bearer',user};
const {test}=require('node:test');
// A tiny, real, selectable-text PDF with independently bounded timetable cells.
function sourcePdf(){
 const [y,m,d]=week.split('-');
 const content=[
  '0.5 w',
  ...[0,1].flatMap(i=>[[20,140],[140,340],[340,460]].map(([x,r])=>x+' '+(480+30*i)+' '+(r-x)+' 30 re S')),
  ...[[25,520,'DATE'],[145,520,'TIME'],[345,520,'B01'],[25,491,d+'-'+m+'-'+y],[145,491,'10:30 AM - 11:30 AM'],[345,491,'T03']].map(([x,h,t])=>'BT /F1 11 Tf '+x+' '+h+' Td ('+t+') Tj ET'),
 ].join('\n');
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 600] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(content)+' >>\nstream\n'+content+'\nendstream'];
 let pdf='%PDF-1.4\n';const offsets=[0];
 objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 const at=Buffer.byteLength(pdf);pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n';
 return Buffer.from(pdf);
}
test('V6 mobile adjustments, absent co-teacher coverage and source evidence review',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block'});
 const errors=[],blocked=[],previews=[],writes=[];
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version,range,range-unit,accept-profile,content-profile','access-control-expose-headers':'content-range'};
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());if(u.origin===origin||u.protocol==='blob:')return r.continue();if(u.origin!==mockOrigin){blocked.push('other origin '+u.origin);return r.abort()}
  const path=u.pathname,json=(x,status=200)=>r.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(x)});
  if(req.method()==='OPTIONS')return r.fulfill({status:200,headers:cors,body:''});
  if(path==='/auth/v1/token')return json(session);
  if(path==='/auth/v1/user')return json(user);
  if(path==='/rest/v1/rpc/cp_member_role')return json('owner');
  if(path==='/rest/v1/rpc/cp_draft_history_state')return json({revision:7,canUndo:false,canRedo:false});
  if(path==='/rest/v1/rpc/cp_preview_draft_edit'){previews.push(req.postDataJSON());return json({valid:true,conflicts:[]})}
  if(path==='/functions/v1/scheduler-proxy'){assert.equal(req.postDataJSON().organizationId,org);assert.equal(req.postDataJSON().action,'list');return json([])}
  if(path.startsWith('/rest/v1/')&&req.method()==='GET'&&!path.includes('/rpc/'))return json(fixture[path.split('/').at(-1)]||[]);
  if(req.method()!=='GET')writes.push(path);blocked.push(path);return json({message:'Synthetic fixture only; no writes permitted'},400);
 });
 const p=await ctx.newPage();p.setDefaultTimeout(14000);p.on('pageerror',e=>errors.push(String(e)));
 await p.goto(origin);await p.getByRole('heading',{name:'Welcome back'}).waitFor();
 await p.getByLabel('Email address').fill(user.email);await p.locator('input[type=password]').fill('fictional-password');await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 const go=async(hash,heading)=>{await p.evaluate(h=>{location.hash=h},hash);await p.getByRole('heading',{name:heading,exact:true}).waitFor()};
 await go('studio','Timetable Studio');await p.getByLabel('View',{exact:true}).selectOption('planner');await p.getByLabel('Planner date').fill(week);
 await p.getByLabel('Quick edit Combined teaching').selectOption('later');
 const dialog=p.getByRole('dialog',{name:'Review moved session'});await dialog.waitFor();
 const apply=dialog.getByRole('button',{name:'Apply 1 change to draft'});assert.equal(await apply.isEnabled(),false);assert.equal(previews.length,0);
 await dialog.getByRole('button',{name:'Preview and validate'}).click();await dialog.getByText('Server validation passed').waitFor();
 assert.equal(Date.parse(previews[0].upserts[0].start)-Date.parse(start),15*60000);assert.deepEqual(writes,[]);
 await dialog.getByRole('button',{name:'Close draft change review'}).click();
 await go('operations','Academic operations');await p.getByRole('button',{name:'Replace Physics Teacher',exact:true}).click();
 assert.equal(await p.getByLabel('Teacher to replace').inputValue(),tid(1));
 await p.getByRole('button',{name:'Validate best match'}).click();await p.getByRole('button',{name:'Apply to draft'}).waitFor();
 assert.deepEqual(previews[1].upserts[0].teacherIds,[tid(0),tid(2)]);assert.deepEqual(writes,[]);
 await go('imports','Import Centre');await p.getByText('Import settings',{exact:true}).waitFor();
 await p.getByLabel('Editable weekly draft').selectOption(version);
 const csv='date,start,end,branch,batch,subject,teacher,room,type,title,status\n'+[week,'10:30','11:30','MAIN','B01','MAT','T03','R102','LEC','Source title','scheduled'].join(',')+'\n';
 await p.getByLabel('Browse files').setInputFiles({name:'source.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 await p.getByRole('button',{name:'Build review preview'}).click();
 await p.locator('.import-review-mobile').getByRole('button',{name:'Compare source'}).first().click();
 const inspector=p.getByRole('region',{name:'Original worksheet cells'});await inspector.waitFor();
 assert.match(await inspector.innerText(),/Source title/);
 assert.ok(await inspector.locator('.source-highlight').count()>0);
 await p.getByLabel(/Source review: Title /).fill('Corrected source title');
 await p.getByRole('button',{name:'Include corrected record'}).click();
 assert.deepEqual(writes,[]);
 await p.getByRole('button',{name:'Start over'}).click();
 await p.getByLabel('Browse files').setInputFiles({name:'source.pdf',mimeType:'application/pdf',buffer:sourcePdf()});
 await p.locator('.import-review-mobile').getByRole('button',{name:'Compare source'}).first().click();
 const rendered=p.getByRole('region',{name:'Original PDF page, highlighted source area'});await rendered.waitFor();
 await rendered.locator('canvas').waitFor();assert.ok(await rendered.locator('.source-page-highlight').count()>0);
 assert.equal(await p.getByRole('button',{name:'Verify source & include'}).isEnabled(),false);
 assert.deepEqual(writes,[]);assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 await ctx.close();
 }finally{await browser.close()}
});
