begin;
-- Extend diagnostics, review and publication revalidation to the academic
-- calendar without weakening the earlier normalized entry checks.
alter function public.cp_version_errors(uuid,uuid) rename to cp_base_version_errors;
create or replace function public.cp_version_errors(o uuid,v uuid)
returns table(code text,message text,session_ids uuid[])
language sql stable security definer set search_path=public,pg_temp as $$
select * from cp_base_version_errors(o,v)
union all
select 'ACADEMIC_EVENT','Session overlaps a blocking academic calendar event',array[en.id]
from schedule_entries en join session_types st on st.id=en.type_id and st.organization_id=o
join academic_events a on a.organization_id=o and a.blocks_scheduling and (a.branch_id is null or a.branch_id=en.branch_id)
and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(en.starts_at,en.ends_at,'[)')
and ((a.teacher_id is null and a.batch_id is null and a.room_id is null)
 or exists(select 1 from schedule_entry_teachers l where l.organization_id=o and l.entry_id=en.id and l.teacher_id=a.teacher_id)
 or exists(select 1 from schedule_entry_batches l where l.organization_id=o and l.entry_id=en.id and l.batch_id=a.batch_id)
 or exists(select 1 from schedule_entry_rooms l where l.organization_id=o and l.entry_id=en.id and l.room_id=a.room_id))
where en.organization_id=o and en.version_id=v and st.blocks_resources and en.status<>'cancelled'
union all
select 'REQUIREMENT_MISMATCH','Session does not match its linked lecture requirement',array[en.id]
from schedule_entries en join batch_lecture_requirements r on r.organization_id=o and r.id=en.requirement_id
where en.organization_id=o and en.version_id=v and en.status<>'cancelled'
and (r.branch_id<>en.branch_id or r.subject_id is distinct from en.subject_id or r.duration_minutes<>extract(epoch from en.ends_at-en.starts_at)/60
 or (select array_agg(b.batch_id order by b.batch_id) from requirement_batches b where b.organization_id=o and b.requirement_id=r.id)
 is distinct from (select array_agg(b.batch_id order by b.batch_id) from schedule_entry_batches b where b.organization_id=o and b.entry_id=en.id))
$$;
revoke all on function public.cp_version_errors(uuid,uuid),public.cp_base_version_errors(uuid,uuid) from public,anon,authenticated;
commit;
