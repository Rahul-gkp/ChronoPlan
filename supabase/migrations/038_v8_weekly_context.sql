-- V8 one-click weekly generation: a read-only authoritative planning snapshot.
-- Unlike a browser table fetch, this cannot truncate resource/entry rows at the
-- Data API page ceiling. Existing V7 draft creation and edits still own writes.
begin;
create or replace function public.cp_v8_weekly_context(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare tz text;today date;w date;versions jsonb;ver schedule_versions;prev schedule_versions;payload jsonb;busy int;
begin
 if auth.uid() is null or not cp_editor(o) then raise exception 'Forbidden';end if;
 select timezone into tz from organization_settings where organization_id=o;
 if tz is null then raise exception 'Organisation timezone not configured';end if;
 today:=(now() at time zone tz)::date;
 w:=today+ (8-extract(isodow from today)::int);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'weekStart',week_start,'state',state,'revision',revision) order by created_at,id),'[]'::jsonb)
 into versions from schedule_versions where organization_id=o and week_start=w and state<>'archived';
 -- Never pick one of several versions automatically; managers select explicitly in Studio.
 if jsonb_array_length(versions)=1 then
  select * into ver from schedule_versions where organization_id=o and id=(versions->0->>'id')::uuid;
 end if;
 select * into prev from schedule_versions where organization_id=o and week_start=w-7 and state='published' order by published_at desc nulls last,created_at desc limit 1;
 select count(*) into busy from v8_weekly_runs where organization_id=o and week_start=w and state in ('pending','queued');
 if ver.id is not null then
  busy:=busy+(select count(*) from generation_jobs where organization_id=o and draft_id=ver.id and status in ('queued','running'))
    +(select count(*) from logic_generation_jobs where organization_id=o and draft_id=ver.id and status in ('queued','running'));
 end if;
 payload:=cp_automation_request(o,ver.id,w,coalesce(ver.revision,0),case when ver.id is null then '[]'::jsonb else cp_snapshot_entries(o,ver.id) end,'fill',null);
 -- Include labels only for current tenant's rooms. Solver gateways keep their
 -- original allowlisted request contract; building labels are display metadata.
 payload:=jsonb_set(payload,'{rooms}',coalesce((select jsonb_agg(x.value||jsonb_build_object('buildingName',c.building_name))
  from jsonb_array_elements(payload->'rooms') x(value) join classrooms c on c.organization_id=o and c.id=(x.value->>'id')::uuid),'[]'::jsonb));
 -- No teacher contact fields, credential material or raw generation jobs are exposed.
 if octet_length(payload::text)>10000000 then raise exception 'Weekly planning snapshot too large; use narrower generation in Studio';end if;
 return jsonb_build_object('weekStart',w,'timezone',tz,'versions',versions,'current',case when ver.id is null then null else jsonb_build_object('id',ver.id,'weekStart',ver.week_start,'state',ver.state,'revision',ver.revision,'entries',payload->'existing') end,
 'previous',case when prev.id is null then null else jsonb_build_object('id',prev.id,'weekStart',prev.week_start,'state',prev.state,'revision',prev.revision,'entries',payload->'previousWeek') end,'activeWork',busy,'request',payload);
end$$;
revoke all on function public.cp_v8_weekly_context(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cp_v8_weekly_context(uuid) to authenticated;
commit;
