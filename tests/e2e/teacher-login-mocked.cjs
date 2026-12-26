const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.CHRONOPLAN_MOCK_UI_URL||'http://127.0.0.1:4174',origin='https://chronoplan-fixture.invalid';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),owner=id(1),org=id(2),teacher=id(3),userId=id(4),loginId='cp-1234567890abcdef0123',password='Aa1!'+ 'ab'.repeat(16),synthetic=loginId+'@teachers.chronoplan.invalid';
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function session(uid,email,managed=false){const user={id:uid,email,aud:'authenticated',role:'authenticated',app_metadata:{provider:'email',...(managed?{chronoplan_managed:true}:{})},user_metadata:{},created_at:'2026-12-25T00:00:00Z'};return {user,access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.fixture',refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer'}}
test('owner provisions teacher credentials and teacher uses ID at real application entry',async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 let provisioned=false,revoked=false,creates=0,signin=0;const errors=[];
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,x-supabase-api-version'};
 async function context(kind){const ctx=await browser.newContext({viewport:{width:kind==='owner'?1280:390,height:844},serviceWorkers:'block'});
 await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin===new URL(base).origin)return route.continue();if(u.origin!==origin)return route.abort();
 const path=u.pathname,m=route.request().method();if(m==='OPTIONS')return route.fulfill({status:204,headers:cors});
 const json=(value,status=200)=>route.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
 if(path==='/auth/v1/token'){const b=route.request().postDataJSON();if(kind==='teacher'){assert.equal(b.email,synthetic);assert.equal(b.password,password);signin++}return json(kind==='owner'?session(owner,'owner@fixture.invalid'):session(userId,synthetic,true))}
 if(path==='/auth/v1/user')return json(kind==='owner'?session(owner,'owner@fixture.invalid').user:session(userId,synthetic,true).user);
 if(path==='/rest/v1/organizations')return json(kind==='teacher'&&revoked?[]:[{id:org,name:'Fixture Academy',slug:'fixture-academy'}]);
 if(path.endsWith('/cp_member_role'))return json(kind==='owner'?'owner':'teacher');
 if(path.endsWith('/cp_get_branding')){assert.equal(route.request().postDataJSON().o,org);return json({})}
 if(path.endsWith('/cp_teacher_portal'))return json({teacher:'Verified Teacher',teacherId:teacher,weekStart:route.request().postDataJSON().w,entries:[],leaves:[]});
 if(path.endsWith('/cp_managed_teacher_logins'))return json(provisioned&&!revoked?[{teacherId:teacher,userId,loginId,createdAt:'2026-12-25T00:00:00Z'}]:[]);
 if(path.endsWith('/cp_list_teacher_invites'))return json([]);
 if(path.endsWith('/cp_remove_member')){assert.deepEqual(route.request().postDataJSON(),{o:org,u:userId});revoked=true;return json(null)}
 if(path==='/functions/v1/teacher-access'){assert.equal(kind,'owner');assert.deepEqual(route.request().postDataJSON(),{organizationId:org,teacherId:teacher,expectedUserId:null});creates++;provisioned=true;return json({loginId,password,userId})}
 if(path.endsWith('/organization_members'))return json([{organization_id:org,user_id:owner,role:'owner'},...(provisioned&&!revoked?[{organization_id:org,user_id:userId,role:'teacher'}]:[])]);
 if(path.endsWith('/teacher_user_links'))return json(provisioned&&!revoked?[{organization_id:org,teacher_id:teacher,user_id:userId}]:[]);
 if(path.endsWith('/teachers'))return json([{id:teacher,organization_id:org,name:'Verified Teacher',code:'T1',active:true,weekly_offs:[],max_daily_lectures:6,max_weekly_lectures:30,max_daily_minutes:480,max_consecutive:4,min_break_minutes:0,substitute_eligible:true}]);
 if(path.startsWith('/rest/v1/')&&!path.includes('/rpc/'))return json([]);
 return json({message:'Unexpected mocked route '+path},404);
 });return ctx}
 try{
 const ownerCtx=await context('owner'),p=await ownerCtx.newPage();p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());await p.goto(base);
 await p.getByLabel('Email address').fill('owner@fixture.invalid');await p.locator('input[type=password]').fill('fake-owner-pass');await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('button',{name:'Members & roles',exact:true}).first().click();
 await p.getByLabel('Teacher for simple login').selectOption(teacher);await p.getByRole('button',{name:'Create teacher login',exact:true}).click();
 await p.getByLabel('Issued teacher login ID').waitFor();assert.equal(await p.getByLabel('Issued teacher password').inputValue(),password);assert.equal(creates,1);
 await p.getByRole('button',{name:'Clear',exact:true}).first().click();assert.equal(await p.getByLabel('Issued teacher password').count(),0);
 const teacherCtx=await context('teacher'),tp=await teacherCtx.newPage();tp.on('pageerror',e=>errors.push(String(e)));await tp.goto(base);
 await tp.getByRole('button',{name:'Teacher login ID',exact:true}).click();assert.equal(await tp.getByRole('button',{name:'Forgot password?'}).count(),0);await tp.getByLabel('Teacher login ID',{exact:true}).fill(loginId);
 await tp.locator('input[type=password]').fill(password);await tp.getByRole('button',{name:'Sign in',exact:true}).click();
 await tp.getByText('Verified Teacher · Published schedule and personal leave requests',{exact:true}).waitFor();assert.equal(signin,1);
 await p.getByRole('button',{name:'Revoke access',exact:true}).click();await p.getByRole('button',{name:'Revoke access',exact:true}).waitFor({state:'detached'});
 const revokedCtx=await context('teacher'),rp=await revokedCtx.newPage();await rp.goto(base);
 await rp.getByRole('button',{name:'Teacher login ID',exact:true}).click();await rp.getByLabel('Teacher login ID',{exact:true}).fill(loginId);await rp.locator('input[type=password]').fill(password);await rp.getByRole('button',{name:'Sign in',exact:true}).click();
 await rp.getByRole('heading',{name:'Teacher workspace unavailable'}).waitFor();assert.equal(await rp.getByRole('heading',{name:'Create an organisation'}).count(),0);assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
