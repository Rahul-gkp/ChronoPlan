begin;
create table public.notifications(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 event_key text not null, title text not null, message text not null,
 created_at timestamptz not null default now(), read_at timestamptz,
 unique(organization_id,recipient_id,event_key)
);
create index on public.notifications(recipient_id,organization_id,created_at desc);
alter table public.notifications enable row level security;
create policy cp_notification_read on public.notifications for select to authenticated using(recipient_id=auth.uid() and public.cp_member(organization_id));
revoke all on public.notifications from anon,authenticated;
grant select on public.notifications to authenticated;
create or replace function public.cp_notification_read(o uuid,n uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.cp_member(o) then raise exception 'Forbidden';end if;
 update notifications set read_at=coalesce(read_at,now()) where organization_id=o and recipient_id=auth.uid() and id=n;
 if not found then raise exception 'Notification not found';end if;
end$$;
revoke all on function public.cp_notification_read(uuid,uuid) from public;
grant execute on function public.cp_notification_read(uuid,uuid) to authenticated;
create or replace function public.cp_schedule_notification() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare label text; msg text;
begin
 if old.state is not distinct from new.state then return new;end if;
 case new.state
 when 'under_review' then label:='Timetable awaiting review';
 when 'approved' then label:='Timetable approved';
 when 'published' then label:='New timetable published';
 when 'archived' then label:='Timetable version archived';
 when 'draft' then label:='Timetable reopened as draft';
 else return new;
 end case;
 msg:='Academic week starting '||new.week_start::text||' — revision '||new.revision::text||'.';
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 select new.organization_id,m.user_id,new.id::text||':'||new.revision::text||':'||new.state,label,msg
 from organization_members m where m.organization_id=new.organization_id
 and (m.role in ('owner','academic_manager','operator') or (new.state='published' and m.role in ('teacher','branch_manager','viewer')))
 on conflict(organization_id,recipient_id,event_key) do nothing;
 return new;
end$$;
revoke all on function public.cp_schedule_notification() from public;
create trigger cp_schedule_state_notification after update of state on public.schedule_versions
 for each row execute function public.cp_schedule_notification();
commit;
