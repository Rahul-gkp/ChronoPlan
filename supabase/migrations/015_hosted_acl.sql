-- Hosted Supabase installs can retain automatic table and function grants
-- even when automatically exposing new Data API objects is disabled.
-- Restrict exactly the ChronoPlan application tables / functions. Do not
-- alter global default privileges, existing external tables, platform
-- event triggers, service-role grants or auth/storage/realtime schemas.
begin;

-- Reset effective direct grants for the three public-facing roles and
-- restore only the application's documented authenticated CRUD subset.
-- ALL intentionally also removes TRUNCATE, REFERENCES, TRIGGER and, when
-- the server is PostgreSQL 17+, MAINTAIN without needing version-specific SQL.
revoke all privileges on table
 public.organizations,public.organization_members,public.organization_settings,
 public.branches,public.subjects,public.courses,public.teachers,public.batches,public.classrooms,
 public.teacher_subjects,public.teacher_batches,public.teacher_branches,public.teacher_aliases,public.batch_subjects,
 public.teacher_availability,public.time_slots,public.session_types,public.branch_travel_times,
 public.batch_lecture_requirements,public.requirement_batches,public.schedule_versions,public.schedule_entries,
 public.schedule_entry_batches,public.schedule_entry_teachers,public.schedule_entry_rooms,
 public.resource_reservations,public.audit_logs,public.published_entry_snapshots,public.published_batch_snapshots,
 public.public_schedule_links,public.notifications,public.teacher_user_links,
 public.teacher_leave_requests,public.session_status_logs,public.academic_events
from public,anon,authenticated;

grant select on table
 public.organizations,public.organization_members,public.organization_settings,
 public.branches,public.subjects,public.courses,public.teachers,public.batches,public.classrooms,
 public.teacher_subjects,public.teacher_batches,public.teacher_branches,public.teacher_aliases,public.batch_subjects,
 public.teacher_availability,public.time_slots,public.session_types,public.branch_travel_times,
 public.batch_lecture_requirements,public.requirement_batches,public.schedule_versions,public.schedule_entries,
 public.schedule_entry_batches,public.schedule_entry_teachers,public.schedule_entry_rooms,
 public.resource_reservations,public.audit_logs,public.notifications,public.teacher_user_links,
 public.teacher_leave_requests,public.session_status_logs,public.academic_events
to authenticated;

grant insert,update on public.organization_settings to authenticated;
grant insert,update,delete on table
 public.branches,public.subjects,public.courses,public.teachers,public.batches,public.classrooms,
 public.teacher_subjects,public.teacher_batches,public.teacher_branches,public.teacher_aliases,public.batch_subjects,
 public.teacher_availability,public.time_slots,public.session_types,public.branch_travel_times,
 public.batch_lecture_requirements,public.requirement_batches,public.academic_events
to authenticated;

-- Internal-only helpers/triggers never need direct invocation by an API role.
-- Installed triggers continue to run with their existing security context.
revoke all privileges on function
 public.cp_lock_org(uuid),public.cp_lock_master(),public.cp_version_errors(uuid,uuid),
 public.cp_base_version_errors(uuid,uuid),public.cp_assert_version(uuid,uuid),
 public.cp_write_entry(uuid,uuid,jsonb),public.cp_bump_version(uuid,uuid,text,jsonb),
 public.cp_require_draft(uuid,uuid,int),public.cp_guard_immutable(),
 public.cp_capture_publication(),public.cp_reject_snapshot_mutation(),
 public.cp_schedule_notification(),public.cp_check_event_entry(uuid,uuid),
 public.cp_event_entry_trigger(),public.cp_event_assignment_trigger(),
 public.cp_event_publication_guard(),public.cp_check_config()
from public,anon,authenticated;

-- Explicit authenticated allowlist: RLS role predicates and intended app RPCs.
-- Reset any residual direct privileges before recreating the allowlist.
revoke all privileges on function
 public.cp_member(uuid),public.cp_manager(uuid),public.cp_editor(uuid),public.cp_owner(uuid),
 public.cp_create_organization(text,text),public.cp_create_draft(uuid,date),
 public.cp_save_entry(uuid,uuid,int,jsonb),public.cp_delete_entry(uuid,uuid,int,uuid),
 public.cp_review(uuid,uuid,int),public.cp_apply_generated(uuid,uuid,int,jsonb),
 public.cp_validate_version(uuid,uuid),public.cp_set_entry_lock(uuid,uuid,int,uuid,bool),
 public.cp_approve(uuid,uuid,int),public.cp_reopen(uuid,uuid,int),public.cp_publish(uuid,uuid,int),
 public.cp_clone_draft(uuid,uuid,date,int),public.cp_member_role(uuid),
 public.cp_set_public_batch(uuid,uuid,bool),public.cp_list_public_batches(uuid),
 public.cp_import_requirements(uuid,jsonb),public.cp_notification_read(uuid,uuid),
 public.cp_set_member(uuid,uuid,text),public.cp_remove_member(uuid,uuid),
 public.cp_teacher_link(uuid,uuid,uuid),public.cp_teacher_portal(uuid,date),
 public.cp_request_leave(uuid,timestamptz,timestamptz,text),public.cp_decide_leave(uuid,uuid,bool),
 public.cp_confirm_session(uuid,uuid,text,text),public.cp_public_schedule(text,text,date)
from public,anon,authenticated;

grant execute on function
 public.cp_member(uuid),public.cp_manager(uuid),public.cp_editor(uuid),public.cp_owner(uuid),
 public.cp_create_organization(text,text),public.cp_create_draft(uuid,date),
 public.cp_save_entry(uuid,uuid,int,jsonb),public.cp_delete_entry(uuid,uuid,int,uuid),
 public.cp_review(uuid,uuid,int),public.cp_apply_generated(uuid,uuid,int,jsonb),
 public.cp_validate_version(uuid,uuid),public.cp_set_entry_lock(uuid,uuid,int,uuid,bool),
 public.cp_approve(uuid,uuid,int),public.cp_reopen(uuid,uuid,int),public.cp_publish(uuid,uuid,int),
 public.cp_clone_draft(uuid,uuid,date,int),public.cp_member_role(uuid),
 public.cp_set_public_batch(uuid,uuid,bool),public.cp_list_public_batches(uuid),
 public.cp_import_requirements(uuid,jsonb),public.cp_notification_read(uuid,uuid),
 public.cp_set_member(uuid,uuid,text),public.cp_remove_member(uuid,uuid),
 public.cp_teacher_link(uuid,uuid,uuid),public.cp_teacher_portal(uuid,date),
 public.cp_request_leave(uuid,timestamptz,timestamptz,text),public.cp_decide_leave(uuid,uuid,bool),
 public.cp_confirm_session(uuid,uuid,text,text),public.cp_public_schedule(text,text,date)
to authenticated;

grant execute on function public.cp_public_schedule(text,text,date) to anon;

-- Supabase normally provides a dedicated extensions schema. Move only
-- ChronoPlan's btree_gist extension if it is currently in public, relocatable,
-- and the existing migration role owns it and has CREATE on extensions.
-- Existing operator classes/constraints reference object OIDs and remain intact.
-- Do not create an extensions schema or move anything in other installations.
do $$
declare ex record;
begin
 select e.extrelocatable,e.extowner,n.nspname
 into ex from pg_extension e join pg_namespace n on n.oid=e.extnamespace
 where e.extname='btree_gist';
 if not found then raise exception 'ChronoPlan requires btree_gist';end if;
 if ex.nspname<>'public' then return;end if;
 if to_regnamespace('extensions') is null or not ex.extrelocatable
 or not pg_has_role(current_user,ex.extowner,'USAGE')
 or not has_schema_privilege(current_user,'extensions','CREATE') then
  raise notice 'btree_gist remains in public: existing relocatable target schema and owner rights are required';
  return;
 end if;
 alter extension btree_gist set schema extensions;
end$$;
commit;
