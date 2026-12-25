begin;
create or replace function public.cp_create_draft(o uuid,w date) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v uuid;
begin if not cp_editor(o) then raise exception 'Forbidden'; end if;
if extract(isodow from w)<>1 then raise exception 'Week must start Monday'; end if;
insert into schedule_versions(organization_id,week_start) values(o,w) returning id into v;
return v; end$$;
create or replace function public.cp_save_entry(o uuid,v uuid,expected int,e jsonb) returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions; ent uuid; br uuid; sub uuid; typ session_types; st timestamptz; en timestamptz; t uuid; b uuid; r uuid; t_count int; b_count int; room_cap bigint:=0; batch_cap bigint:=0; prior schedule_entries; canceled boolean; d date; tz text; requires_rooms boolean;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where id=v and organization_id=o for update;
 if not found or ver.state<>'draft' or ver.revision<>expected then raise exception 'Draft changed or is not editable';end if;
 ent:=coalesce((e->>'id')::uuid,gen_random_uuid());br:=(e->>'branchId')::uuid;sub:=nullif(e->>'subjectId','')::uuid;st:=(e->>'start')::timestamptz;en:=(e->>'end')::timestamptz;canceled:=coalesce(e->>'status','scheduled')='cancelled';
 select * into prior from schedule_entries where id=ent and organization_id=o and version_id=v;
 if found and prior.locked then raise exception 'Session is locked';end if;
 select * into typ from session_types where id=(e->>'typeId')::uuid and organization_id=o;
 if not found then raise exception 'Unknown session type';end if;
 select timezone,rooms_required into tz,requires_rooms from organization_settings where organization_id=o;
 d:=(st at time zone tz)::date;
 if en<=st or d<ver.week_start or d>ver.week_start+6 or (en at time zone tz)::date<>d then raise exception 'Session not within week or invalid interval';end if;
 if not exists(select 1 from branches where organization_id=o and id=br and active and (st at time zone tz)::time>=open and (en at time zone tz)::time<=close) then raise exception 'Branch hours invalid';end if;
 if not canceled then
 if typ.teacher_required and jsonb_array_length(e->'teacherIds')=0 then raise exception 'Teacher required';end if;
 if typ.batch_required and jsonb_array_length(e->'batchIds')=0 then raise exception 'Batch required';end if;
 if (typ.room_required or (requires_rooms and typ.blocks_resources)) and jsonb_array_length(e->'roomIds')=0 then raise exception 'Room required';end if;
 end if;
 for b in select value::uuid from jsonb_array_elements_text(e->'batchIds') loop
  if not exists(select 1 from batches where organization_id=o and id=b and active and branch_id=br and extract(isodow from d)::int=any(operating_days)) then raise exception 'Invalid batch or operating day';end if;
  if sub is not null and not canceled and not exists(select 1 from batch_subjects where organization_id=o and batch_id=b and subject_id=sub) then raise exception 'Subject not assigned to batch';end if;
  select batch_cap+strength into batch_cap from batches where organization_id=o and id=b;
  if not canceled and typ.blocks_resources and (select count(*) from schedule_entries x join schedule_entry_batches a on a.entry_id=x.id where x.version_id=v and x.id<>ent and a.batch_id=b and x.status<>'cancelled' and (x.starts_at at time zone tz)::date=d and exists(select 1 from session_types z where z.id=x.type_id and z.blocks_resources)) >= (select max_daily_classes from batches where id=b and organization_id=o) then raise exception 'Batch daily workload exceeded';end if;
 end loop;
 for t in select value::uuid from jsonb_array_elements_text(e->'teacherIds') loop
  if not exists(select 1 from teachers where organization_id=o and id=t and active and not extract(isodow from d)::int=any(weekly_offs)) then raise exception 'Teacher inactive or weekly off';end if;
  if not canceled then
   if sub is not null and not exists(select 1 from teacher_subjects where organization_id=o and teacher_id=t and subject_id=sub) then raise exception 'Teacher subject eligibility missing'; end if;
   if not exists(select 1 from teacher_branches where organization_id=o and teacher_id=t and branch_id=br) then raise exception 'Teacher branch eligibility missing';end if;
   if exists(select 1 from jsonb_array_elements_text(e->'batchIds') k where not exists(select 1 from teacher_batches a where a.organization_id=o and a.teacher_id=t and a.batch_id=k.value::uuid)) then raise exception 'Teacher batch eligibility missing';end if;
   if exists(select 1 from teacher_availability a where a.organization_id=o and a.teacher_id=t and (a.branch_id is null or a.branch_id=br) and a.state in ('unavailable','approved_leave','reserved') and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(st,en,'[)')) then raise exception 'Teacher unavailable';end if;
   if exists(select 1 from schedule_entries x join schedule_entry_teachers a on a.entry_id=x.id join teachers tt on tt.id=t where x.version_id=v and x.id<>ent and a.teacher_id=t and x.status<>'cancelled' and (x.starts_at at time zone tz)::date=d and x.ends_at<=st and extract(epoch from st-x.ends_at)/60<greatest(tt.min_break_minutes,case when x.branch_id=br then 0 else coalesce((select minutes from branch_travel_times where organization_id=o and from_branch_id=x.branch_id and to_branch_id=br),100000) end)) then raise exception 'Travel or break infeasible';end if;
   if exists(select 1 from schedule_entries x join schedule_entry_teachers a on a.entry_id=x.id join teachers tt on tt.id=t where x.version_id=v and x.id<>ent and a.teacher_id=t and x.status<>'cancelled' and (x.starts_at at time zone tz)::date=d and x.starts_at>=en and extract(epoch from x.starts_at-en)/60<greatest(tt.min_break_minutes,case when x.branch_id=br then 0 else coalesce((select minutes from branch_travel_times where organization_id=o and from_branch_id=br and to_branch_id=x.branch_id),100000) end)) then raise exception 'Travel or break infeasible';end if;
   if typ.counts_workload and exists(select 1 from teachers tt where tt.id=t and (select count(*) from schedule_entries x join schedule_entry_teachers a on a.entry_id=x.id join session_types z on z.id=x.type_id where x.version_id=v and x.id<>ent and a.teacher_id=t and x.status<>'cancelled' and z.counts_workload)>=tt.max_weekly_lectures) then raise exception 'Teacher weekly workload exceeded';end if;
   if typ.counts_workload and exists(select 1 from teachers tt where tt.id=t and ((select count(*) from schedule_entries x join schedule_entry_teachers a on a.entry_id=x.id join session_types z on z.id=x.type_id where x.version_id=v and x.id<>ent and a.teacher_id=t and x.status<>'cancelled' and z.counts_workload and (x.starts_at at time zone tz)::date=d)>=tt.max_daily_lectures or (select coalesce(sum(extract(epoch from x.ends_at-x.starts_at)/60),0) from schedule_entries x join schedule_entry_teachers a on a.entry_id=x.id join session_types z on z.id=x.type_id where x.version_id=v and x.id<>ent and a.teacher_id=t and x.status<>'cancelled' and z.counts_workload and (x.starts_at at time zone tz)::date=d)+extract(epoch from en-st)/60>tt.max_daily_minutes)) then raise exception 'Teacher daily workload exceeded';end if;
  end if;
 end loop;
 for r in select value::uuid from jsonb_array_elements_text(e->'roomIds') loop
  if not exists(select 1 from classrooms where organization_id=o and id=r and active and branch_id=br) then raise exception 'Invalid classroom';end if;
  select room_cap+capacity into room_cap from classrooms where organization_id=o and id=r;
 end loop;
 if not canceled and jsonb_array_length(e->'roomIds')>0 and room_cap<batch_cap then raise exception 'Room capacity exceeded';end if;
 if exists(select 1 from schedule_entries where id=ent and (version_id<>v or organization_id<>o)) then raise exception 'Entry belongs to another version';end if;
 insert into schedule_entries(id,organization_id,version_id,branch_id,subject_id,type_id,requirement_id,title,starts_at,ends_at,locked,status) values(ent,o,v,br,sub,typ.id,nullif(e->>'requirementId','')::uuid,coalesce(e->>'title',''),st,en,coalesce((e->>'locked')::boolean,false),coalesce(e->>'status','scheduled')) on conflict(id) do update set branch_id=excluded.branch_id,subject_id=excluded.subject_id,type_id=excluded.type_id,requirement_id=excluded.requirement_id,title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,locked=excluded.locked,status=excluded.status;
 delete from resource_reservations where entry_id=ent;
 delete from schedule_entry_batches where entry_id=ent;
 delete from schedule_entry_teachers where entry_id=ent;
 delete from schedule_entry_rooms where entry_id=ent;
 for b in select value::uuid from jsonb_array_elements_text(e->'batchIds') loop
  insert into schedule_entry_batches values(o,ent,b);
  if typ.blocks_resources and not canceled then insert into resource_reservations values(o,v,ent,'batch',b,tstzrange(st,en,'[)'));end if;
 end loop;
 for t in select value::uuid from jsonb_array_elements_text(e->'teacherIds') loop
  insert into schedule_entry_teachers values(o,ent,t);
  if typ.blocks_resources and not canceled then insert into resource_reservations values(o,v,ent,'teacher',t,tstzrange(st,en,'[)'));end if;
 end loop;
 for r in select value::uuid from jsonb_array_elements_text(e->'roomIds') loop
  insert into schedule_entry_rooms values(o,ent,r);
  if typ.blocks_resources and not canceled then insert into resource_reservations values(o,v,ent,'room',r,tstzrange(st,en,'[)'));end if;
 end loop;
 update schedule_versions set revision=revision+1 where id=v returning revision into expected;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'entry_saved',jsonb_build_object('version',v,'entry',ent,'revision',expected));
 return expected;
end$$;
create or replace function public.cp_delete_entry(o uuid,v uuid,expected int,entry uuid) returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.state<>'draft' or ver.revision<>expected then raise exception 'Draft changed or not editable';end if;
 delete from schedule_entries where organization_id=o and version_id=v and id=entry and not locked;
 if not found then raise exception 'Locked or missing entry';end if;
 update schedule_versions set revision=revision+1 where id=v returning revision into expected;return expected;
end$$;
create or replace function public.cp_review(o uuid,v uuid,expected int) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin if not cp_editor(o) then raise exception 'Forbidden';end if;
update schedule_versions set state='under_review' where organization_id=o and id=v and state='draft' and revision=expected;
if not found then raise exception 'Draft unavailable';end if;
end$$;
-- Publication intentionally gated until full server-side mandatory revalidation is implemented.
-- A manager can approve a version for review, but this checkpoint does not allow anonymous publication.
revoke all on function public.cp_create_draft(uuid,date),public.cp_save_entry(uuid,uuid,int,jsonb),public.cp_delete_entry(uuid,uuid,int,uuid),public.cp_review(uuid,uuid,int) from public;
grant execute on function public.cp_create_draft(uuid,date),public.cp_save_entry(uuid,uuid,int,jsonb),public.cp_delete_entry(uuid,uuid,int,uuid),public.cp_review(uuid,uuid,int) to authenticated;
commit;
