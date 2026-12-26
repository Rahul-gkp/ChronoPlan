-- V7 owner-scoped logical timetable archive and immutable version inspection.
-- This is an application archive, never an Auth/user/database restore.
begin;

create or replace function public.cp_v7_history_list(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x."weekStart" desc,x."createdAt" desc,x.id) from (
  select id,week_start as "weekStart",state,revision,created_at as "createdAt",published_at as "publishedAt",
    (select count(*) from schedule_entries e where e.organization_id=o and e.version_id=v.id) as "entryCount"
  from schedule_versions v where v.organization_id=o order by week_start desc,created_at desc,id limit 300
 ) x),'[]'::jsonb);
end$$;

create or replace function public.cp_v7_history_entries(o uuid,v uuid,expected int) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;j jsonb;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v;
 if not found or ver.revision<>expected then raise exception 'Version changed or unavailable; reload history';end if;
 j:=jsonb_build_object('id',ver.id,'weekStart',ver.week_start,'state',ver.state,'revision',ver.revision,'entries',cp_snapshot_entries(o,v));
 if octet_length(j::text)>10000000 then raise exception 'Version too large for interactive comparison';end if;
 return j;
end$$;

create or replace function public.cp_v7_backup_payload(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare j jsonb; master jsonb; versions jsonb; orgname text; tz text;
begin
 select name into orgname from organizations where id=o;
 select timezone into tz from organization_settings where organization_id=o;
 -- Avoid constructing arbitrarily large history arrays before the exact byte
 -- guard. Large installations must use the ordinary project backup workflow.
 if (select count(*) from schedule_versions where organization_id=o)>3000
    or (select count(*) from schedule_entries where organization_id=o)>50000 then
  raise exception 'Academic archive is too large; use a private project-level database backup instead';
 end if;
 -- Explicit allowlisted academic fields. Do not copy contact details, member
 -- accounts, Auth IDs, invite/public tokens, push devices, logs or secrets.
 master:=jsonb_build_object(
 'settings', (select jsonb_build_object('timezone',timezone,'roomsRequired',rooms_required) from organization_settings where organization_id=o),
 'branches', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'open',open,'close',close) order by id),'[]') from branches where organization_id=o),
 'subjects', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active) order by id),'[]') from subjects where organization_id=o),
 'courses', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active) order by id),'[]') from courses where organization_id=o),
 'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'weeklyOffs',weekly_offs,'maxDailyLectures',max_daily_lectures,'maxWeeklyLectures',max_weekly_lectures,'maxDailyMinutes',max_daily_minutes,'maxConsecutive',max_consecutive,'minBreakMinutes',min_break_minutes,'substituteEligible',substitute_eligible) order by id),'[]') from teachers where organization_id=o),
 'batches', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'branchId',branch_id,'courseId',course_id,'strength',strength,'operatingDays',operating_days,'maxDailyClasses',max_daily_classes) order by id),'[]') from batches where organization_id=o),
 'rooms', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'branchId',branch_id,'capacity',capacity,'equipment',equipment) order by id),'[]') from classrooms where organization_id=o),
 'slots',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'branchId',branch_id,'label',label,'startTime',start_time,'endTime',end_time,'days',days) order by id),'[]') from time_slots where organization_id=o),
 'sessionTypes',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'color',color,'teacherRequired',teacher_required,'roomRequired',room_required,'batchRequired',batch_required,'blocksResources',blocks_resources,'countsWorkload',counts_workload,'studentVisible',student_visible) order by id),'[]') from session_types where organization_id=o),
 'travel',(select coalesce(jsonb_agg(jsonb_build_object('fromBranchId',from_branch_id,'toBranchId',to_branch_id,'minutes',minutes) order by from_branch_id,to_branch_id),'[]') from branch_travel_times where organization_id=o),
 'requirements',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'branchId',branch_id,'subjectId',subject_id,'count',count,'durationMinutes',duration_minutes,'priority',priority) order by id),'[]') from batch_lecture_requirements where organization_id=o),
 'teacherSubjects',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'subjectId',subject_id) order by teacher_id,subject_id),'[]') from teacher_subjects where organization_id=o),
 'teacherBatches',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'batchId',batch_id) order by teacher_id,batch_id),'[]') from teacher_batches where organization_id=o),
 'teacherBranches',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'branchId',branch_id) order by teacher_id,branch_id),'[]') from teacher_branches where organization_id=o),
 'teacherAliases',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'alias',alias) order by teacher_id,alias),'[]') from teacher_aliases where organization_id=o),
 'batchSubjects',(select coalesce(jsonb_agg(jsonb_build_object('batchId',batch_id,'subjectId',subject_id) order by batch_id,subject_id),'[]') from batch_subjects where organization_id=o),
 'requirementBatches',(select coalesce(jsonb_agg(jsonb_build_object('requirementId',requirement_id,'batchId',batch_id) order by requirement_id,batch_id),'[]') from requirement_batches where organization_id=o),
 'availability',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'teacherId',teacher_id,'branchId',branch_id,'start',starts_at,'end',ends_at,'state',state) order by id),'[]') from teacher_availability where organization_id=o),
 'academicEvents',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'category',category,'start',starts_at,'end',ends_at,'branchId',branch_id,'teacherId',teacher_id,'batchId',batch_id,'roomId',room_id,'blocksScheduling',blocks_scheduling) order by id),'[]') from academic_events where organization_id=o)
 );
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'weekStart',v.week_start,'state',v.state,'revision',v.revision,'entries',cp_snapshot_entries(o,v.id)) order by v.week_start desc,v.created_at desc,v.id),'[]') into versions from schedule_versions v where v.organization_id=o;
 j:=jsonb_build_object('format','chronoplan-academic-backup','schemaVersion',1,'createdAt',now(),'organizationId',o,
  'organizationName',orgname,'timezone',tz,'master',master,'versions',versions);
 if octet_length(j::text)>20000000 then raise exception 'Archive exceeds 20 MB; use a private project-level database backup instead';end if;
 return j;
end$$;

-- Owner-only public API wraps the private payload builder. The latter has
-- no direct browser or service_role grant and is reused by the bounded cron tick.
create or replace function public.cp_v7_backup_export(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 return cp_v7_backup_payload(o);
end$$;
revoke all on function public.cp_v7_backup_payload(uuid) from public,anon,authenticated;
do $$begin if exists(select 1 from pg_roles where rolname='service_role') then
 revoke all on function public.cp_v7_backup_payload(uuid) from service_role;
end if;end$$;

-- Restore one selected version. Never write master data or reuse old IDs.
-- Preview runs the identical transaction and rolls it back in the sub-block.
create or replace function public.cp_v7_backup_restore(o uuid,origin uuid,format_version int,w date,entries jsonb,preview boolean) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare new_v uuid; e jsonb; n integer;result jsonb;f text;elem jsonb;
begin
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 if origin is distinct from o or format_version is distinct from 1 then raise exception 'Unsupported or different organisation archive';end if;
 if w is null or extract(isodow from w)<>1 then raise exception 'Week must start Monday';end if;
 if preview is null or jsonb_typeof(entries) is distinct from 'array' then raise exception 'Invalid restore request';end if;
 if jsonb_array_length(entries)>2000 or octet_length(entries::text)>5000000 then raise exception 'Restore supports at most 2000 sessions and 5 MB per version';end if;
 if exists(select 1 from jsonb_array_elements(entries) x where jsonb_typeof(x.value) is distinct from 'object'
  or jsonb_typeof(x.value->'id') is distinct from 'string'
  or jsonb_typeof(x.value->'title') is distinct from 'string'
  or jsonb_typeof(x.value->'status') is distinct from 'string'
  or x.value->>'status' not in ('scheduled','confirmed_completed','cancelled')
  or jsonb_typeof(x.value->'locked') is distinct from 'boolean'
  or jsonb_typeof(x.value->'branchId') is distinct from 'string'
  or jsonb_typeof(x.value->'typeId') is distinct from 'string'
  or not (x.value?'subjectId')
  or length(x.value->>'title')>2000
 ) then raise exception 'Malformed archived session';end if;
 if exists(select 1 from jsonb_array_elements(entries) x group by (x.value->>'id')::uuid having count(*)>1) then raise exception 'Duplicate archived session ID';end if;
 perform cp_lock_org(o);
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 begin
  new_v:=cp_create_draft(o,w);
  for e in select value from jsonb_array_elements(entries) loop
   -- Validate typed key fields before handing them to the authoritative
   -- validator. Extra import fields are ignored by reconstruction.
   foreach f in array array['batchIds','teacherIds','roomIds'] loop
    if jsonb_typeof(e->f) is distinct from 'array' then raise exception 'Invalid resource list';end if;
    if jsonb_array_length(e->f)>1000 or exists(select 1 from jsonb_array_elements(e->f) x where jsonb_typeof(x.value) is distinct from 'string') then raise exception 'Invalid resource list';end if;
   end loop;
   if jsonb_typeof(e->'start') is distinct from 'string' or jsonb_typeof(e->'end') is distinct from 'string' then raise exception 'Invalid archived timestamps';end if;
   elem:=jsonb_build_object('id',gen_random_uuid(),'branchId',e->'branchId','subjectId',e->'subjectId','typeId',e->'typeId','requirementId',e->'requirementId',
    'title',e->'title','locked',e->'locked','status',case when e->>'status'='cancelled' then 'cancelled' else 'scheduled' end,
    'start',e->'start','end',e->'end','batchIds',e->'batchIds','teacherIds',e->'teacherIds','roomIds',e->'roomIds');
   perform cp_write_entry(o,new_v,elem);
  end loop;
  perform cp_assert_version(o,new_v);
  n:=cp_bump_version(o,new_v,'academic_backup_restored_as_draft',jsonb_build_object('sessionCount',jsonb_array_length(entries)));
  result:=jsonb_build_object('valid',true,'draftId',case when preview then null else new_v end,'sessionCount',jsonb_array_length(entries),'revision',n);
  if preview then raise exception using errcode='P7501',message='Rollback verified restore preview';end if;
 exception when sqlstate 'P7501' then
  if not preview or result is null then raise;end if;
 end;
 return result;
end$$;

revoke all on function public.cp_v7_history_list(uuid),public.cp_v7_history_entries(uuid,uuid,int),public.cp_v7_backup_export(uuid),public.cp_v7_backup_restore(uuid,uuid,int,date,jsonb,bool) from public,anon,authenticated;
grant execute on function public.cp_v7_history_list(uuid),public.cp_v7_history_entries(uuid,uuid,int),public.cp_v7_backup_export(uuid),public.cp_v7_backup_restore(uuid,uuid,int,date,jsonb,bool) to authenticated;
commit;
