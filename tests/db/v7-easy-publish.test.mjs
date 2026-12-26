// Actual PostgreSQL/PGlite, no remote database or real records.
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
const db=new PGlite({extensions:{btree_gist}});
const q=(sql,p=[])=>db.query(sql,p),val=async(sql,p=[])=>Object.values((await q(sql,p)).rows[0]??{})[0];
const role=async(user,kind='authenticated')=>{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);if(kind)await db.exec('set role '+kind)};
const owner=uid(),manager=uid(),operator=uid(),outsider=uid(),teacherUser=uid(),week='2027-01-04';let checks=0;
const pass=s=>console.log('PASS '+ ++checks+': '+s);
const preview=(o,v,r)=>val('select cp_v7_publish_preview($1,$2,$3)',[o,v,r]);
const publish=(o,v,r,prev=null,prevRev=null,yes=true)=>val('select cp_v7_easy_publish($1,$2,$3,$4,$5,$6)',[o,v,r,prev,prevRev,yes]);
try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;alter default privileges in schema public grant execute on functions to public,anon,authenticated,service_role;");
 for(const u of [owner,manager,operator,outsider,teacherUser])await q('insert into auth.users(id) values($1)',[u]);
 const dir=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url));
 for(const f of readdirSync(dir).filter(n=>n.endsWith('.sql')&&n<='034_v7_easy_publish.sql').sort())await db.exec(readFileSync(join(dir,f),'utf8'));
 for(const sig of ['cp_v7_publish_preview(uuid,uuid,integer)','cp_v7_easy_publish(uuid,uuid,integer,uuid,integer,boolean)']){
  assert.equal(await val("select has_function_privilege('anon',$1,'EXECUTE')",['public.'+sig]),false);
  assert.equal(await val("select has_function_privilege('service_role',$1,'EXECUTE')",['public.'+sig]),false);
  assert.equal(await val("select has_function_privilege('authenticated',$1,'EXECUTE')",['public.'+sig]),true);
 }
 pass('migration installed; broad hosted defaults cannot grant anonymous/service-role publication');
 await role(owner);const o=await val("select cp_create_organization('Fictional Publish Academy','fictional-publish')");
 for(const [user,r] of [[manager,'academic_manager'],[operator,'operator'],[teacherUser,'teacher']])await q('select cp_set_member($1,$2,$3)',[o,user,r]);
 const br=uid(),ann=uid(),sub=uid(),b=uid(),b2=uid(),t=uid(),t2=uid(),typ=uid();
 await q("insert into branches(id,organization_id,name,code) values($1,$3,'Main','M'),($2,$3,'Annex','A')",[br,ann,o]);
 await q("insert into subjects(id,organization_id,name,code) values($1,$2,'Physics','PHY')",[sub,o]);
 await q("insert into batches(id,organization_id,name,code,branch_id) values($1,$3,'Batch main','B1',$4),($2,$3,'Batch annex','B2',$5)",[b,b2,o,br,ann]);
 await q("insert into teachers(id,organization_id,name,code) values($1,$3,'Teacher one','T1'),($2,$3,'Teacher two','T2')",[t,t2,o]);
 await q('insert into teacher_branches values($1,$2,$3),($1,$4,$5)',[o,t,br,t2,ann]);
 await q('insert into teacher_subjects values($1,$2,$3),($1,$4,$3)',[o,t,sub,t2]);
 await q('insert into teacher_batches values($1,$2,$3),($1,$4,$5)',[o,t,b,t2,b2]);
 await q('insert into batch_subjects values($1,$2,$3),($1,$4,$3)',[o,b,sub,b2]);
 await q("insert into session_types(id,organization_id,name,code) values($1,$2,'Lecture','REG')",[typ,o]);
 const make=(branch=br,batch=b,teacher=t,title='Main lecture')=>({id:uid(),branchId:branch,batchIds:[batch],teacherIds:[teacher],roomIds:[],subjectId:sub,typeId:typ,title,start:week+'T09:00:00+05:30',end:week+'T10:00:00+05:30',status:'scheduled',locked:false});
 const create=()=>val('select cp_create_draft($1,$2)',[o,week]);
 const save=(v,r,e)=>val('select cp_save_entry($1,$2,$3,$4)',[o,v,r,e]);
 const version=v=>val('select to_jsonb(v) from schedule_versions v where v.organization_id=$1 and v.id=$2',[o,v]);
 const counts=async()=>Promise.all(['schedule_versions','schedule_entries','resource_reservations','audit_logs'].map(tab=>val('select count(*)::int from '+tab+' where organization_id=$1',[o])));
 const old=await create();let r=await save(old,0,make());r=await save(old,r,make(ann,b2,t2,'Annex lecture'));
 await q('select cp_review($1,$2,$3)',[o,old,r]);r=await val('select cp_approve($1,$2,$3)',[o,old,r+1]);r=await val('select cp_publish($1,$2,$3)',[o,old,r]);assert.equal(r,5);
 const oldPublished=await version(old);assert.equal(oldPublished.state,'published');
 const oldEntries=(await val('select cp_v7_history_entries($1,$2,$3)',[o,old,r])).entries;
 pass('existing review, approve and publish lifecycle preserved');
 const target=await create(),entry=make(br,b,t,'Updated main');assert.equal(await save(target,0,entry),1);
 const original=await version(target);const initialCounts=await counts();
 const p=await preview(o,target,1);assert.equal(p.state,'draft');assert.equal(p.previousPublishedId,old);assert.equal(p.previousPublishedRevision,5);assert.equal(p.conflictCount,0);assert.equal(p.sessionCount,1);
 const annex=p.branches.find(x=>x.branchId===ann);assert.equal(annex.activeSessions,0);assert.equal(annex.previousActiveSessions,1);assert.deepEqual(await version(target),original);assert.deepEqual(await counts(),initialCounts);
 pass('read-only preview reports full-org scope, including omitted previously published branch; no writes');
 for(const u of [operator,teacherUser,outsider]){
  await role(u);await assert.rejects(preview(o,target,1),/Forbidden/);await assert.rejects(publish(o,target,1,old,5),/Forbidden/);
 }
 await role(owner);assert.deepEqual(await version(target),original);assert.deepEqual(await counts(),initialCounts);
 pass('operator, teacher and outsider unable to preview or publish');
 await assert.rejects(publish(o,target,1,old,5,false),/confirmation/);
 await assert.rejects(preview(o,target,0),/Version changed/);
 await assert.rejects(publish(o,target,0,old,5),/Version changed/);
 await assert.rejects(publish(o,target,1,old,4),/published timetable changed/);
 await assert.rejects(publish(o,target,1,null,null),/published timetable changed/);
 assert.deepEqual(await version(target),original);assert.deepEqual(await counts(),initialCounts);
 pass('missing confirmation, stale draft revision and stale replacement publication rejected before mutation');
 // New master conflict after previously clean preview. Final server must refuse.
 await q('update teachers set weekly_offs=$1 where id=$2',[ [1], t ]);
 assert.ok((await preview(o,target,1)).conflicts.some(c=>c.code==='TEACHER_ELIGIBILITY'));
 await assert.rejects(publish(o,target,1,old,5),/TEACHER_ELIGIBILITY/);
 assert.deepEqual(await version(target),original);assert.deepEqual(await version(old),oldPublished);
 await q("update teachers set weekly_offs='{}' where id=$1",[t]);
 pass('fresh constraints are revalidated at commit; critical issue blocks publication');
 // Force a failure only at the final transition, after review and approval.
 await role(null,null);
 await db.exec("create function public.cp_fixture_reject_final_publish() returns trigger language plpgsql as $$ begin if new.state='published' then raise exception 'fixture failure on final publication';end if;return new;end $$;create trigger cp_fixture_reject_final_publish before update of state on public.schedule_versions for each row execute function public.cp_fixture_reject_final_publish();");
 await role(owner);const beforeFailure=await counts();await assert.rejects(publish(o,target,1,old,5),/fixture failure on final publication/);
 assert.deepEqual(await version(target),original);assert.deepEqual(await version(old),oldPublished);assert.deepEqual(await counts(),beforeFailure);
 await role(null,null);await db.exec('drop trigger cp_fixture_reject_final_publish on public.schedule_versions;drop function public.cp_fixture_reject_final_publish();');
 pass('final publish failure rolls back review, approval, archival, reservations and audit atomically');
 await role(manager);const result=await publish(o,target,1,old,5);assert.deepEqual(result,{versionId:target,revision:4,state:'published',weekStart:week,archivedVersionId:old});
 assert.equal((await version(target)).state,'published');assert.equal((await version(old)).state,'archived');
 assert.deepEqual((await val('select cp_v7_history_entries($1,$2,$3)',[o,old,6])).entries,oldEntries);
 await assert.rejects(save(old,6,{...make(),title:'Should not alter archive'}),/Draft changed or not editable/);
 await assert.rejects(publish(o,target,4,null,null),/Version changed/);
 assert.deepEqual(await val("select array_agg(action order by (details->>'revision')::int) from audit_logs where organization_id=$1 and details->>'version'=$2 and action in ('submitted_for_review','approved','published')",[o,target]),['submitted_for_review','approved','published']);
 pass('manager draft quick action executes real review+approval+publish; old publication immutable and archived, all audit stages remain');
 const under=await create();await save(under,0,make());await q('select cp_review($1,$2,$3)',[o,under,1]);
 const pr=await preview(o,under,2);assert.equal(pr.state,'under_review');assert.equal((await publish(o,under,2,target,4)).revision,4);
 const approved=await create();await save(approved,0,make());await q('select cp_review($1,$2,$3)',[o,approved,1]);assert.equal(await val('select cp_approve($1,$2,$3)',[o,approved,2]),3);
 assert.equal((await preview(o,approved,3)).state,'approved');assert.equal((await publish(o,approved,3,under,4)).revision,4);
 pass('under-review quick action performs two remaining transitions; approved quick action performs one');
 const empty=await create();assert.equal((await preview(o,empty,0)).sessionCount,0);await assert.rejects(publish(o,empty,0,approved,4),/at least one planned session/);
 assert.equal((await version(empty)).state,'draft');assert.equal((await version(approved)).state,'published');
 pass('accidental empty-draft quick replacement blocked');
 console.log('PASS '+checks+' V7 easy publication assertion groups');
}finally{await db.close()}
