-- Additive native-only scheduler jobs for colocating the Logic and Main editions.
-- Existing Main scheduler RPCs, worker callbacks, tables, automation and ACLs are untouched.
-- Common schedule_versions revision checks and cp_lock_org retain draft authority.
-- No requests or lease tokens may be read directly by browser or service_role.
begin;
create table public.logic_generation_jobs(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 draft_id uuid not null,
 expected_revision integer not null check(expected_revision>=0),
 created_by uuid not null references auth.users(id) on delete cascade,
 status text not null default 'queued' check(status in ('queued','running','optimal','feasible','infeasible','timeout','cancelled','error')),
 progress integer not null default 0 check(progress between 0 and 100),
 request jsonb not null,
 result jsonb,
 error text,
 attempt integer not null default 0 check(attempt between 0 and 3),
 lease_token uuid,
 lease_until timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(organization_id,draft_id) references public.schedule_versions(organization_id,id) on delete cascade
);
create index logic_generation_jobs_org_draft_created_idx on public.logic_generation_jobs(organization_id,draft_id,created_at desc);
create index logic_generation_jobs_active_idx on public.logic_generation_jobs(organization_id,status,lease_until)
 where status in ('queued','running');
alter table public.logic_generation_jobs enable row level security;
revoke all on table public.logic_generation_jobs from public,anon,authenticated,service_role;

create function public.cp_logic_scheduler_job_projection(j public.logic_generation_jobs) returns jsonb
language sql stable set search_path=public,pg_temp as $$
 select jsonb_build_object('id',j.id,'draftId',j.draft_id,'revision',j.expected_revision,
 'status',j.status,'progress',j.progress,'result',j.result,'error',j.error,'attempt',j.attempt,
 'createdAt',j.created_at,'updatedAt',j.updated_at,'retryAt',j.lease_until,
 'clientRequestId',case when j.request->>'clientRequestId'~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                         then j.request->>'clientRequestId' else null end);
$$;

create function public.cp_logic_scheduler_create(o uuid,v uuid,expected int,payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare j logic_generation_jobs; ver schedule_versions; stale logic_generation_jobs;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.state<>'draft' or ver.revision<>expected then raise exception 'Draft changed or not editable';end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4000000 then raise exception 'Invalid or oversized generation request';end if;
 if payload->>'draftId' is distinct from v::text or payload->>'revision' is distinct from expected::text
    or payload->>'weekStart' is distinct from ver.week_start::text then raise exception 'Request draft, revision or week mismatch';end if;
 -- Deduplicate retried create for this same draft/revision. An active request
 -- after a newer edit is stale and is not allowed to publish a result.
 select * into j from logic_generation_jobs where organization_id=o and draft_id=v and expected_revision=expected
 and status in ('queued','running') order by created_at desc limit 1 for update;
 if found then return cp_logic_scheduler_job_projection(j);end if;
 update logic_generation_jobs set status='cancelled',progress=100,error='Draft changed; generation superseded',request='{}'::jsonb,
  lease_token=null,lease_until=null,updated_at=now()
  where organization_id=o and draft_id=v and expected_revision<>expected and status in ('queued','running');
 -- Abandoned requests cannot permanently consume the organization's slots.
 update logic_generation_jobs set status='error',progress=100,error='Abandoned scheduler request; start a new generation',
  request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now()
  where organization_id=o and status in ('queued','running') and updated_at<now()-interval '30 minutes'
   and (lease_until is null or lease_until<=now());
 if (select count(*) from logic_generation_jobs where organization_id=o and status in ('queued','running'))>=2 then
  raise exception 'Two active generation jobs already exist';
 end if;
 -- Bounded retention for the organization only: keep 100 terminal records,
 -- and purge old terminal results after 30 days on the next explicit create.
 delete from logic_generation_jobs where organization_id=o and status not in ('queued','running')
  and (updated_at<now()-interval '30 days' or id in (select id from logic_generation_jobs
     where organization_id=o and status not in ('queued','running') order by updated_at desc,id offset 100));
 insert into logic_generation_jobs(organization_id,draft_id,expected_revision,created_by,request)
 values(o,v,expected,auth.uid(),payload) returning * into j;
 return cp_logic_scheduler_job_projection(j);
end$$;

create function public.cp_logic_scheduler_status(o uuid,jid uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare j logic_generation_jobs;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into j from logic_generation_jobs where organization_id=o and id=jid;
 if not found then return null;end if;
 return cp_logic_scheduler_job_projection(j);
end$$;

create function public.cp_logic_scheduler_list(o uuid,v uuid default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg((cp_logic_scheduler_job_projection(j)-'result') order by j.created_at desc) from (
  select * from logic_generation_jobs where organization_id=o and (v is null or draft_id=v)
  order by created_at desc limit 20) j),'[]'::jsonb);
end$$;

create function public.cp_logic_scheduler_cancel(o uuid,jid uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare j logic_generation_jobs;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into j from logic_generation_jobs where organization_id=o and id=jid for update;
 if not found then return null;end if;
 if j.status in ('queued','running') then
  -- Native cancellation rejects all subsequent terminal worker callbacks.
  update logic_generation_jobs set status='cancelled',progress=100,request='{}'::jsonb,
   lease_token=null,lease_until=null,updated_at=now() where id=j.id returning * into j;
 end if;
 return cp_logic_scheduler_job_projection(j);
end$$;

-- Internal helper: one join for restoring unchanged entry records after the
-- external worker receives redacted titles. It is never executable by browsers.
create function public.cp_logic_scheduler_restore_entries(original jsonb,output jsonb) returns jsonb
language sql immutable set search_path=public,pg_temp as $$
 with old as (select distinct on (value->>'id') value->>'id' as id,value from jsonb_array_elements(coalesce(original,'[]'::jsonb))
              where value->>'id' is not null order by value->>'id')
 select coalesce(jsonb_agg(coalesce(old.value,e.value) order by e.ord),'[]'::jsonb)
 from jsonb_array_elements(output) with ordinality e(value,ord) left join old on old.id=e.value->>'id';
$$;

-- The following RPCs are service-role-only, including if hosted auto-grants are enabled.
-- A lost host can be leased again. The lease is an unguessable per-attempt token.
create function public.cp_logic_scheduler_claim(o uuid,jid uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare j logic_generation_jobs; current_ver schedule_versions;
begin
 select * into j from logic_generation_jobs where organization_id=o and id=jid for update;
 if not found or j.status not in ('queued','running') then return null;end if;
 if j.lease_until is not null and j.lease_until>now() then return null;end if;
 select * into current_ver from schedule_versions where organization_id=o and id=j.draft_id;
 if not found or current_ver.state<>'draft' or current_ver.revision<>j.expected_revision then
  update logic_generation_jobs set status='cancelled',progress=100,error='Draft changed before generation could resume',
   request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now() where id=j.id;
  return null;
 end if;
 if j.attempt>=3 then
  update logic_generation_jobs set status='error',progress=100,error='Scheduler unavailable after three dispatch attempts; start a new generation',
   request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now() where id=j.id;
  return null;
 end if;
 update logic_generation_jobs set status='running',progress=5,attempt=attempt+1,lease_token=gen_random_uuid(),
  lease_until=now()+interval '5 minutes',updated_at=now(),error=null where id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'draftId',j.draft_id,'lease',j.lease_token,'request',j.request,
   'attempt',j.attempt,'revision',j.expected_revision);
end$$;

create function public.cp_logic_scheduler_cancel_lease(o uuid,jid uuid) returns uuid
language sql stable security definer set search_path=public,pg_temp as $$
 select lease_token from logic_generation_jobs where organization_id=o and id=jid and status='cancelled';
$$;

create function public.cp_logic_scheduler_worker_update(o uuid,jid uuid,lease uuid,phase text,pct int,payload jsonb default null,failure text default null) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare j logic_generation_jobs; terminal boolean; restored jsonb; alt jsonb; ver schedule_versions;
begin
 select * into j from logic_generation_jobs where organization_id=o and id=jid for update;
 if not found or j.status not in ('queued','running') or j.lease_token is distinct from lease or lease is null then return false;end if;
 if phase not in ('running','optimal','feasible','infeasible','timeout','cancelled','error') then raise exception 'Invalid worker phase';end if;
 terminal:=phase<>'running';
 if terminal then
  select * into ver from schedule_versions where organization_id=o and id=j.draft_id;
  if not found or ver.state<>'draft' or ver.revision<>j.expected_revision then
   phase:='cancelled';payload:=null;failure:='Draft changed while generation ran; regenerate';
  end if;
 end if;
 if payload is not null then
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4000000 then raise exception 'Invalid or oversized worker result';end if;
  if payload->>'revision' is distinct from j.expected_revision::text or payload->>'status' is distinct from phase then raise exception 'Worker result revision or status mismatch';end if;
  if jsonb_typeof(payload->'entries') is distinct from 'array' or jsonb_array_length(payload->'entries')>10000 then raise exception 'Invalid worker result entries';end if;
  -- The worker gets redacted existing titles. Restore exact original records
  -- by ID from the tenant's stored request; newly generated IDs are untouched.
  payload:=jsonb_set(payload,'{entries}',cp_logic_scheduler_restore_entries(j.request->'existing',payload->'entries'));
  if jsonb_typeof(payload->'alternatives')='array' then
   if jsonb_array_length(payload->'alternatives')>3 then raise exception 'Too many worker alternatives';end if;
   restored:='[]'::jsonb;
   for alt in select value from jsonb_array_elements(payload->'alternatives') loop
    if jsonb_typeof(alt->'entries') is distinct from 'array' or jsonb_array_length(alt->'entries')>10000 then raise exception 'Invalid worker alternative entries';end if;
    alt:=jsonb_set(alt,'{entries}',cp_logic_scheduler_restore_entries(j.request->'existing',alt->'entries'));
    restored:=restored||jsonb_build_array(alt);
   end loop;
   payload:=jsonb_set(payload,'{alternatives}',restored);
  end if;
 end if;
 if phase in ('optimal','feasible') and payload is null then raise exception 'Successful worker result required';end if;
 update logic_generation_jobs set status=phase,progress=case when terminal then 100 else greatest(progress,least(99,greatest(0,coalesce(pct,5)))) end,
  result=case when terminal then payload else null end,error=case when terminal then left(failure,500) else null end,
  request=case when terminal then '{}'::jsonb else request end,
  lease_token=case when terminal then null else lease_token end,
  lease_until=case when terminal then null else lease_until end,updated_at=now()
  where id=j.id;
 return true;
end$$;

revoke all on function public.cp_logic_scheduler_job_projection(public.logic_generation_jobs),public.cp_logic_scheduler_restore_entries(jsonb,jsonb),
 public.cp_logic_scheduler_create(uuid,uuid,int,jsonb),public.cp_logic_scheduler_status(uuid,uuid),
 public.cp_logic_scheduler_list(uuid,uuid),public.cp_logic_scheduler_cancel(uuid,uuid),
 public.cp_logic_scheduler_claim(uuid,uuid),public.cp_logic_scheduler_cancel_lease(uuid,uuid),
 public.cp_logic_scheduler_worker_update(uuid,uuid,uuid,text,int,jsonb,text)
 from public,anon,authenticated,service_role;
grant execute on function public.cp_logic_scheduler_create(uuid,uuid,int,jsonb),public.cp_logic_scheduler_status(uuid,uuid),
 public.cp_logic_scheduler_list(uuid,uuid),public.cp_logic_scheduler_cancel(uuid,uuid) to authenticated;
-- service_role exists on Supabase; disposable local emulators may omit it.
do $$begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.cp_logic_scheduler_claim(uuid,uuid),public.cp_logic_scheduler_cancel_lease(uuid,uuid),
    public.cp_logic_scheduler_worker_update(uuid,uuid,uuid,text,int,jsonb,text) to service_role;
 end if;
end$$;
commit;
