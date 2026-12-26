-- V8 opt-in weekly drafts; both editions share a single engine choice and week key.
-- No migration-time scheduling, no publication, no credentials, no live cron jobs.
begin;
create table public.v8_weekly_settings(
 organization_id uuid primary key references public.organizations on delete cascade,
 enabled boolean not null default false,
 engine text not null default 'logic' check(engine in ('python','logic')),
 weekday int not null default 5 check(weekday between 1 and 7),
 hour int not null default 18 check(hour between 0 and 23),
 minute int not null default 0 check(minute between 0 and 59),
 timezone text not null,
 next_run_at timestamptz,
 updated_at timestamptz not null default now()
);
create table public.v8_weekly_runs(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations on delete cascade,
 week_start date not null check(extract(isodow from week_start)=1),
 engine text not null check(engine in ('python','logic')),
 state text not null default 'pending' check(state in ('pending','queued','ready','skipped','error','cancelled')),
 draft_id uuid,
 main_job_id uuid references public.generation_jobs(id) on delete set null,
 logic_job_id uuid references public.logic_generation_jobs(id) on delete set null,
 expected_revision int,
 input_digest text,
 message text,
 entry_count int,
 unmet_count int,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,week_start),
 check((engine='python' and logic_job_id is null) or (engine='logic' and main_job_id is null)),
 foreign key(organization_id,draft_id) references public.schedule_versions(organization_id,id) on delete cascade
);
create index v8_weekly_due on public.v8_weekly_settings(engine,next_run_at) where enabled;
create index v8_weekly_pending on public.v8_weekly_runs(engine,state,updated_at) where state in ('pending','queued');
create unique index v8_weekly_main_job on public.v8_weekly_runs(main_job_id) where main_job_id is not null;
create unique index v8_weekly_logic_job on public.v8_weekly_runs(logic_job_id) where logic_job_id is not null;
alter table public.v8_weekly_settings enable row level security;
alter table public.v8_weekly_runs enable row level security;
revoke all on table public.v8_weekly_settings,public.v8_weekly_runs from public,anon,authenticated,service_role;

create function public.cp_v8_weekly_next(tz text,d int,h int,mi int,at_time timestamptz) returns timestamptz
language plpgsql stable set search_path=public,pg_temp as $$
declare local_now timestamp:=at_time at time zone tz; candidate timestamp;
begin
 candidate:=date_trunc('day',local_now)+((d-extract(isodow from local_now)::int+7)%7)*interval '1 day'+h*interval '1 hour'+mi*interval '1 minute';
 if candidate at time zone tz<=at_time then candidate:=candidate+interval '7 days';end if;
 return candidate at time zone tz;
end$$;

-- Legacy clients may still open the old V7 site. A manager cannot enable its
-- weekly trigger while the V8 weekly trigger is enabled for the same tenant.
create function public.cp_v8_guard_legacy_weekly() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_lock_org(new.organization_id);
 if new.weekly_enabled and exists(select 1 from v8_weekly_settings where organization_id=new.organization_id and enabled) then
  raise exception 'V8 weekly automation is enabled; change its settings in V8';
 end if;
 return new;
end$$;
create trigger cp_v8_guard_legacy_weekly before insert or update of weekly_enabled on public.scheduling_automation_settings
for each row execute function public.cp_v8_guard_legacy_weekly();

create function public.cp_v8_set_weekly(o uuid,enabled_arg boolean,engine_arg text,d int,h int,mi int,tz text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 if enabled_arg is null or engine_arg is null or engine_arg not in ('python','logic') or d is null or d not between 1 and 7 or
 h is null or h not between 0 and 23 or mi is null or mi not between 0 and 59 or tz is null or length(tz)>100 or
 not exists(select 1 from pg_timezone_names where name=tz) then raise exception 'Invalid weekly schedule or timezone';end if;
 if enabled_arg then
  update scheduling_automation_settings set weekly_enabled=false,next_run_at=null where organization_id=o and weekly_enabled;
 end if;
 insert into v8_weekly_settings(organization_id,enabled,engine,weekday,hour,minute,timezone,next_run_at)
 values(o,enabled_arg,engine_arg,d,h,mi,tz,case when enabled_arg then cp_v8_weekly_next(tz,d,h,mi,now()) end)
 on conflict(organization_id) do update set enabled=excluded.enabled,engine=excluded.engine,weekday=excluded.weekday,
 hour=excluded.hour,minute=excluded.minute,timezone=excluded.timezone,next_run_at=excluded.next_run_at,updated_at=now();
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v8_weekly_configured',
  jsonb_build_object('enabled',enabled_arg,'engine',engine_arg,'weekday',d,'hour',h,'minute',mi,'timezone',tz));
end$$;

create function public.cp_v8_weekly_overview(o uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_manager(o) then raise exception 'Manager required';end if;
 return jsonb_build_object(
  'settings',coalesce((select jsonb_build_object('enabled',enabled,'engine',engine,'weekday',weekday,'hour',hour,'minute',minute,'timezone',timezone,'nextRunAt',next_run_at)
    from v8_weekly_settings where organization_id=o),jsonb_build_object('enabled',false,'engine','logic','weekday',5,'hour',18,'minute',0,
      'timezone',(select timezone from organization_settings where organization_id=o))),
  'legacyEnabled',coalesce((select weekly_enabled from scheduling_automation_settings where organization_id=o),false),
  'runs',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'weekStart',r.week_start,'engine',r.engine,'state',r.state,'draftId',r.draft_id,
   'entryCount',r.entry_count,'unmetCount',r.unmet_count,'message',r.message,'createdAt',r.created_at,
   'updatedAt',r.updated_at,'jobStatus',coalesce(j.status,l.status)) order by r.created_at desc)
   from (select * from v8_weekly_runs where organization_id=o order by created_at desc,id limit 30) r
    left join generation_jobs j on j.organization_id=o and j.id=r.main_job_id
    left join logic_generation_jobs l on l.organization_id=o and l.id=r.logic_job_id),'[]'::jsonb));
end$$;

create function public.cp_v8_weekly_notify(o uuid,rid uuid,phase text,headline text,body text) returns void
language sql security definer set search_path=public,pg_temp as $$
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 select o,user_id,'v8-weekly:'||rid::text||':'||phase,headline,body from organization_members
 where organization_id=o and role in ('owner','academic_manager') on conflict do nothing;
$$;

-- Build from current, tenant-scoped master data; current calendar blocks and
-- previous published week are already in cp_automation_request. Do not clone
-- last week's classes/exams blindly; prior placement is a soft preference.
create function public.cp_v8_weekly_payload(o uuid,v uuid,w date,rev int) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select cp_automation_request(o,v,w,rev,'[]'::jsonb,'fill','[]'::jsonb)
  ||jsonb_build_object('mode','fill','alternativeCount',1);
$$;

-- Stable digest disregards order of master row lists; ordering is immaterial
-- to the actual resources. Sort JSON array objects for deterministic replay.
create function public.cp_v8_weekly_digest(payload jsonb) returns text
language sql immutable set search_path=public,pg_temp as $$
 select md5(coalesce(jsonb_object_agg(key,case when jsonb_typeof(value)='array'
 then coalesce((select jsonb_agg(x order by x::text) from jsonb_array_elements(value) x),'[]'::jsonb) else value end),'{}')::text)
 from jsonb_each(payload);
$$;

create function public.cp_v8_weekly_prepare(rid uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r v8_weekly_runs;s v8_weekly_settings;w date;v uuid;rev int;jid uuid;actor_id uuid;payload jsonb;
begin
 select * into r from v8_weekly_runs where id=rid;
 if not found then return;end if;
 perform cp_lock_org(r.organization_id);
 select * into r from v8_weekly_runs where id=rid for update;
 if r.state<>'pending' then return;end if;
 select * into s from v8_weekly_settings where organization_id=r.organization_id;
 select date_trunc('week',now() at time zone timezone)::date+7 into w from organization_settings where organization_id=r.organization_id;
 if not found or not coalesce(s.enabled,false) or s.engine<>r.engine or r.week_start<>w then
  update v8_weekly_runs set state='skipped',message='Automation disabled, engine changed, or scheduled week is no longer next week',updated_at=now() where id=rid;return;
 end if;
 if exists(select 1 from schedule_versions where organization_id=r.organization_id and week_start=r.week_start and state<>'archived') then
  update v8_weekly_runs set state='skipped',message='An existing timetable covers this week; open it in Studio',updated_at=now() where id=rid;
  perform cp_v8_weekly_notify(r.organization_id,rid,'skipped','Weekly draft not recreated','A timetable already covers '||r.week_start||'. Nothing was overwritten.');return;
 end if;
 select user_id into actor_id from organization_members where organization_id=r.organization_id and role in ('owner','academic_manager') order by (role='owner') desc,user_id limit 1;
 if actor_id is null or not exists(select 1 from batch_lecture_requirements where organization_id=r.organization_id and count>0) then
  update v8_weekly_runs set state='error',message='Configure active academic manager and verified weekly lecture requirements',updated_at=now() where id=rid;
  perform cp_v8_weekly_notify(r.organization_id,rid,'error','Weekly generation needs setup','Configure lecture requirements and manager access; generate manually after setup.');return;
 end if;
 -- Same engine's existing bounded worker capacity and lease rules still apply.
 if r.engine='python' then
  update generation_jobs set status='error',progress=100,error='Abandoned scheduler request',request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now()
  where organization_id=r.organization_id and status in ('queued','running') and updated_at<now()-interval '30 minutes' and (lease_until is null or lease_until<=now());
  if (select count(*) from generation_jobs where organization_id=r.organization_id and status in ('queued','running'))>=2 then return;end if;
 else
  update logic_generation_jobs set status='error',progress=100,error='Abandoned scheduler request',request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now()
  where organization_id=r.organization_id and status in ('queued','running') and updated_at<now()-interval '30 minutes' and (lease_until is null or lease_until<=now());
  if (select count(*) from logic_generation_jobs where organization_id=r.organization_id and status in ('queued','running'))>=2 then return;end if;
 end if;
 insert into schedule_versions(organization_id,week_start,state) values(r.organization_id,r.week_start,'draft') returning id,revision into v,rev;
 payload:=cp_v8_weekly_payload(r.organization_id,v,r.week_start,rev);
 if octet_length(payload::text)>1000000 then raise exception 'Weekly request exceeds scheduler worker limit';end if;
 if r.engine='python' then
  insert into generation_jobs(organization_id,draft_id,expected_revision,created_by,request) values(r.organization_id,v,rev,actor_id,payload) returning id into jid;
  update v8_weekly_runs set main_job_id=jid where id=rid;
 else
  insert into logic_generation_jobs(organization_id,draft_id,expected_revision,created_by,request) values(r.organization_id,v,rev,actor_id,payload) returning id into jid;
  update v8_weekly_runs set logic_job_id=jid where id=rid;
 end if;
 update v8_weekly_runs set draft_id=v,expected_revision=rev,input_digest=cp_v8_weekly_digest(payload),state='queued',
 message='Draft generation queued; manager review required after completion',updated_at=now() where id=rid;
 insert into audit_logs(organization_id,actor,action,details) values(r.organization_id,null,'v8_weekly_draft_created',jsonb_build_object('version',v,'run',rid,'engine',r.engine));
end$$;

-- Terminal solver output is applied automatically ONLY to this run's still-empty
-- unchanged draft, after current master-data and whole-schedule SQL validation.
-- Never call review, approve or publish. Errors roll back the entire apply.
create function public.cp_v8_weekly_finalize(rid uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r v8_weekly_runs;d schedule_versions;j_status text;j_result jsonb;j_rev int;j_draft uuid;job_updated timestamptz;job_lease timestamptz;entries jsonb;e jsonb;n int;missing int;
begin
 select * into r from v8_weekly_runs where id=rid;if not found then return;end if;
 perform cp_lock_org(r.organization_id);
 select * into r from v8_weekly_runs where id=rid for update;
 if r.state<>'queued' then return;end if;
 if r.engine='python' then
  select status,result,expected_revision,draft_id,updated_at,lease_until into j_status,j_result,j_rev,j_draft,job_updated,job_lease from generation_jobs where organization_id=r.organization_id and id=r.main_job_id;
 else
  select status,result,expected_revision,draft_id,updated_at,lease_until into j_status,j_result,j_rev,j_draft,job_updated,job_lease from logic_generation_jobs where organization_id=r.organization_id and id=r.logic_job_id;
 end if;
 if j_status in ('queued','running') then
  if job_updated>=now()-interval '30 minutes' or job_lease>now() then return;end if;
  -- Expired abandoned jobs cannot indefinitely reserve the scheduled draft.
  if r.engine='python' then
   update generation_jobs set status='error',progress=100,error='Automatic generation worker did not respond',request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now()
   where organization_id=r.organization_id and id=r.main_job_id and status in ('queued','running') and updated_at<now()-interval '30 minutes' and (lease_until is null or lease_until<=now());
  else
   update logic_generation_jobs set status='error',progress=100,error='Automatic generation worker did not respond',request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now()
   where organization_id=r.organization_id and id=r.logic_job_id and status in ('queued','running') and updated_at<now()-interval '30 minutes' and (lease_until is null or lease_until<=now());
  end if;
  if not found then return;end if;
  j_status:='error';
 end if;
 if j_status is null or j_status not in ('optimal','feasible') then
  update v8_weekly_runs set state='error',message='No valid result: '||coalesce(j_status,'job missing')||'. Review the draft and generate manually.',updated_at=now() where id=rid;
  perform cp_v8_weekly_notify(r.organization_id,rid,'error','Weekly generation needs attention','No valid result for '||r.week_start||'. Open Studio, inspect requirements or retry manually.');return;
 end if;
 select * into d from schedule_versions where organization_id=r.organization_id and id=r.draft_id for update;
 if not found or d.state<>'draft' or d.revision<>r.expected_revision or j_rev is distinct from d.revision or j_draft is distinct from d.id or
 exists(select 1 from schedule_entries where organization_id=r.organization_id and version_id=r.draft_id) then
  raise exception 'Draft changed';
 end if;
 if not exists(select 1 from organization_members where organization_id=r.organization_id and role in ('owner','academic_manager')) then raise exception 'Manager missing';end if;
 if cp_v8_weekly_digest(cp_v8_weekly_payload(r.organization_id,d.id,r.week_start,d.revision)) is distinct from r.input_digest then raise exception 'Master data or source pattern changed';end if;
 if j_result->>'status' is distinct from j_status or j_result->>'revision' is distinct from d.revision::text or
 jsonb_typeof(j_result->'entries') is distinct from 'array' or jsonb_typeof(j_result->'conflicts') is distinct from 'array' or
 jsonb_array_length(j_result->'conflicts')<>0 or jsonb_typeof(j_result->'unmet') is distinct from 'array' then raise exception 'Invalid generation result';end if;
 entries:=j_result->'entries';n:=jsonb_array_length(entries);
 if n=0 or n>10000 or (select count(distinct x->>'id') from jsonb_array_elements(entries) x)<>n then raise exception 'Empty or invalid generation entries';end if;
 if exists(select 1 from jsonb_array_elements(entries) x where x->>'status' is distinct from 'scheduled' or coalesce((x->>'locked')::boolean,false)) then raise exception 'Unexpected generated entry status';end if;
 select coalesce(sum((u->>'count')::integer),0)::int into missing from jsonb_array_elements(j_result->'unmet') u;
 if missing<0 then raise exception 'Invalid unmet count';end if;
 for e in select value from jsonb_array_elements(entries) loop
  perform cp_write_entry(r.organization_id,d.id,e);
 end loop;
 perform cp_assert_version(r.organization_id,d.id);
 perform cp_bump_version(r.organization_id,d.id,'v8_weekly_draft_generated',jsonb_build_object('run',rid,'added',n,'unmet',missing,'engine',r.engine));
 update v8_weekly_runs set state='ready',entry_count=n,unmet_count=missing,message='Draft ready; manager must review and approve before publishing',updated_at=now() where id=rid;
 perform cp_v8_weekly_notify(r.organization_id,rid,'ready','Next week timetable ready for review','Draft for '||r.week_start||' contains '||n||' sessions and '||missing||' unmet lectures. No timetable was published.');
end$$;

-- Service function only. One immutable shared org/week row; engine choice is
-- captured at enqueue. A later config change cannot dispatch the other engine
-- or create a duplicate draft for that week.
create function public.cp_v8_weekly_tick(which_engine text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare s record;r record;w date;
begin
 if which_engine is null or which_engine not in ('python','logic') then raise exception 'Invalid engine';end if;
 if not pg_try_advisory_xact_lock(hashtextextended('chronoplan-scheduling-automation-tick',0)) then return '[]'::jsonb;end if;
 for s in select organization_id from v8_weekly_settings where enabled and engine=which_engine and next_run_at<=now() order by next_run_at limit 20 loop
  perform cp_lock_org(s.organization_id);
  if exists(select 1 from v8_weekly_settings where organization_id=s.organization_id and enabled and engine=which_engine and next_run_at<=now()) then
   select date_trunc('week',now() at time zone timezone)::date+7 into w from organization_settings where organization_id=s.organization_id;
   insert into v8_weekly_runs(organization_id,week_start,engine) values(s.organization_id,w,which_engine) on conflict(organization_id,week_start) do nothing;
   update v8_weekly_settings set next_run_at=cp_v8_weekly_next(timezone,weekday,hour,minute,now()),updated_at=now() where organization_id=s.organization_id;
  end if;
 end loop;
 for r in select id,organization_id,state from v8_weekly_runs where engine=which_engine and state in ('pending','queued') order by created_at limit 20 loop
  begin
   if r.state='pending' then perform cp_v8_weekly_prepare(r.id);else perform cp_v8_weekly_finalize(r.id);end if;
  exception when others then
   -- No partial entries or draft creation survive the subtransaction; report
   -- a conservative actionable error rather than raw SQL/private payload.
   update v8_weekly_runs set state='error',message='Draft or master data changed, or validation failed. Review Studio; retry manually.',updated_at=now() where id=r.id and state in ('pending','queued');
   perform cp_v8_weekly_notify(r.organization_id,r.id,'error','Weekly draft could not be completed','Review the draft and current master data; no timetable was published.');
  end;
 end loop;
 if which_engine='python' then
  return coalesce((select jsonb_agg(jsonb_build_object('organizationId',x.organization_id,'id',x.id)) from (
   select j.organization_id,j.id from generation_jobs j join v8_weekly_runs ar on ar.main_job_id=j.id and ar.organization_id=j.organization_id
   where ar.state='queued' and ar.engine='python' and j.status in ('queued','running') and (j.lease_until is null or j.lease_until<=now()) order by j.created_at limit 8) x),'[]'::jsonb);
 else
  return coalesce((select jsonb_agg(jsonb_build_object('organizationId',x.organization_id,'id',x.id)) from (
   select j.organization_id,j.id from logic_generation_jobs j join v8_weekly_runs ar on ar.logic_job_id=j.id and ar.organization_id=j.organization_id
   where ar.state='queued' and ar.engine='logic' and j.status in ('queued','running') and (j.lease_until is null or j.lease_until<=now()) order by j.created_at limit 1) x),'[]'::jsonb);
 end if;
end$$;

create function public.cp_v8_weekly_cancel(o uuid,rid uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r v8_weekly_runs;
begin
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 select * into r from v8_weekly_runs where organization_id=o and id=rid for update;
 if not found or r.state not in ('pending','queued') then raise exception 'Run unavailable';end if;
 if r.main_job_id is not null then perform cp_scheduler_cancel(o,r.main_job_id);end if;
 if r.logic_job_id is not null then perform cp_logic_scheduler_cancel(o,r.logic_job_id);end if;
 update v8_weekly_runs set state='cancelled',message='Cancelled; any draft remains untouched',updated_at=now() where id=rid;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v8_weekly_cancelled',jsonb_build_object('run',rid));
end$$;

-- Protect automation jobs from ordinary generation UI deduplication and
-- manual generation controls; the V8 manager surface owns their lifecycle.

create or replace function public.cp_scheduler_create(o uuid,v uuid,expected int,payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare j generation_jobs; ver schedule_versions; stale generation_jobs;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 if exists(select 1 from v8_weekly_runs where organization_id=o and draft_id=v and state in ('pending','queued')) then raise exception 'Automatic weekly generation is running; cancel or wait before generating manually';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.state<>'draft' or ver.revision<>expected then raise exception 'Draft changed or not editable';end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4000000 then raise exception 'Invalid or oversized generation request';end if;
 if payload->>'draftId' is distinct from v::text or payload->>'revision' is distinct from expected::text
    or payload->>'weekStart' is distinct from ver.week_start::text then raise exception 'Request draft, revision or week mismatch';end if;
 -- Deduplicate retried create for this same draft/revision. An active request
 -- after a newer edit is stale and is not allowed to publish a result.
 select * into j from generation_jobs where organization_id=o and draft_id=v and expected_revision=expected
 and status in ('queued','running') order by created_at desc limit 1 for update;
 if found then return cp_scheduler_job_projection(j);end if;
 update generation_jobs set status='cancelled',progress=100,error='Draft changed; generation superseded',request='{}'::jsonb,
  lease_token=null,lease_until=null,updated_at=now()
  where organization_id=o and draft_id=v and expected_revision<>expected and status in ('queued','running');
 -- Abandoned requests cannot permanently consume the organization's slots.
 update generation_jobs set status='error',progress=100,error='Abandoned scheduler request; start a new generation',
  request='{}'::jsonb,lease_token=null,lease_until=null,updated_at=now()
  where organization_id=o and status in ('queued','running') and updated_at<now()-interval '30 minutes'
   and (lease_until is null or lease_until<=now());
 if (select count(*) from generation_jobs where organization_id=o and status in ('queued','running'))>=2 then
  raise exception 'Two active generation jobs already exist';
 end if;
 -- Bounded retention for the organization only: keep 100 terminal records,
 -- and purge old terminal results after 30 days on the next explicit create.
 delete from generation_jobs where organization_id=o and status not in ('queued','running')
  and not exists(select 1 from v8_weekly_runs r where r.organization_id=o and r.main_job_id=generation_jobs.id and r.state='queued')
  and (updated_at<now()-interval '30 days' or id in (select id from generation_jobs
     where organization_id=o and status not in ('queued','running') order by updated_at desc,id offset 100));
 insert into generation_jobs(organization_id,draft_id,expected_revision,created_by,request)
 values(o,v,expected,auth.uid(),payload) returning * into j;
 return cp_scheduler_job_projection(j);
end$$;

create or replace function public.cp_logic_scheduler_create(o uuid,v uuid,expected int,payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare j logic_generation_jobs; ver schedule_versions; stale logic_generation_jobs;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 if exists(select 1 from v8_weekly_runs where organization_id=o and draft_id=v and state in ('pending','queued')) then raise exception 'Automatic weekly generation is running; cancel or wait before generating manually';end if;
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
  and not exists(select 1 from v8_weekly_runs r where r.organization_id=o and r.logic_job_id=logic_generation_jobs.id and r.state='queued')
  and (updated_at<now()-interval '30 days' or id in (select id from logic_generation_jobs
     where organization_id=o and status not in ('queued','running') order by updated_at desc,id offset 100));
 insert into logic_generation_jobs(organization_id,draft_id,expected_revision,created_by,request)
 values(o,v,expected,auth.uid(),payload) returning * into j;
 return cp_logic_scheduler_job_projection(j);
end$$;

create or replace function public.cp_scheduler_list(o uuid,v uuid default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg((cp_scheduler_job_projection(j)-'result') order by j.created_at desc) from (
  select * from generation_jobs j where j.organization_id=o and (v is null or j.draft_id=v)
  and not exists(select 1 from scheduling_automation_runs r where r.organization_id=o and r.job_id=j.id)
  and not exists(select 1 from v8_weekly_runs r where r.organization_id=o and r.main_job_id=j.id)
  order by j.created_at desc limit 20) j),'[]'::jsonb);
end$$;

create or replace function public.cp_logic_scheduler_list(o uuid,v uuid default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg((cp_logic_scheduler_job_projection(j)-'result') order by j.created_at desc) from (
  select * from logic_generation_jobs where organization_id=o and (v is null or draft_id=v)
  and not exists(select 1 from v8_weekly_runs r where r.organization_id=o and r.logic_job_id=logic_generation_jobs.id)
  order by created_at desc limit 20) j),'[]'::jsonb);
end$$;

revoke all on function public.cp_v8_weekly_next(text,int,int,int,timestamptz),
 public.cp_v8_guard_legacy_weekly(),public.cp_v8_set_weekly(uuid,boolean,text,int,int,int,text),
 public.cp_v8_weekly_overview(uuid),public.cp_v8_weekly_notify(uuid,uuid,text,text,text),
 public.cp_v8_weekly_payload(uuid,uuid,date,int),public.cp_v8_weekly_digest(jsonb),public.cp_v8_weekly_prepare(uuid),
 public.cp_v8_weekly_finalize(uuid),public.cp_v8_weekly_tick(text),public.cp_v8_weekly_cancel(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.cp_v8_set_weekly(uuid,boolean,text,int,int,int,text),public.cp_v8_weekly_overview(uuid),public.cp_v8_weekly_cancel(uuid,uuid) to authenticated;
grant execute on function public.cp_v8_weekly_tick(text) to service_role;
commit;
