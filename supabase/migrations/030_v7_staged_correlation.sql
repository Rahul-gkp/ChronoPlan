-- V7 staged generation protects against accidentally adopting another editor's
-- active deduplicated request for the same draft/revision. This projection adds
-- only a UUID correlation identifier, never the raw request or worker lease.
begin;
create or replace function public.cp_scheduler_job_projection(j public.generation_jobs) returns jsonb
language sql stable set search_path=public,pg_temp as $$
 select jsonb_build_object('id',j.id,'draftId',j.draft_id,'revision',j.expected_revision,
 'status',j.status,'progress',j.progress,'result',j.result,'error',j.error,'attempt',j.attempt,
 'createdAt',j.created_at,'updatedAt',j.updated_at,'retryAt',j.lease_until,
 'clientRequestId',case when j.request->>'clientRequestId'~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                         then j.request->>'clientRequestId' else null end);
$$;
revoke all on function public.cp_scheduler_job_projection(public.generation_jobs) from public,anon,authenticated;
-- One-click next-week preparation is atomic: unlike ordinary create-draft
-- (which intentionally permits alternatives), never creates a second version
-- for an already-covered week.
create or replace function public.cp_v7_prepare_week(o uuid,w date) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 if w is null or extract(isodow from w)<>1 then raise exception 'Week must start Monday';end if;
 perform cp_lock_org(o);
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 if exists(select 1 from schedule_versions where organization_id=o and week_start=w and state<>'archived') then
  raise exception 'An existing timetable already covers this week';
 end if;
 return cp_create_draft(o,w);
end$$;
revoke all on function public.cp_v7_prepare_week(uuid,date) from public,anon,authenticated;
grant execute on function public.cp_v7_prepare_week(uuid,date) to authenticated;
commit;
