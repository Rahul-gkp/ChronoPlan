-- One explicit manager confirmation can complete the existing review lifecycle
-- atomically. No existing role, immutable snapshot, validation or audit path is
-- replaced; the original individual stage RPCs remain available.
begin;

create or replace function public.cp_v7_publish_preview(o uuid,v uuid,expected int) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;prev schedule_versions;findings jsonb;sample jsonb;branch_rows jsonb;session_count int;active_count int;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v;
 if not found or expected is null or ver.revision<>expected or ver.state not in ('draft','under_review','approved') then
  raise exception 'Version changed or unavailable; reload the timetable';end if;
 select * into prev from schedule_versions where organization_id=o and week_start=ver.week_start and state='published';
 findings:=cp_validate_version(o,v);
 select coalesce(jsonb_agg(x.value order by x.ord),'[]') into sample
 from jsonb_array_elements(findings) with ordinality x(value,ord)
 where x.ord<=20;
 select count(*)::int,count(*) filter(where status<>'cancelled')::int into session_count,active_count
 from schedule_entries where organization_id=o and version_id=v;
 -- Include empty active branches and previously represented inactive branches;
 -- a week publication is whole-organisation, never a filtered-branch update.
 with proposed as (
  select branch_id,count(*)::int total,count(*) filter(where status<>'cancelled')::int active
  from schedule_entries where organization_id=o and version_id=v group by branch_id
 ),old as (
  select branch_id,count(*)::int total,count(*) filter(where status<>'cancelled')::int active
  from schedule_entries where organization_id=o and version_id=prev.id group by branch_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('branchId',b.id,'name',b.name,'sessions',coalesce(p.total,0),'activeSessions',coalesce(p.active,0),
  'previousSessions',coalesce(a.total,0),'previousActiveSessions',coalesce(a.active,0)) order by b.name,b.id),'[]') into branch_rows
 from branches b left join proposed p on p.branch_id=b.id left join old a on a.branch_id=b.id
 where b.organization_id=o and (b.active or p.branch_id is not null or a.branch_id is not null);
 return jsonb_build_object('versionId',ver.id,'revision',ver.revision,'state',ver.state,'weekStart',ver.week_start,
  'previousPublishedId',prev.id,'previousPublishedRevision',prev.revision,
  'sessionCount',session_count,'activeSessionCount',active_count,'branches',branch_rows,
  'conflictCount',jsonb_array_length(findings),'conflicts',sample);
end$$;

create or replace function public.cp_v7_easy_publish(o uuid,v uuid,expected int,previous_id uuid,previous_revision int,confirmed boolean) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;prev schedule_versions;r int;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 if confirmed is distinct from true then raise exception 'Explicit publication confirmation is required';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or expected is null or ver.revision<>expected or ver.state not in ('draft','under_review','approved') then
  raise exception 'Version changed or unavailable; reload the timetable';end if;
 select * into prev from schedule_versions where organization_id=o and week_start=ver.week_start and state='published' for update;
 if prev.id is distinct from previous_id or prev.revision is distinct from previous_revision then
  raise exception 'The current published timetable changed; review the replacement again';end if;
 -- A blank draft could accidentally archive a whole institute's week. For
 -- an intentionally empty week the existing explicit stages remain available.
 if not exists(select 1 from schedule_entries where organization_id=o and version_id=v) then
  raise exception 'Quick publication requires at least one planned session; use the individual stages for an intentional empty week';end if;
 r:=ver.revision;
 if ver.state='draft' then
  perform cp_review(o,v,r);
  select revision into r from schedule_versions where organization_id=o and id=v;
 end if;
 if ver.state in ('draft','under_review') then
  r:=cp_approve(o,v,r);
 end if;
 -- Mandatory server validation runs again in the actual publish RPC, under
 -- the same org lock. Its audit, archive and immutable snapshot triggers run
 -- normally. Any exception rolls back all earlier transitions and reservations.
 r:=cp_publish(o,v,r);
 return jsonb_build_object('versionId',v,'revision',r,'state','published','weekStart',ver.week_start,'archivedVersionId',prev.id);
end$$;

revoke all on function public.cp_v7_publish_preview(uuid,uuid,int),public.cp_v7_easy_publish(uuid,uuid,int,uuid,int,boolean) from public,anon,authenticated;
grant execute on function public.cp_v7_publish_preview(uuid,uuid,int),public.cp_v7_easy_publish(uuid,uuid,int,uuid,int,boolean) to authenticated;
do $$begin if exists(select 1 from pg_roles where rolname='service_role') then
 revoke all on function public.cp_v7_publish_preview(uuid,uuid,int),public.cp_v7_easy_publish(uuid,uuid,int,uuid,int,boolean) from service_role;
end if;end$$;
commit;
