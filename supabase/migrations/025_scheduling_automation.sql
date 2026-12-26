-- Organisation-controlled scheduling automation. Results are review-only.
-- External dispatch is service-role-only and needs an explicitly configured cron secret.
begin;
create table public.scheduling_automation_settings(
 organization_id uuid primary key references public.organizations on delete cascade,
 weekly_enabled boolean not null default false,
 weekday int not null default 5 check(weekday between 1 and 7),
 hour int not null default 17 check(hour between 0 and 23),
 next_run_at timestamptz
);
create table public.scheduling_automation_runs(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations on delete cascade,
 kind text not null check(kind in ('weekly','leave')),
 event_key text not null,
 week_start date not null,
 source_id uuid,
 source_revision int,
 availability_id uuid,
 source_map jsonb not null default '{}'::jsonb,
 target_ids jsonb not null default '[]'::jsonb,
 draft_id uuid,
 job_id uuid references public.generation_jobs(id) on delete set null,
 state text not null default 'pending' check(state in ('pending','queued','skipped','applied','dismissed','error')),
 message text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,event_key),
 foreign key(organization_id,source_id) references public.schedule_versions(organization_id,id) on delete cascade,
 foreign key(organization_id,draft_id) references public.schedule_versions(organization_id,id) on delete cascade
);
create index scheduling_automation_pending on public.scheduling_automation_runs(organization_id,state,created_at);
alter table public.scheduling_automation_settings enable row level security;
alter table public.scheduling_automation_runs enable row level security;
revoke all on public.scheduling_automation_settings,public.scheduling_automation_runs from public,anon,authenticated;
-- Explicit manager RPCs only; no browser access to the underlying runs or worker leases.
create or replace function public.cp_automation_next(tz text,d int,h int,at_time timestamptz) returns timestamptz
language plpgsql stable set search_path=public,pg_temp as $$
declare local_now timestamp:=at_time at time zone tz; candidate timestamp;
begin
 candidate:=date_trunc('day',local_now)+((d-extract(isodow from local_now)::int+7)%7)*interval '1 day'+h*interval '1 hour';
 if candidate<=local_now then candidate:=candidate+interval '7 days';end if;
 return candidate at time zone tz;
end$$;
create or replace function public.cp_set_automation(o uuid,enabled bool,d int,h int) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare tz text;
begin
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 if enabled is null or d not between 1 and 7 or h not between 0 and 23 or d is null or h is null then raise exception 'Invalid weekly schedule';end if;
 select timezone into tz from organization_settings where organization_id=o;
 insert into scheduling_automation_settings(organization_id,weekly_enabled,weekday,hour,next_run_at)
 values(o,enabled,d,h,case when enabled then cp_automation_next(tz,d,h,now()) end)
 on conflict(organization_id) do update set weekly_enabled=excluded.weekly_enabled,weekday=excluded.weekday,hour=excluded.hour,next_run_at=excluded.next_run_at;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'schedule_automation_configured',jsonb_build_object('enabled',enabled,'weekday',d,'hour',h));
end$$;

-- Approval inserts an approved_leave availability interval in an existing guarded RPC.
-- Queue a proposal for each affected editable draft or current publication. No remote
-- work, session changes, cancellations, or publication occur inside the leave transaction.
create or replace function public.cp_enqueue_leave_repair() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.state<>'approved_leave' or new.ends_at<=now() then return new;end if;
 -- Only newly approved intervals; a distinct changed interval has a distinct key.
 insert into scheduling_automation_runs(organization_id,kind,event_key,week_start,source_id,source_revision,availability_id)
 select new.organization_id,'leave','leave:'||new.id||':'||v.id||':'||extract(epoch from new.starts_at)::text||':'||extract(epoch from new.ends_at)::text,
 v.week_start,v.id,v.revision,new.id
 from schedule_versions v
 where v.organization_id=new.organization_id and v.state in ('draft','published')
 and exists(select 1 from schedule_entries e join schedule_entry_teachers t on t.organization_id=e.organization_id and t.entry_id=e.id
  where e.organization_id=new.organization_id and e.version_id=v.id and t.teacher_id=new.teacher_id and (new.branch_id is null or e.branch_id=new.branch_id)
  and e.status='scheduled' and e.starts_at>=now() and tstzrange(e.starts_at,e.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)'))
 -- Prefer an affected draft for the week if there is one; otherwise generate a separate proposal revision from the publication.
 and (v.state='draft' or not exists(select 1 from schedule_versions dv join schedule_entries de on de.organization_id=dv.organization_id and de.version_id=dv.id
  join schedule_entry_teachers dt on dt.organization_id=de.organization_id and dt.entry_id=de.id
  where dv.organization_id=v.organization_id and dv.week_start=v.week_start and dv.state='draft' and dt.teacher_id=new.teacher_id
   and (new.branch_id is null or de.branch_id=new.branch_id) and de.status='scheduled' and de.starts_at>=now()
   and tstzrange(de.starts_at,de.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')))
 on conflict(organization_id,event_key) do nothing;
 return new;
end$$;
create trigger cp_auto_leave_repair after insert or update of state,starts_at,ends_at on public.teacher_availability
for each row execute function public.cp_enqueue_leave_repair();

-- A server-side request from the same organisation's actual master data.
-- No contacts, free-form leave reasons, or arbitrary client-supplied resource IDs.
create or replace function public.cp_automation_request(o uuid,v uuid,w date,rev int,existing_entries jsonb,mode text,repair_ids jsonb) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare s organization_settings;lo timestamptz;hi timestamptz;prev uuid;
begin
 select * into s from organization_settings where organization_id=o;
 lo:=w::timestamp at time zone s.timezone;hi:=(w+7)::timestamp at time zone s.timezone;
 select id into prev from schedule_versions where organization_id=o and week_start=w-7 and state='published' order by published_at desc limit 1;
 return jsonb_build_object(
 'draftId',v,'weekStart',w,'revision',rev,'timezone',s.timezone,'roomsRequired',s.rooms_required,
 'mode',mode,'timeLimitSeconds',20,'existing',existing_entries,'repairTargetIds',repair_ids,
 'branches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'active',b.active,'open',b.open,'close',b.close)) from branches b where b.organization_id=o),'[]'::jsonb),
 'subjects',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'active',b.active)) from subjects b where b.organization_id=o),'[]'::jsonb),
 'teachers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'active',t.active,
  'subjectIds',coalesce((select jsonb_agg(subject_id) from teacher_subjects where organization_id=o and teacher_id=t.id),'[]'::jsonb),
  'batchIds',coalesce((select jsonb_agg(batch_id) from teacher_batches where organization_id=o and teacher_id=t.id),'[]'::jsonb),
  'branchIds',coalesce((select jsonb_agg(branch_id) from teacher_branches where organization_id=o and teacher_id=t.id),'[]'::jsonb),
  'weeklyOffs',t.weekly_offs,'maxDailyLectures',t.max_daily_lectures,'maxWeeklyLectures',t.max_weekly_lectures,'maxDailyMinutes',t.max_daily_minutes,
  'maxConsecutive',t.max_consecutive,'minBreakMinutes',t.min_break_minutes,'substituteEligible',t.substitute_eligible)) from teachers t where t.organization_id=o),'[]'::jsonb),
 'batches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'active',b.active,'branchId',b.branch_id,'courseId',b.course_id,
 'strength',b.strength,'subjectIds',coalesce((select jsonb_agg(subject_id) from batch_subjects where organization_id=o and batch_id=b.id),'[]'::jsonb),
 'operatingDays',b.operating_days,'maxDailyClasses',b.max_daily_classes)) from batches b where b.organization_id=o),'[]'::jsonb),
 'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'active',b.active,'branchId',b.branch_id,'capacity',b.capacity,'equipment',b.equipment)) from classrooms b where b.organization_id=o),'[]'::jsonb),
 'slots',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'branchId',b.branch_id,'label',b.label,'startTime',b.start_time,'endTime',b.end_time,'days',b.days)) from time_slots b where b.organization_id=o),'[]'::jsonb),
 'sessionTypes',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'color',b.color,'teacherRequired',b.teacher_required,'roomRequired',b.room_required,'batchRequired',b.batch_required,
 'blocksResources',b.blocks_resources,'countsWorkload',b.counts_workload,'studentVisible',b.student_visible)) from session_types b where b.organization_id=o),'[]'::jsonb),
 'availability',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'teacherId',b.teacher_id,'branchId',b.branch_id,'state',b.state,'start',to_char(b.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'end',to_char(b.ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))) from teacher_availability b where b.organization_id=o and b.starts_at<hi and b.ends_at>lo),'[]'::jsonb),
 'travel',coalesce((select jsonb_agg(jsonb_build_object('fromBranchId',b.from_branch_id,'toBranchId',b.to_branch_id,'minutes',b.minutes)) from branch_travel_times b where b.organization_id=o),'[]'::jsonb),
 'requirements',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'branchId',r.branch_id,'subjectId',r.subject_id,'count',r.count,'durationMinutes',r.duration_minutes,'priority',r.priority,
 'batchIds',coalesce((select jsonb_agg(batch_id) from requirement_batches where organization_id=o and requirement_id=r.id),'[]'::jsonb))) from batch_lecture_requirements r where r.organization_id=o),'[]'::jsonb),
 'blockedEvents',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title','Academic event','branchId',a.branch_id,'teacherIds',case when a.teacher_id is null then '[]'::jsonb else jsonb_build_array(a.teacher_id) end,
 'batchIds',case when a.batch_id is null then '[]'::jsonb else jsonb_build_array(a.batch_id) end,
 'roomIds',case when a.room_id is null then '[]'::jsonb else jsonb_build_array(a.room_id) end,'blocksScheduling',a.blocks_scheduling,
 'start',to_char(a.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'end',to_char(a.ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
 from academic_events a where a.organization_id=o and a.starts_at<hi and a.ends_at>lo),'[]'::jsonb),
 'previousWeek',case when prev is null then '[]'::jsonb else cp_snapshot_entries(o,prev) end);
end$$;

-- Prepare one pending plan with current master data. A published source is
-- never copied into invalid database entries: the complete replacement exists
-- only in the job result until explicitly applied to a separate empty draft.
create or replace function public.cp_prepare_automation_run(rid uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r scheduling_automation_runs;src schedule_versions;av teacher_availability;actor_id uuid;v uuid;rev int;payload jsonb;orig jsonb;ent jsonb;item jsonb;target_ids_local jsonb:='[]'::jsonb;jid uuid;affected bool;source_entry uuid;source_map_local jsonb:='{}'::jsonb;
begin
 select * into r from scheduling_automation_runs where id=rid;
 if not found then return;end if;
 perform cp_lock_org(r.organization_id);
 select * into r from scheduling_automation_runs where id=rid for update;
 if r.state<>'pending' then return;end if;
 select user_id into actor_id from organization_members where organization_id=r.organization_id and role in ('owner','academic_manager') order by (role='owner') desc,user_id limit 1;
 if actor_id is null then update scheduling_automation_runs set state='skipped',message='No current academic manager',updated_at=now() where id=rid;return;end if;
 update generation_jobs set status='error',progress=100,error='Abandoned scheduler request',request='{}',lease_token=null,lease_until=null,updated_at=now()
 where organization_id=r.organization_id and status in ('queued','running') and updated_at<now()-interval '30 minutes' and (lease_until is null or lease_until<=now());
 if (select count(*) from generation_jobs where organization_id=r.organization_id and status in ('queued','running'))>=2 then return;end if;
 if r.kind='weekly' then
  if not exists(select 1 from scheduling_automation_settings where organization_id=r.organization_id and weekly_enabled)
   or exists(select 1 from schedule_versions where organization_id=r.organization_id and week_start=r.week_start and state<>'archived') then
    update scheduling_automation_runs set state='skipped',message='Disabled or an existing timetable already covers this week',updated_at=now() where id=rid;return;
  end if;
  if not exists(select 1 from batch_lecture_requirements where organization_id=r.organization_id) then
    update scheduling_automation_runs set state='skipped',message='Configure lecture requirements before automatic generation',updated_at=now() where id=rid;return;
  end if;
  orig:='[]'::jsonb;
 else
  select * into src from schedule_versions where organization_id=r.organization_id and id=r.source_id for update;
  if not found or src.state not in ('draft','published') or src.revision<>r.source_revision then
   update scheduling_automation_runs set state='skipped',message='Source timetable changed; review conflicts in Studio',updated_at=now() where id=rid;return;
  end if;
  select * into av from teacher_availability where organization_id=r.organization_id and id=r.availability_id;
  if not found or av.state<>'approved_leave' or av.ends_at<=now() then
   update scheduling_automation_runs set state='skipped',message='Leave is no longer active',updated_at=now() where id=rid;return;
  end if;
  if src.state='draft' and exists(select 1 from generation_jobs where organization_id=r.organization_id and draft_id=src.id and status in ('queued','running')) then return;end if;
  orig:='[]'::jsonb;
  for ent in select value from jsonb_array_elements(cp_snapshot_entries(r.organization_id,src.id)) loop
   source_entry:=(ent->>'id')::uuid;
   affected:=ent->>'status'='scheduled' and (ent->>'start')::timestamptz>=now()
    and (av.branch_id is null or (ent->>'branchId')::uuid=av.branch_id)
    and (ent->'teacherIds') ? av.teacher_id::text
    and (ent->>'start')::timestamptz<av.ends_at and (ent->>'end')::timestamptz>av.starts_at;
   item:=ent;
   if exists(select 1 from session_status_logs where organization_id=r.organization_id and entry_id=source_entry and status='confirmed_completed') then
    item:=item||jsonb_build_object('actualStatus','confirmed_completed');affected:=false;
   end if;
   if src.state='published' then
    item:=item||jsonb_build_object('id',gen_random_uuid());
    source_map_local:=source_map_local||jsonb_build_object(item->>'id',source_entry);
    if item->>'actualStatus'='confirmed_completed' then item:=item||jsonb_build_object('status','confirmed_completed');end if;
   end if;
   orig:=orig||jsonb_build_array(item);
   if affected then target_ids_local:=target_ids_local||jsonb_build_array(item->>'id');end if;
  end loop;
  if jsonb_array_length(target_ids_local)=0 then
   update scheduling_automation_runs set state='skipped',message='No future affected classes remain',updated_at=now() where id=rid;return;
  end if;
 end if;
 if r.kind='leave' and src.state='draft' then v:=src.id;rev:=src.revision;
 else
  insert into schedule_versions(organization_id,week_start,state) values(r.organization_id,r.week_start,'draft') returning id,revision into v,rev;
  insert into audit_logs(organization_id,actor,action,details) values(r.organization_id,null,'automation_draft_created',jsonb_build_object('version',v,'run',rid,'source',r.source_id));
 end if;
 payload:=cp_automation_request(r.organization_id,v,r.week_start,rev,orig,case when r.kind='leave' then 'repair' else 'alternatives' end,target_ids_local);
 if octet_length(payload::text)>1000000 then raise exception 'Automation request exceeds staging worker limit';end if;
 insert into generation_jobs(organization_id,draft_id,expected_revision,created_by,request) values(r.organization_id,v,rev,actor_id,payload) returning id into jid;
 update scheduling_automation_runs set draft_id=v,job_id=jid,state='queued',target_ids=target_ids_local,source_map=source_map_local,updated_at=now() where id=rid;
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 select r.organization_id,user_id,'automation:'||rid::text,'Timetable proposal queued','A review-only automated timetable proposal is available in Timetable Studio.'
 from organization_members where organization_id=r.organization_id and role in ('owner','academic_manager') on conflict do nothing;
end$$;

-- Service cron entrypoint. Bounded work per invocation; no polling from the worker.
create or replace function public.cp_automation_tick() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare s record;rid uuid;w date;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('chronoplan-scheduling-automation-tick',0)) then return '[]'::jsonb;end if;
 for s in select a.organization_id from scheduling_automation_settings a where a.weekly_enabled and a.next_run_at<=now() order by a.next_run_at limit 20 loop
  perform cp_lock_org(s.organization_id);
  -- Update when still due; two simultaneous ticks cannot create two requests.
  if exists(select 1 from scheduling_automation_settings where organization_id=s.organization_id and weekly_enabled and next_run_at<=now()) then
   select (date_trunc('week',now() at time zone timezone)::date+7) into w from organization_settings where organization_id=s.organization_id;
   insert into scheduling_automation_runs(organization_id,kind,event_key,week_start) values(s.organization_id,'weekly','weekly:'||w::text,w) on conflict do nothing;
   update scheduling_automation_settings a set next_run_at=cp_automation_next(os.timezone,a.weekday,a.hour,now()) from organization_settings os where a.organization_id=s.organization_id and os.organization_id=a.organization_id;
  end if;
 end loop;
 for rid in select id from scheduling_automation_runs where state='pending' order by created_at limit 20 loop
  begin
   perform cp_prepare_automation_run(rid);
  exception when others then
   update scheduling_automation_runs set state='error',message='Could not prepare proposal; review master data or staging limits',updated_at=now() where id=rid and state='pending';
  end;
 end loop;
 -- Dispatch only queued automation jobs with an expired/no lease. Existing lease
 -- guards prevent duplicate invocation; future ticks retry interrupted dispatches.
 return coalesce((select jsonb_agg(jsonb_build_object('organizationId',x.organization_id,'id',x.id)) from (
  select j.organization_id,j.id from generation_jobs j join scheduling_automation_runs r on r.job_id=j.id and r.organization_id=j.organization_id
  where r.state='queued' and j.status in ('queued','running') and (j.lease_until is null or j.lease_until<=now())
  order by j.created_at limit 8) x),'[]'::jsonb);
end$$;

create or replace function public.cp_automation_overview(o uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_manager(o) then raise exception 'Manager required';end if;
 return jsonb_build_object('settings',coalesce((select jsonb_build_object('enabled',weekly_enabled,'weekday',weekday,'hour',hour,'nextRunAt',next_run_at) from scheduling_automation_settings where organization_id=o),jsonb_build_object('enabled',false,'weekday',5,'hour',17)),
 'runs',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'weekStart',x.week_start,'sourceId',x.source_id,'draftId',x.draft_id,'jobId',x.job_id,
 'state',x.state,'jobStatus',x.job_status,'message',coalesce(x.message,x.error),'createdAt',x.created_at) order by x.created_at desc) from (
 select r.*,j.status job_status,j.error from scheduling_automation_runs r left join generation_jobs j on j.id=r.job_id and j.organization_id=r.organization_id
 where r.organization_id=o order by r.created_at desc limit 30) x),'[]'::jsonb));
end$$;

-- Manager reviews an exact durable result (never accepts client result payload).
-- Existing drafts use an atomic patch; detached publication proposals write all
-- candidate sessions to an independent blank draft. Standard approval/publish remains separate.
create or replace function public.cp_apply_automation(o uuid,rid uuid,option_index int default 0) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare r scheduling_automation_runs;j generation_jobs;d schedule_versions;source_version schedule_versions;candidate jsonb;adds jsonb;deleted uuid[];n int;mapping jsonb;old_id text;new_id text;source_ent schedule_entries;original_source_id uuid;candidate_ent jsonb;patched jsonb;av teacher_availability;
begin
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 select * into r from scheduling_automation_runs where organization_id=o and id=rid for update;
 if not found or r.state<>'queued' then raise exception 'Proposal unavailable';end if;
 select * into j from generation_jobs where organization_id=o and id=r.job_id for update;
 if not found or j.status not in ('optimal','feasible') or j.result is null then raise exception 'No valid proposal ready';end if;
 select * into d from schedule_versions where organization_id=o and id=r.draft_id for update;
 if not found or d.state<>'draft' or d.revision<>j.expected_revision or j.draft_id<>d.id then raise exception 'Draft changed; regenerate';end if;
 if r.source_id is not null then
  select * into source_version from schedule_versions where organization_id=o and id=r.source_id;
  if not found or source_version.revision<>r.source_revision or source_version.state not in ('draft','published') then raise exception 'Source changed; regenerate';end if;
 end if;
 if option_index is null or option_index<0 or option_index>2 then raise exception 'Invalid option';end if;
 if jsonb_typeof(j.result->'alternatives')='array' and jsonb_array_length(j.result->'alternatives')>0 then candidate:=j.result->'alternatives'->option_index;
 elsif option_index=0 then candidate:=j.result;end if;
 if candidate is null or candidate->>'status' not in ('optimal','feasible') or candidate->>'revision' is distinct from j.expected_revision::text or jsonb_typeof(candidate->'entries') is distinct from 'array'
  or jsonb_typeof(candidate->'conflicts') is distinct from 'array' or jsonb_array_length(candidate->'conflicts')<>0 then raise exception 'Invalid option';end if;
 if r.kind='leave' then
  select * into av from teacher_availability where organization_id=o and id=r.availability_id;
  if not found or av.state<>'approved_leave' or av.ends_at<=now() then raise exception 'Approved leave changed; regenerate';end if;
  mapping:=candidate->'repairReplacements';
  if jsonb_typeof(mapping) is distinct from 'object' then raise exception 'Invalid leave repair';end if;
  if (select count(*) from jsonb_object_keys(mapping))<>jsonb_array_length(r.target_ids)
   or exists(select 1 from jsonb_array_elements_text(r.target_ids) t(id) where not mapping ? t.id)
   or (select count(distinct value) from jsonb_each_text(mapping))<>jsonb_array_length(r.target_ids)
   or jsonb_array_length(candidate->'entries')<>(select count(*) from schedule_entries where organization_id=o and version_id=r.source_id)
   or exists(select 1 from jsonb_object_keys(r.source_map) key where not r.target_ids ? key and not exists(select 1 from jsonb_array_elements(candidate->'entries') c where c->>'id'=key))
   then raise exception 'Incomplete leave repair';end if;
  patched:=candidate->'entries';
  for old_id,new_id in select key,value from jsonb_each_text(mapping) loop
   original_source_id:=coalesce(r.source_map->>old_id,old_id)::uuid;
   select * into source_ent from schedule_entries where organization_id=o and version_id=r.source_id and id=original_source_id;
   if not found or source_ent.locked or source_ent.status<>'scheduled' or source_ent.starts_at<now()
    or not exists(select 1 from schedule_entry_teachers where organization_id=o and entry_id=source_ent.id and teacher_id=av.teacher_id)
    or source_ent.starts_at>=av.ends_at or source_ent.ends_at<=av.starts_at or (av.branch_id is not null and av.branch_id<>source_ent.branch_id)
    or exists(select 1 from session_status_logs where organization_id=o and entry_id=source_ent.id and status='confirmed_completed')
    then raise exception 'Affected session is no longer editable';end if;
   select value into candidate_ent from jsonb_array_elements(patched) where value->>'id'=new_id;
   if not found or exists(select 1 from jsonb_array_elements(patched) where value->>'id'=old_id)
    or (candidate_ent->>'start')::timestamptz<>source_ent.starts_at or (candidate_ent->>'end')::timestamptz<>source_ent.ends_at
    or (candidate_ent->>'branchId')::uuid<>source_ent.branch_id or (candidate_ent->>'typeId')::uuid<>source_ent.type_id
    or nullif(candidate_ent->>'subjectId','')::uuid is distinct from source_ent.subject_id
    or nullif(candidate_ent->>'requirementId','')::uuid is distinct from source_ent.requirement_id
    or candidate_ent->>'status'<>'scheduled' or (candidate_ent->>'locked')::bool
    or array(select value::uuid from jsonb_array_elements_text(candidate_ent->'batchIds') order by value::uuid)
       is distinct from array(select batch_id from schedule_entry_batches where organization_id=o and entry_id=source_ent.id order by batch_id)
    or array(select value::uuid from jsonb_array_elements_text(candidate_ent->'roomIds') order by value::uuid)
       is distinct from array(select room_id from schedule_entry_rooms where organization_id=o and entry_id=source_ent.id order by room_id)
    then raise exception 'Repair cannot change affected class timing, branch, batch or room';end if;
   select jsonb_agg(case when value->>'id'=new_id then value||jsonb_build_object('title',source_ent.title) else value end order by ord)
    into patched from jsonb_array_elements(patched) with ordinality t(value,ord);
  end loop;
  candidate:=jsonb_set(candidate,'{entries}',patched);
 end if;
 if r.source_id=d.id then
  select coalesce(array_agg(e.id),'{}'::uuid[]) into deleted from schedule_entries e where e.organization_id=o and e.version_id=d.id
   and not exists(select 1 from jsonb_array_elements(candidate->'entries') c where c->>'id'=e.id::text);
  if exists(select 1 from unnest(deleted) u(id) where not coalesce(candidate->'repairRemovedIds','[]'::jsonb) ? u.id::text or not r.target_ids ? u.id::text) or cardinality(deleted)<>jsonb_array_length(r.target_ids) then raise exception 'Unsafe repair removal';end if;
  select coalesce(jsonb_agg(c),'[]'::jsonb) into adds from jsonb_array_elements(candidate->'entries') c where not exists(select 1 from schedule_entries e where e.organization_id=o and e.version_id=d.id and e.id=(c->>'id')::uuid);
  n:=cp_edit_draft_core(o,d.id,d.revision,adds,deleted,'automation_proposal_applied',false);
 else
  if exists(select 1 from schedule_entries where organization_id=o and version_id=d.id) then raise exception 'Proposal draft is no longer empty';end if;
  n:=cp_apply_generated(o,d.id,d.revision,candidate->'entries');
 end if;
 update scheduling_automation_runs set state='applied',message='Applied to draft; normal review and approval still required',updated_at=now() where id=rid;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'automation_proposal_accepted',jsonb_build_object('run',rid,'draft',d.id,'option',option_index));
 return n;
end$$;

create or replace function public.cp_automation_detail(o uuid,rid uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r scheduling_automation_runs;j generation_jobs;
begin
 if not cp_manager(o) then raise exception 'Manager required';end if;
 select * into r from scheduling_automation_runs where organization_id=o and id=rid;
 if not found then return null;end if;
 select * into j from generation_jobs where organization_id=o and id=r.job_id;
 return jsonb_build_object('runId',r.id,'draftId',r.draft_id,'jobStatus',j.status,'result',j.result,
  'sourceEntries',case when r.source_id is null then '[]'::jsonb else cp_snapshot_entries(o,r.source_id) end,
  'sourceMap',r.source_map,'targetIds',r.target_ids);
end$$;

-- Hide automation jobs from ordinary additive/repair controls. Managers have
-- a dedicated review surface with an exact durable-result application RPC.
create or replace function public.cp_scheduler_list(o uuid,v uuid default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg((cp_scheduler_job_projection(j)-'result') order by j.created_at desc) from (
  select * from generation_jobs j where j.organization_id=o and (v is null or j.draft_id=v)
  and not exists(select 1 from scheduling_automation_runs r where r.organization_id=o and r.job_id=j.id)
  order by j.created_at desc limit 20) j),'[]'::jsonb);
end$$;

create or replace function public.cp_dismiss_automation(o uuid,rid uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare j uuid;
begin
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 update scheduling_automation_runs set state='dismissed',updated_at=now() where organization_id=o and id=rid and state in ('pending','queued','error','skipped') returning job_id into j;
 if not found then raise exception 'Proposal unavailable';end if;
 -- Durable cancellation is authoritative, even if no external process is reachable.
 if j is not null then perform cp_scheduler_cancel(o,j);end if;
end$$;

revoke all on function public.cp_automation_next(text,int,int,timestamptz),public.cp_enqueue_leave_repair(),
 public.cp_automation_request(uuid,uuid,date,int,jsonb,text,jsonb),public.cp_prepare_automation_run(uuid),public.cp_automation_tick(),
 public.cp_set_automation(uuid,bool,int,int),public.cp_automation_overview(uuid),public.cp_apply_automation(uuid,uuid,int),public.cp_automation_detail(uuid,uuid),public.cp_dismiss_automation(uuid,uuid)
 from public,anon,authenticated;
 grant execute on function public.cp_set_automation(uuid,bool,int,int),public.cp_automation_overview(uuid),
 public.cp_apply_automation(uuid,uuid,int),public.cp_automation_detail(uuid,uuid),public.cp_dismiss_automation(uuid,uuid) to authenticated;
do $$begin if exists(select 1 from pg_roles where rolname='service_role') then
 revoke all on public.scheduling_automation_settings,public.scheduling_automation_runs from service_role;
 revoke all on function public.cp_automation_next(text,int,int,timestamptz),public.cp_enqueue_leave_repair(),public.cp_automation_request(uuid,uuid,date,int,jsonb,text,jsonb),public.cp_prepare_automation_run(uuid) from service_role;
 grant execute on function public.cp_automation_tick() to service_role;
end if;end$$;
commit;
