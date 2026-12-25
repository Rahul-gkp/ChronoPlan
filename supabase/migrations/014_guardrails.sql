begin;
-- Never allow the required configuration singleton to disappear via the
-- authenticated master-data grants.
revoke delete on public.organization_settings from authenticated,anon;
create or replace function public.cp_check_config() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from pg_timezone_names where name=new.timezone) then raise exception 'Invalid organization timezone';end if;
 if jsonb_typeof(new.branding)<>'object' then raise exception 'Branding must be a JSON object';end if;
 return new;
end$$;
create trigger cp_config_valid before insert or update on public.organization_settings for each row execute function public.cp_check_config();
alter table public.teachers add constraint cp_weekly_off_iso check(weekly_offs <@ array[1,2,3,4,5,6,7]);
alter table public.batches add constraint cp_operating_days_iso check(operating_days <@ array[1,2,3,4,5,6,7]);
alter table public.time_slots add constraint cp_slot_days_iso check(days <@ array[1,2,3,4,5,6,7]);
alter table public.batch_lecture_requirements add constraint cp_requirement_priority check(priority>=1);
alter table public.schedule_entries add constraint cp_entry_title_length check(length(title)<=500);
-- This is a private validation helper. Supabase default ACL may separately
-- grant EXECUTE to anon/authenticated, so revoke explicitly.
revoke all on function public.cp_check_event_entry(uuid,uuid) from public,anon,authenticated;
create or replace function public.cp_assert_version(o uuid,v uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare issue record;
begin
 if not exists(select 1 from organization_settings where organization_id=o) then raise exception 'Organization settings are required';end if;
 select * into issue from cp_version_errors(o,v) limit 1;
 if found then raise exception '%: %',issue.code,issue.message using detail=array_to_string(issue.session_ids,',');end if;
 delete from resource_reservations where organization_id=o and version_id=v;
 insert into resource_reservations(organization_id,version_id,entry_id,kind,resource_id,span)
 select o,v,x.id,a.kind,a.resource_id,tstzrange(x.starts_at,x.ends_at,'[)')
 from schedule_entries x join session_types y on y.id=x.type_id and y.organization_id=o
 cross join lateral (
 select 'batch' kind,b.batch_id resource_id from schedule_entry_batches b where b.organization_id=o and b.entry_id=x.id
 union all select 'teacher',b.teacher_id from schedule_entry_teachers b where b.organization_id=o and b.entry_id=x.id
 union all select 'room',b.room_id from schedule_entry_rooms b where b.organization_id=o and b.entry_id=x.id
 ) a where x.organization_id=o and x.version_id=v and x.status<>'cancelled' and y.blocks_resources;
end$$;
create or replace function public.cp_validate_version(o uuid,v uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) or not exists(select 1 from schedule_versions where id=v and organization_id=o) then raise exception 'Forbidden';end if;
 if not exists(select 1 from organization_settings where organization_id=o) then
  return jsonb_build_array(jsonb_build_object('code','MISSING_SETTINGS','severity','critical','message','Organization settings are required','sessionIds',jsonb_build_array()));
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('code',code,'severity','critical','message',message,'sessionIds',session_ids)) from cp_version_errors(o,v)),'[]'::jsonb);
end$$;
revoke all on function public.cp_assert_version(uuid,uuid),public.cp_check_config() from public,anon,authenticated;
commit;
