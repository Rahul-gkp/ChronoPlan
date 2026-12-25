begin;
create table public.academic_events(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete cascade,
 title text not null check(length(title) between 1 and 200),category text not null default 'special_event',
 starts_at timestamptz not null,ends_at timestamptz not null,branch_id uuid,teacher_id uuid,batch_id uuid,room_id uuid,
 blocks_scheduling boolean not null default true,created_at timestamptz not null default now(),
 check(starts_at<ends_at),foreign key(organization_id,branch_id) references public.branches(organization_id,id),
 foreign key(organization_id,teacher_id) references public.teachers(organization_id,id),
 foreign key(organization_id,batch_id) references public.batches(organization_id,id),
 foreign key(organization_id,room_id) references public.classrooms(organization_id,id)
);
create index on public.academic_events(organization_id,starts_at,ends_at);
alter table public.academic_events enable row level security;
create policy cp_calendar_read on public.academic_events for select to authenticated using(public.cp_editor(organization_id));
create policy cp_calendar_write on public.academic_events for all to authenticated using(public.cp_manager(organization_id)) with check(public.cp_manager(organization_id));
revoke all on public.academic_events from anon,authenticated;
grant select,insert,update,delete on public.academic_events to authenticated;
create trigger cp_calendar_lock before insert or update or delete on public.academic_events for each row execute function public.cp_lock_master();
-- The same scope applies to existing and newly edited drafts. Check after resource associations are installed.
create or replace function public.cp_check_event_entry(o uuid,e uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if exists(select 1 from academic_events a join schedule_entries en on en.organization_id=a.organization_id and en.id=e join session_types st on st.id=en.type_id and st.organization_id=o
  where a.organization_id=o and a.blocks_scheduling and st.blocks_resources and en.status<>'cancelled'
  and (a.branch_id is null or a.branch_id=en.branch_id)
  and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(en.starts_at,en.ends_at,'[)')
  and ((a.teacher_id is null and a.batch_id is null and a.room_id is null)
  or exists(select 1 from schedule_entry_teachers l where l.entry_id=e and l.teacher_id=a.teacher_id)
  or exists(select 1 from schedule_entry_batches l where l.entry_id=e and l.batch_id=a.batch_id)
  or exists(select 1 from schedule_entry_rooms l where l.entry_id=e and l.room_id=a.room_id)))
 then raise exception 'Session overlaps a blocking academic calendar event';end if;
end$$;
revoke all on function public.cp_check_event_entry(uuid,uuid) from public;
create or replace function public.cp_event_entry_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin perform cp_check_event_entry(new.organization_id,new.id);return new;end$$;
create constraint trigger cp_event_entry_guard after insert or update on public.schedule_entries deferrable initially deferred for each row execute function public.cp_event_entry_trigger();
create or replace function public.cp_event_assignment_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin perform cp_check_event_entry(new.organization_id,new.entry_id);return new;end$$;
create constraint trigger cp_event_teacher_guard after insert or update on public.schedule_entry_teachers deferrable initially deferred for each row execute function public.cp_event_assignment_trigger();
create constraint trigger cp_event_batch_guard after insert or update on public.schedule_entry_batches deferrable initially deferred for each row execute function public.cp_event_assignment_trigger();
create constraint trigger cp_event_room_guard after insert or update on public.schedule_entry_rooms deferrable initially deferred for each row execute function public.cp_event_assignment_trigger();
create or replace function public.cp_event_publication_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare e uuid;
begin
 if new.state in ('approved','published') and old.state is distinct from new.state then
  for e in select id from schedule_entries where organization_id=new.organization_id and version_id=new.id loop perform cp_check_event_entry(new.organization_id,e);end loop;
 end if;
 return new;
end$$;
create trigger cp_event_publication_guard before update of state on public.schedule_versions for each row execute function public.cp_event_publication_guard();
commit;
