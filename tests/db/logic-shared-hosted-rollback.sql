-- Run only AFTER 035, against the verified ChronoPlan project. All fixture rows
-- are created under a PL/pgSQL subtransaction that deliberately rolls back.
-- Unexpected assertion/error propagates and rolls back all changes. No real
-- tenant, timetable or Auth account is read or modified. This is not an HTTP test.
do $fixture$
declare
 u uuid:='9162f34c-f6d0-4ee5-9ef0-243e954ae5c4';
 outsider uuid:='9162f34c-f6d0-4ee5-9ef0-243e954ae5c5';
 o uuid; v uuid; foreign_o uuid; br uuid:=gen_random_uuid(); batch uuid:=gen_random_uuid(); typ uuid:=gen_random_uuid();
 main_id uuid; native_id uuid; ml uuid; nl uuid; cid uuid:=gen_random_uuid(); aid uuid:=gen_random_uuid(); bid uuid:=gen_random_uuid();
 w date:='2099-01-05'; -- Monday, isolated fixture.
 request jsonb; j jsonb; mr jsonb; nr jsonb; ea jsonb; eb jsonb;
 blocked boolean;
begin
 if extract(isodow from w)<>1 then raise exception 'Fixture date not Monday'; end if;
 if exists(select 1 from auth.users where id in (u,outsider)) then raise exception 'Fixture ID already in use';end if;
 begin
  insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data)
  values(u,'cp-cohost-9162f34c-a@example.invalid','authenticated','authenticated',now(),'{}'::jsonb),
        (outsider,'cp-cohost-9162f34c-b@example.invalid','authenticated','authenticated',now(),'{}'::jsonb);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',u::text,true);
  o:=cp_create_organization('Fictional cohost rollback test','cp-cohost-rollback-9162f34c');
  v:=cp_create_draft(o,w);
  request:=jsonb_build_object('draftId',v,'weekStart',w,'revision',0,'existing','[]'::jsonb,'clientRequestId',cid);
  j:=cp_scheduler_create(o,v,0,request);main_id:=(j->>'id')::uuid;
  j:=cp_logic_scheduler_create(o,v,0,request);native_id:=(j->>'id')::uuid;
  if main_id=native_id or j->>'clientRequestId'<>cid::text then raise exception 'Separate job IDs/correlation failed';end if;
  if jsonb_array_length(cp_scheduler_list(o,v))<>1 or jsonb_array_length(cp_logic_scheduler_list(o,v))<>1 then raise exception 'Cross-edition job list';end if;
  if cp_scheduler_status(o,native_id) is not null or cp_logic_scheduler_status(o,main_id) is not null or
     cp_scheduler_cancel(o,native_id) is not null or cp_logic_scheduler_cancel(o,main_id) is not null then raise exception 'Cross-engine action';end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  foreign_o:=cp_create_organization('Fictional outsider','cp-cohost-outside-9162f34c');
  blocked:=false;
  begin perform cp_logic_scheduler_status(o,native_id); exception when others then if sqlerrm not like '%Forbidden%' then raise;end if; blocked:=true;end;
  if not blocked or cp_logic_scheduler_status(foreign_o,native_id) is not null then raise exception 'Native tenant isolation failed';end if;
  execute 'reset role';execute 'set local role service_role';
  if cp_scheduler_claim(o,native_id) is not null or cp_logic_scheduler_claim(o,main_id) is not null then raise exception 'Cross-engine claim';end if;
  ml:=(cp_scheduler_claim(o,main_id)->>'lease')::uuid;
  nl:=(cp_logic_scheduler_claim(o,native_id)->>'lease')::uuid;
  if ml is null or nl is null or ml=nl then raise exception 'Exclusive lease failed';end if;
  if cp_scheduler_worker_update(o,native_id,nl,'error',100,null,'fictional') or
     cp_logic_scheduler_worker_update(o,main_id,ml,'error',100,null,'fictional') or
     cp_logic_scheduler_worker_update(o,native_id,ml,'error',100,null,'fictional') then raise exception 'Cross-engine callback';end if;
  execute 'reset role';execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into branches(id,organization_id,name,code) values(br,o,'Fictional branch','S');
  insert into batches(id,organization_id,name,code,branch_id) values(batch,o,'Fictional batch','B',br);
  insert into session_types(id,organization_id,name,code,teacher_required,room_required,batch_required,counts_workload) values(typ,o,'Free period','FREE',false,false,true,false);
  ea:=jsonb_build_object('id',aid,'branchId',br,'typeId',typ,'title','Fictional period A','batchIds',jsonb_build_array(batch),'teacherIds','[]'::jsonb,'roomIds','[]'::jsonb,'status','scheduled','locked',false,'start',w::text||'T09:00:00+05:30','end',w::text||'T10:00:00+05:30');
  eb:=ea||jsonb_build_object('id',bid,'title','Fictional period B','start',w::text||'T10:00:00+05:30','end',w::text||'T11:00:00+05:30');
  mr:=jsonb_build_object('status','feasible','revision',0,'entries',jsonb_build_array(ea),'conflicts','[]'::jsonb,'unmet','[]'::jsonb,'elapsedSeconds',0.01);
  nr:=mr||jsonb_build_object('entries',jsonb_build_array(eb));
  execute 'reset role';execute 'set local role service_role';
  if not cp_scheduler_worker_update(o,main_id,ml,'feasible',100,mr,null) or
     not cp_logic_scheduler_worker_update(o,native_id,nl,'feasible',100,nr,null) then raise exception 'Independent result failed';end if;
  execute 'reset role';execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',u::text,true);
  if cp_apply_generated(o,v,0,cp_logic_scheduler_status(o,native_id)->'result'->'entries')<>1 then raise exception 'Logic apply failed';end if;
  blocked:=false;
  begin
   perform cp_apply_generated(o,v,0,cp_scheduler_status(o,main_id)->'result'->'entries');
  exception when others then if sqlerrm not like '%Draft changed%' then raise;end if;blocked:=true;end;
  if not blocked then raise exception 'Main stale apply unexpectedly succeeded';end if;
  if (select count(*) from schedule_entries where version_id=v)<>1 then raise exception 'Unexpected draft contents';end if;
  execute 'reset role';
  raise exception using errcode='CP001',message='intentionally rollback fictional cohost checks';
 exception when sqlstate 'CP001' then
  -- Implicit subtransaction has rolled back both Auth rows and all academic rows,
  -- including audit logs and both job tables.
  null;
 end;
 if exists(select 1 from auth.users where id in (u,outsider)) or
    exists(select 1 from organizations where slug in ('cp-cohost-rollback-9162f34c','cp-cohost-outside-9162f34c')) then
  raise exception 'Fictional cohost fixture rollback verification failed';
 end if;
end
$fixture$;
select 'PASS: separate job IDs, tenant isolation, separate worker leases, stale cross-edition apply denied; synthetic fixture rolled back' as result;
