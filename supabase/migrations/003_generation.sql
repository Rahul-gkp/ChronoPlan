begin;
create or replace function public.cp_apply_generated(o uuid,v uuid,expected int,entries jsonb) returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare e jsonb; ver schedule_versions;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.state<>'draft' or ver.revision<>expected then raise exception 'Draft changed; regenerate';end if;
 if jsonb_typeof(entries)<>'array' or jsonb_array_length(entries)>10000 then raise exception 'Invalid entries array';end if;
 for e in select value from jsonb_array_elements(entries) loop
  if exists(select 1 from schedule_entries where organization_id=o and version_id=v and id=(e->>'id')::uuid) then continue;end if;
  expected:=cp_save_entry(o,v,expected,e);
 end loop;
 return expected;
end$$;
revoke all on function public.cp_apply_generated(uuid,uuid,int,jsonb) from public;
grant execute on function public.cp_apply_generated(uuid,uuid,int,jsonb) to authenticated;
commit;
