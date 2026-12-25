-- Serialize tenant writes, validate all current hard constraints, and enforce
-- immutable published versions. This migration replaces earlier draft RPCs.
begin;

-- Every version write and every constraint-bearing master mutation takes the
-- same tenant lock. This prevents publication from racing an availability,
-- capacity, assignment or timing change.
create or replace function public.cp_lock_org(o uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform 1 from organizations where id=o for update;
 if not found then raise exception 'Organization not found';end if;
end$$;

create or replace function public.cp_lock_master() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' and new.organization_id<>old.organization_id then
  raise exception 'Cannot move a master row to another organization';
 end if;
 if tg_op='DELETE' then perform cp_lock_org(old.organization_id);return old;end if;
 perform cp_lock_org(new.organization_id);return new;
end$$;
do $$declare t text;begin
 foreach t in array array['organization_settings','branches','subjects','courses','teachers','batches','classrooms','teacher_subjects','teacher_batches','teacher_branches','teacher_aliases','batch_subjects','teacher_availability','time_slots','session_types','branch_travel_times','batch_lecture_requirements','requirement_batches'] loop
  execute format('create trigger cp_master_lock before insert or update or delete on public.%I for each row execute function public.cp_lock_master()',t);
 end loop;
end$$;

-- Use an authoritative version validation pass, not untrusted client payloads.
-- Rows in other versions do not participate. Publication replaces the entire
-- organization's academic week; versions cannot contain overnight entries.
create or replace function public.cp_version_errors(o uuid,v uuid)
returns table(code text,message text,session_ids uuid[])
language sql stable security definer set search_path=public,pg_temp as $$
with cfg as (
 select z.week_start,s.timezone tz,s.rooms_required
 from schedule_versions z join organization_settings s on s.organization_id=z.organization_id
 where z.id=v and z.organization_id=o
), e as (
 select x.*,cfg.week_start,cfg.tz,cfg.rooms_required,
  (x.starts_at at time zone cfg.tz)::date d,
  t.teacher_required,t.room_required,t.batch_required,t.blocks_resources,t.counts_workload
 from schedule_entries x join session_types t on t.id=x.type_id and t.organization_id=o cross join cfg
 where x.organization_id=o and x.version_id=v
), live as (select * from e where status<>'cancelled'), 
 t as (
 select x.*,a.teacher_id,t.active teacher_active,t.weekly_offs,t.max_daily_lectures,
 t.max_weekly_lectures,t.max_daily_minutes,t.max_consecutive,t.min_break_minutes
 from live x join schedule_entry_teachers a on a.entry_id=x.id and a.organization_id=o
 join teachers t on t.id=a.teacher_id and t.organization_id=o
), b as (
 select x.*,a.batch_id,b.active batch_active,b.branch_id home_branch,b.operating_days,b.strength,b.max_daily_classes 
 from live x join schedule_entry_batches a on a.entry_id=x.id and a.organization_id=o
 join batches b on b.id=a.batch_id and b.organization_id=o
), r as (
 select x.*,a.room_id,r.active room_active,r.branch_id home_branch,r.capacity
 from live x join schedule_entry_rooms a on a.entry_id=x.id and a.organization_id=o
 join classrooms r on r.id=a.room_id and r.organization_id=o
), resource as (
 select id,'teacher' kind,teacher_id resource_id,starts_at,ends_at from t where blocks_resources
 union all select id,'batch',batch_id,starts_at,ends_at from b where blocks_resources
 union all select id,'room',room_id,starts_at,ends_at from r where blocks_resources
), tc as (
 select t.*,lag(ends_at) over(partition by teacher_id,d order by starts_at,ends_at,id) prev_end
 from t where blocks_resources and counts_workload
), tgroups as (
 select tc.*,sum(case when prev_end is null or starts_at>prev_end then 1 else 0 end)
 over(partition by teacher_id,d order by starts_at,ends_at,id) grp from tc
)
select 'INVALID_TIME','Session must be within its assigned week and one local day',array[x.id] from e x
where x.starts_at>=x.ends_at or x.d<x.week_start or x.d>x.week_start+6 or (x.ends_at at time zone x.tz)::date<>x.d
union all
select 'BRANCH_HOURS','Branch inactive or session outside branch operating hours',array[x.id] from live x
where not exists(select 1 from branches z where z.organization_id=o and z.id=x.branch_id and z.active and (x.starts_at at time zone x.tz)::time>=z.open and (x.ends_at at time zone x.tz)::time<=z.close)
union all
select 'INVALID_SUBJECT','Subject is inactive or unavailable',array[x.id] from live x where x.subject_id is not null and not exists(select 1 from subjects s where s.organization_id=o and s.id=x.subject_id and s.active)
union all
select 'TEACHER_REQUIRED','Missing required teacher',array[x.id] from live x where x.teacher_required and not exists(select 1 from t where t.id=x.id)
union all
select 'BATCH_REQUIRED','Missing required batch',array[x.id] from live x where x.batch_required and not exists(select 1 from b where b.id=x.id)
union all
select 'ROOM_REQUIRED','Missing required classroom',array[x.id] from live x where (x.room_required or (x.rooms_required and x.blocks_resources)) and not exists(select 1 from r where r.id=x.id)
union all
select 'BATCH_ELIGIBILITY','Inactive batch, incorrect branch, or non-operating day',array[x.id]
from b x where not x.batch_active or x.home_branch<>x.branch_id or not (extract(isodow from x.d)::int=any(x.operating_days))
union all
select 'BATCH_SUBJECT','Subject is not assigned to this batch',array[x.id] from b x
where x.subject_id is not null and not exists(select 1 from batch_subjects a where a.organization_id=o and a.batch_id=x.batch_id and a.subject_id=x.subject_id)
union all
select 'TEACHER_ELIGIBILITY','Teacher inactive, weekly off or not eligible at this branch',array[x.id] from t x
where not x.teacher_active or extract(isodow from x.d)::int=any(x.weekly_offs)
 or not exists(select 1 from teacher_branches a where a.organization_id=o and a.teacher_id=x.teacher_id and a.branch_id=x.branch_id)
union all
select 'TEACHER_SUBJECT','Teacher is not eligible for this subject',array[x.id] from t x where x.subject_id is not null and not exists(select 1 from teacher_subjects a where a.organization_id=o and a.teacher_id=x.teacher_id and a.subject_id=x.subject_id)
union all
select 'TEACHER_BATCH','Teacher is not eligible for all selected batches',array[x.id] from t x where exists(select 1 from b where b.id=x.id and not exists(select 1 from teacher_batches a where a.organization_id=o and a.teacher_id=x.teacher_id and a.batch_id=b.batch_id))
union all
select 'TEACHER_UNAVAILABLE','Teacher unavailable or on approved leave',array[x.id] from t x where exists(
 select 1 from teacher_availability a where a.organization_id=o and a.teacher_id=x.teacher_id
 and (a.branch_id is null or a.branch_id=x.branch_id) and a.state in ('unavailable','approved_leave','reserved')
 and a.starts_at<x.ends_at and a.ends_at>x.starts_at)
union all
select 'TEACHER_HOURS','Session outside positively specified teacher availability',array[x.id] from t x
where exists(select 1 from teacher_availability a where a.organization_id=o and a.teacher_id=x.teacher_id
 and (a.branch_id is null or a.branch_id=x.branch_id) and a.state='available'
 and a.starts_at<((x.d+1)::timestamp at time zone x.tz) and a.ends_at>(x.d::timestamp at time zone x.tz))
and not exists(select 1 from teacher_availability a where a.organization_id=o and a.teacher_id=x.teacher_id
 and (a.branch_id is null or a.branch_id=x.branch_id) and a.state='available' and a.starts_at<=x.starts_at and a.ends_at>=x.ends_at)
union all
select 'ROOM_ELIGIBILITY','Inactive classroom or incorrect branch',array[x.id] from r x where not x.room_active or x.home_branch<>x.branch_id
union all
select 'ROOM_CAPACITY','Combined batch strength exceeds combined classroom capacity',array[x.id] from live x
where exists(select 1 from r where r.id=x.id)
and (select coalesce(sum(b.strength),0) from b where b.id=x.id)>(select coalesce(sum(r.capacity),0) from r where r.id=x.id)
union all
select upper(a.kind)||'_OVERLAP','Overlapping resource: '||a.kind,array[a.id,z.id] from resource a join resource z on z.kind=a.kind and z.resource_id=a.resource_id and z.id>a.id and a.starts_at<z.ends_at and z.starts_at<a.ends_at
union all
select 'TRAVEL_BREAK','Insufficient inter-branch travel time or teacher break',array[a.id,z.id]
from t a join t z on z.teacher_id=a.teacher_id and z.d=a.d and a.id<>z.id and a.ends_at<=z.starts_at
where a.blocks_resources and z.blocks_resources and extract(epoch from z.starts_at-a.ends_at)/60 < greatest(a.min_break_minutes,
 case when a.branch_id=z.branch_id then 0 else coalesce((select minutes from branch_travel_times where organization_id=o and from_branch_id=a.branch_id and to_branch_id=z.branch_id),100000) end)
union all
select 'WEEKLY_WORKLOAD','Teacher weekly lecture limit exceeded',array_agg(id order by starts_at) from t where counts_workload group by teacher_id,max_weekly_lectures having count(*)>max_weekly_lectures
union all
select 'DAILY_WORKLOAD','Teacher daily lecture or minutes limit exceeded',array_agg(id order by starts_at)
from t where counts_workload group by teacher_id,d,max_daily_lectures,max_daily_minutes
having count(*)>max_daily_lectures or sum(extract(epoch from ends_at-starts_at)/60)>max_daily_minutes
union all
select 'CONSECUTIVE_WORKLOAD','Teacher consecutive class limit exceeded',array_agg(id order by starts_at)
from tgroups group by teacher_id,d,grp,max_consecutive having count(*)>max_consecutive
union all
select 'BATCH_WORKLOAD','Batch daily class limit exceeded',array_agg(id order by starts_at) from b where blocks_resources group by batch_id,d,max_daily_classes having count(*)>max_daily_classes
$$;

create or replace function public.cp_validate_version(o uuid,v uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) or not exists(select 1 from schedule_versions where id=v and organization_id=o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('code',code,'severity','critical','message',message,'sessionIds',session_ids)) from cp_version_errors(o,v)),'[]'::jsonb);
end$$;

create or replace function public.cp_assert_version(o uuid,v uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare issue record;
begin
 select * into issue from cp_version_errors(o,v) limit 1;
 if found then raise exception '%: %',issue.code,issue.message using detail=array_to_string(issue.session_ids,',');end if;
 -- Rebuild reservations to match the *current* session-type definitions.
 delete from resource_reservations where organization_id=o and version_id=v;
 insert into resource_reservations(organization_id,version_id,entry_id,kind,resource_id,span)
 select o,v,x.id,a.kind,a.resource_id,tstzrange(x.starts_at,x.ends_at,'[)')
 from schedule_entries x join session_types y on y.id=x.type_id and y.organization_id=o
 cross join lateral (
 select 'batch' kind,b.batch_id resource_id from schedule_entry_batches b where b.organization_id=o and b.entry_id=x.id
 union all select 'teacher',b.teacher_id from schedule_entry_teachers b where b.organization_id=o and b.entry_id=x.id
 union all select 'room',b.room_id from schedule_entry_rooms b where b.organization_id=o and b.entry_id=x.id
 ) a
 where x.organization_id=o and x.version_id=v and x.status<>'cancelled' and y.blocks_resources;
end$$;

-- Tenant/version checks are repeated at the row write (prevents simultaneous
-- upsert of the same client-generated UUID from two different tenants).
create or replace function public.cp_write_entry(o uuid,v uuid,e jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare ent uuid;old_entry schedule_entries;f text;a jsonb;affected int;
begin
 if jsonb_typeof(e)<>'object' then raise exception 'Invalid session object';end if;
 foreach f in array array['batchIds','teacherIds','roomIds'] loop
  a:=e->f;
  if jsonb_typeof(a) is distinct from 'array' then raise exception '% must be an array',f;end if;
  if jsonb_array_length(a)>1000 or (select count(distinct x.value) from jsonb_array_elements_text(a) x)<>jsonb_array_length(a) then
   raise exception '% contains duplicate or invalid resource identifiers',f;
  end if;
 end loop;
 if (e->>'start') is null or (e->>'end') is null or not ((e->>'start')~'(Z|[+-][0-9]{2}:[0-9]{2})$' and (e->>'end')~'(Z|[+-][0-9]{2}:[0-9]{2})$') then
  raise exception 'Session timestamps require an explicit UTC offset';
 end if;
 ent:=coalesce((e->>'id')::uuid,gen_random_uuid());
 select * into old_entry from schedule_entries where id=ent for update;
 if found and (old_entry.organization_id<>o or old_entry.version_id<>v or old_entry.locked) then
  raise exception 'Session belongs to another version or is locked';
 end if;
 insert into schedule_entries(id,organization_id,version_id,branch_id,subject_id,type_id,requirement_id,title,starts_at,ends_at,locked,status)
 values(ent,o,v,(e->>'branchId')::uuid,nullif(e->>'subjectId','')::uuid,(e->>'typeId')::uuid,nullif(e->>'requirementId','')::uuid,
 coalesce(e->>'title',''),(e->>'start')::timestamptz,(e->>'end')::timestamptz,coalesce((e->>'locked')::boolean,false),coalesce(e->>'status','scheduled'))
 on conflict(id) do update set branch_id=excluded.branch_id,subject_id=excluded.subject_id,type_id=excluded.type_id,
 requirement_id=excluded.requirement_id,title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,locked=excluded.locked,status=excluded.status
 where schedule_entries.organization_id=o and schedule_entries.version_id=v and not schedule_entries.locked;
 get diagnostics affected=row_count;
 if affected<>1 then raise exception 'Session belongs to another version or is locked';end if;
 delete from schedule_entry_batches where organization_id=o and entry_id=ent;
 delete from schedule_entry_teachers where organization_id=o and entry_id=ent;
 delete from schedule_entry_rooms where organization_id=o and entry_id=ent;
 insert into schedule_entry_batches select o,ent,value::uuid from jsonb_array_elements_text(e->'batchIds');
 insert into schedule_entry_teachers select o,ent,value::uuid from jsonb_array_elements_text(e->'teacherIds');
 insert into schedule_entry_rooms select o,ent,value::uuid from jsonb_array_elements_text(e->'roomIds');
 return ent;
end$$;

create or replace function public.cp_bump_version(o uuid,v uuid,act text,detail jsonb default '{}') returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare n int;
begin
 update schedule_versions set revision=revision+1 where id=v and organization_id=o returning revision into n;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),act,detail||jsonb_build_object('version',v,'revision',n));
 return n;
end$$;

create or replace function public.cp_require_draft(o uuid,v uuid,expected int) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.state<>'draft' or ver.revision<>expected then raise exception 'Draft changed or not editable';end if;
end$$;

create or replace function public.cp_save_entry(o uuid,v uuid,expected int,e jsonb) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare ent uuid;
begin
 perform cp_require_draft(o,v,expected);ent:=cp_write_entry(o,v,e);perform cp_assert_version(o,v);
 return cp_bump_version(o,v,'entry_saved',jsonb_build_object('entry',ent));
end$$;

create or replace function public.cp_delete_entry(o uuid,v uuid,expected int,entry uuid) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_require_draft(o,v,expected);
 delete from schedule_entries where organization_id=o and version_id=v and id=entry and not locked;
 if not found then raise exception 'Locked or missing entry';end if;
 -- Removing an entry cannot introduce a hard conflict, and permits repairing
 -- a stale invalid draft after changed master data.
 return cp_bump_version(o,v,'entry_deleted',jsonb_build_object('entry',entry));
end$$;

create or replace function public.cp_set_entry_lock(o uuid,v uuid,expected int,entry uuid,locked boolean) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_require_draft(o,v,expected);
 if not locked and not cp_manager(o) then raise exception 'Only managers may unlock';end if;
 update schedule_entries set locked=cp_set_entry_lock.locked where organization_id=o and version_id=v and id=entry;
 if not found then raise exception 'Session missing';end if;
 return cp_bump_version(o,v,'entry_lock_changed',jsonb_build_object('entry',entry,'locked',locked));
end$$;

create or replace function public.cp_apply_generated(o uuid,v uuid,expected int,entries jsonb) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare e jsonb;n int:=0;
begin
 perform cp_require_draft(o,v,expected);
 if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries)>10000 then raise exception 'Invalid entries array';end if;
 if exists(select 1 from jsonb_array_elements(entries) x where jsonb_typeof(x.value) is distinct from 'object') then raise exception 'Invalid entry object';end if;
 if exists(select 1 from jsonb_array_elements(entries) x where x.value->>'id' is not null group by (x.value->>'id')::uuid having count(*)>1) then raise exception 'Duplicate session IDs';end if;
 for e in select value from jsonb_array_elements(entries) loop
  -- Generation returns existing preserved entries along with new entries.
  if exists(select 1 from schedule_entries where organization_id=o and version_id=v and id=(e->>'id')::uuid) then continue;end if;
  perform cp_write_entry(o,v,e);n:=n+1;
 end loop;
 perform cp_assert_version(o,v);
 if n=0 then return expected;end if;
 return cp_bump_version(o,v,'entries_imported_or_generated',jsonb_build_object('added',n));
end$$;

create or replace function public.cp_create_draft(o uuid,w date) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v uuid;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 if w is null or extract(isodow from w)<>1 then raise exception 'Week must start Monday';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 insert into schedule_versions(organization_id,week_start) values(o,w) returning id into v;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'draft_created',jsonb_build_object('version',v,'week',w));
 return v;
end$$;

create or replace function public.cp_review(o uuid,v uuid,expected int) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_require_draft(o,v,expected);perform cp_assert_version(o,v);
 update schedule_versions set state='under_review' where id=v and organization_id=o;
 perform cp_bump_version(o,v,'submitted_for_review');
end$$;
create or replace function public.cp_approve(o uuid,v uuid,expected int) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where id=v and organization_id=o for update;
 if not found or ver.revision<>expected or ver.state<>'under_review' then raise exception 'Review changed or unavailable';end if;
 perform cp_assert_version(o,v);
 update schedule_versions set state='approved' where organization_id=o and id=v;
 return cp_bump_version(o,v,'approved');
end$$;
create or replace function public.cp_reopen(o uuid,v uuid,expected int) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 update schedule_versions set state='draft' where organization_id=o and id=v and revision=expected and (state='under_review' or (state='approved' and cp_manager(o)));
 if not found then raise exception 'Review changed, approved by a manager, or already published';end if;
 return cp_bump_version(o,v,'review_reopened');
end$$;

create unique index schedule_versions_one_current_publication on public.schedule_versions(organization_id,week_start) where state='published';

create or replace function public.cp_publish(o uuid,v uuid,expected int) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;prev uuid;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where id=v and organization_id=o for update;
 if not found or ver.revision<>expected or ver.state<>'approved' then raise exception 'Schedule not approved or changed';end if;
 perform cp_assert_version(o,v);
 for prev in select id from schedule_versions where organization_id=o and week_start=ver.week_start and state='published' for update loop
  update schedule_versions set state='archived' where organization_id=o and id=prev;
  perform cp_bump_version(o,prev,'publication_archived',jsonb_build_object('replacedBy',v));
 end loop;
 update schedule_versions set state='published',published_at=now() where id=v and organization_id=o;
 return cp_bump_version(o,v,'published');
end$$;

create or replace function public.cp_clone_draft(o uuid,v uuid,w date,expected int) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;n uuid;rec schedule_entries;entry jsonb;tz text;shift integer;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 if w is null or extract(isodow from w)<>1 then raise exception 'Week must start Monday';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where id=v and organization_id=o for update;
 if not found or ver.revision<>expected then raise exception 'Source version changed';end if;
 select timezone into tz from organization_settings where organization_id=o;
 shift:=w-ver.week_start;
 n:=cp_create_draft(o,w);
 for rec in select * from schedule_entries where organization_id=o and version_id=v loop
  entry:=jsonb_build_object('id',gen_random_uuid(),'branchId',rec.branch_id,'subjectId',rec.subject_id,'typeId',rec.type_id,
    'title',rec.title,'requirementId',rec.requirement_id,'start',to_char((((rec.starts_at at time zone tz)+shift*interval '1 day') at time zone tz) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'end',to_char((((rec.ends_at at time zone tz)+shift*interval '1 day') at time zone tz) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'locked',rec.locked,'status',case when shift=0 then rec.status else 'scheduled' end,
    'teacherIds',coalesce((select jsonb_agg(teacher_id) from schedule_entry_teachers where organization_id=o and entry_id=rec.id),'[]'::jsonb),
    'batchIds',coalesce((select jsonb_agg(batch_id) from schedule_entry_batches where organization_id=o and entry_id=rec.id),'[]'::jsonb),
    'roomIds',coalesce((select jsonb_agg(room_id) from schedule_entry_rooms where organization_id=o and entry_id=rec.id),'[]'::jsonb));
  perform cp_write_entry(o,n,entry);
 end loop;
 perform cp_assert_version(o,n);perform cp_bump_version(o,n,'draft_cloned',jsonb_build_object('source',v));
 return n;
end$$;

-- Additional protection against role misconfiguration: immutable published
-- entry/association rows, even if direct table grants are added later.
create or replace function public.cp_guard_immutable() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare version uuid;org uuid;
begin
 if tg_op='INSERT' then
  if tg_table_name='schedule_entries' then version:=new.version_id;org:=new.organization_id;
  else select version_id,organization_id into version,org from schedule_entries where id=new.entry_id;end if;
 else
  if tg_table_name='schedule_entries' then version:=old.version_id;org:=old.organization_id;
  else select version_id,organization_id into version,org from schedule_entries where id=old.entry_id;end if;
 end if;
 if exists(select 1 from schedule_versions where id=version and organization_id=org and state in ('published','archived')) then raise exception 'Published snapshot is immutable';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;
do $$declare t text;begin
 foreach t in array array['schedule_entries','schedule_entry_batches','schedule_entry_teachers','schedule_entry_rooms','resource_reservations'] loop
  execute format('create trigger cp_immutable before insert or update or delete on public.%I for each row execute function public.cp_guard_immutable()',t);
 end loop;
end$$;

revoke all on function public.cp_lock_org(uuid),public.cp_lock_master(),public.cp_version_errors(uuid,uuid),public.cp_assert_version(uuid,uuid),public.cp_write_entry(uuid,uuid,jsonb),public.cp_bump_version(uuid,uuid,text,jsonb),public.cp_require_draft(uuid,uuid,int),public.cp_guard_immutable() from public,anon,authenticated;
revoke all on function public.cp_validate_version(uuid,uuid),public.cp_set_entry_lock(uuid,uuid,int,uuid,bool),public.cp_approve(uuid,uuid,int),public.cp_reopen(uuid,uuid,int),public.cp_publish(uuid,uuid,int),public.cp_clone_draft(uuid,uuid,date,int) from public,anon;
grant execute on function public.cp_validate_version(uuid,uuid),public.cp_set_entry_lock(uuid,uuid,int,uuid,bool),public.cp_approve(uuid,uuid,int),public.cp_reopen(uuid,uuid,int),public.cp_publish(uuid,uuid,int),public.cp_clone_draft(uuid,uuid,date,int) to authenticated;
commit;
