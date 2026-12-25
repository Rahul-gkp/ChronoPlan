begin;
create or replace function public.cp_owner(o uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from organization_members where organization_id=o and user_id=auth.uid() and role='owner')
$$;
create table public.teacher_user_links(
 organization_id uuid not null, teacher_id uuid not null, user_id uuid not null,
 primary key(organization_id,teacher_id), unique(organization_id,user_id),
 foreign key(organization_id,teacher_id) references public.teachers(organization_id,id) on delete cascade,
 foreign key(organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
create table public.teacher_leave_requests(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,teacher_id uuid not null,
 requested_by uuid not null references auth.users(id),starts_at timestamptz not null,ends_at timestamptz not null,
 reason text not null check(length(reason)<=500),state text not null default 'pending' check(state in ('pending','approved','rejected','cancelled')),
 created_at timestamptz not null default now(),decided_by uuid references auth.users(id),decided_at timestamptz,
 check(starts_at<ends_at),foreign key(organization_id,teacher_id) references public.teachers(organization_id,id)
);
create table public.session_status_logs(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,entry_id uuid not null,
 teacher_id uuid not null,actor uuid not null references auth.users(id),
 status text not null check(status in ('confirmed_completed','reported_cancelled','timing_change_requested')),
 note text not null default '' check(length(note)<=500),created_at timestamptz not null default now(),
 foreign key(organization_id,entry_id) references public.schedule_entries(organization_id,id),
 foreign key(organization_id,teacher_id) references public.teachers(organization_id,id)
);
create unique index cp_status_dedupe on public.session_status_logs(organization_id,entry_id,teacher_id,status,note);
alter table public.teacher_user_links enable row level security;
alter table public.teacher_leave_requests enable row level security;
alter table public.session_status_logs enable row level security;
create policy teacher_link_read on public.teacher_user_links for select to authenticated using(user_id=auth.uid() or public.cp_owner(organization_id));
create policy teacher_leave_read on public.teacher_leave_requests for select to authenticated using(requested_by=auth.uid() or public.cp_manager(organization_id));
create policy teacher_log_read on public.session_status_logs for select to authenticated using(actor=auth.uid() or public.cp_manager(organization_id));
revoke all on public.teacher_user_links,public.teacher_leave_requests,public.session_status_logs from anon,authenticated;
grant select on public.teacher_user_links,public.teacher_leave_requests,public.session_status_logs to authenticated;
create or replace function public.cp_set_member(o uuid,u uuid,r text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_lock_org(o);
 if not cp_owner(o) then raise exception 'Owner required';end if;
 if r not in ('academic_manager','branch_manager','operator','teacher','viewer') then raise exception 'Invalid role';end if;
 if u=auth.uid() or exists(select 1 from organization_members where organization_id=o and user_id=u and role='owner') then raise exception 'Owner role cannot be changed here';end if;
 insert into organization_members(organization_id,user_id,role) values(o,u,r)
 on conflict(organization_id,user_id) do update set role=excluded.role;
 if r<>'teacher' then delete from teacher_user_links where organization_id=o and user_id=u;end if;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'member_role_set',jsonb_build_object('user_id',u,'role',r));
end$$;
create or replace function public.cp_remove_member(o uuid,u uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_lock_org(o);
 if not cp_owner(o) or u=auth.uid() then raise exception 'Owner required; cannot remove self';end if;
 delete from organization_members where organization_id=o and user_id=u and role<>'owner';
 if not found then raise exception 'Member not found or is owner';end if;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'member_removed',jsonb_build_object('user_id',u));
end$$;
create or replace function public.cp_teacher_link(o uuid,u uuid,t uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_lock_org(o);
 if not cp_owner(o) then raise exception 'Owner required';end if;
 if not exists(select 1 from organization_members where organization_id=o and user_id=u and role='teacher') then raise exception 'User must be a teacher member';end if;
 if not exists(select 1 from teachers where organization_id=o and id=t and active) then raise exception 'Invalid teacher in this organization';end if;
 -- Never silently reassign a teacher already linked to different user.
 if exists(select 1 from teacher_user_links where organization_id=o and teacher_id=t and user_id<>u) then raise exception 'Teacher linked to another account; remove that membership first';end if;
 insert into teacher_user_links values(o,t,u) on conflict(organization_id,user_id) do update set teacher_id=excluded.teacher_id;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'teacher_account_linked',jsonb_build_object('user_id',u,'teacher_id',t));
end$$;
create or replace function public.cp_teacher_portal(o uuid,w date) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare t uuid; n text; entries jsonb; leaves jsonb;
begin
 select l.teacher_id,tt.name into t,n from teacher_user_links l join teachers tt on tt.organization_id=l.organization_id and tt.id=l.teacher_id
 join organization_members m on m.organization_id=l.organization_id and m.user_id=l.user_id
 where l.organization_id=o and l.user_id=auth.uid() and m.role='teacher' and tt.active;
 if not found then raise exception 'Your account is not linked to an active teacher';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.entry_id,'title',x.data->'title','start',x.data->'start','end',x.data->'end','status',x.data->'status',
  'branch',x.data->'branch','subject',x.data->'subject','batches',x.data->'batchNames','rooms',x.data->'roomNames',
  'actual',(select sl.status from session_status_logs sl where sl.organization_id=o and sl.entry_id=x.entry_id and sl.teacher_id=t order by sl.created_at desc limit 1)) order by (x.data->>'start')::timestamptz),'[]'::jsonb)
 into entries from published_entry_snapshots x join schedule_versions v on v.id=x.version_id and v.organization_id=o and v.week_start=w and v.state='published'
 where x.organization_id=o and t=any(x.teacher_ids);
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'start',l.starts_at,'end',l.ends_at,'reason',l.reason,'state',l.state) order by l.created_at desc),'[]'::jsonb) into leaves from teacher_leave_requests l where l.organization_id=o and l.teacher_id=t and l.requested_by=auth.uid();
 return jsonb_build_object('teacher',n,'teacherId',t,'weekStart',w,'entries',entries,'leaves',leaves);
end$$;
create or replace function public.cp_request_leave(o uuid,s timestamptz,e timestamptz,reason text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare t uuid; l uuid;
begin
 perform cp_lock_org(o);
 select teacher_id into t from teacher_user_links where organization_id=o and user_id=auth.uid();
 if not found or s>=e or length(reason)>500 or not cp_member(o) then raise exception 'Invalid leave request';end if;
 insert into teacher_leave_requests(organization_id,teacher_id,requested_by,starts_at,ends_at,reason) values(o,t,auth.uid(),s,e,reason) returning id into l;
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 select o,user_id,'leave:'||l::text,'Teacher leave awaiting approval','Review the teacher leave request.' from organization_members where organization_id=o and role in ('owner','academic_manager') on conflict do nothing;
 return l;
end$$;
create or replace function public.cp_decide_leave(o uuid,l uuid,approve boolean) returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare row_l teacher_leave_requests; affected int;
begin
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 select * into row_l from teacher_leave_requests where organization_id=o and id=l for update;
 if not found or row_l.state<>'pending' then raise exception 'Request already resolved';end if;
 update teacher_leave_requests set state=case when approve then 'approved' else 'rejected' end,decided_by=auth.uid(),decided_at=now() where id=l;
 if approve then insert into teacher_availability(organization_id,teacher_id,starts_at,ends_at,state) values(o,row_l.teacher_id,row_l.starts_at,row_l.ends_at,'approved_leave');end if;
 select count(*) into affected from schedule_entries e join schedule_entry_teachers et on et.entry_id=e.id and et.teacher_id=row_l.teacher_id join schedule_versions v on v.id=e.version_id and v.state='published' where e.organization_id=o and e.status<>'cancelled' and tstzrange(e.starts_at,e.ends_at,'[)') && tstzrange(row_l.starts_at,row_l.ends_at,'[)');
 insert into notifications(organization_id,recipient_id,event_key,title,message) values(o,row_l.requested_by,'leave-decision:'||l::text,case when approve then 'Leave approved' else 'Leave rejected' end,'Your academic manager reviewed the leave request.') on conflict do nothing;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'leave_decision',jsonb_build_object('request',l,'approved',approve,'affected_published_sessions',affected));
 return case when approve then affected else 0 end;
end$$;
create or replace function public.cp_confirm_session(o uuid,e uuid,s text,n text default '') returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare t uuid; start_at timestamptz;
begin
 perform cp_lock_org(o);
 select teacher_id into t from teacher_user_links where organization_id=o and user_id=auth.uid();
 if not found or not cp_member(o) then raise exception 'Teacher account required';end if;
 select en.starts_at into start_at from schedule_entries en join schedule_versions v on v.id=en.version_id and v.state='published' join schedule_entry_teachers et on et.entry_id=en.id and et.teacher_id=t where en.organization_id=o and en.id=e and en.status<>'cancelled';
 if not found then raise exception 'Session not assigned in published schedule';end if;
 if s='confirmed_completed' and start_at>now() then raise exception 'Cannot confirm a future class';end if;
 insert into session_status_logs(organization_id,entry_id,teacher_id,actor,status,note) values(o,e,t,auth.uid(),s,n) on conflict(organization_id,entry_id,teacher_id,status,note) do nothing;
end$$;
revoke all on function public.cp_owner(uuid),public.cp_set_member(uuid,uuid,text),public.cp_remove_member(uuid,uuid),public.cp_teacher_link(uuid,uuid,uuid),public.cp_teacher_portal(uuid,date),public.cp_request_leave(uuid,timestamptz,timestamptz,text),public.cp_decide_leave(uuid,uuid,boolean),public.cp_confirm_session(uuid,uuid,text,text) from public;
grant execute on function public.cp_owner(uuid),public.cp_set_member(uuid,uuid,text),public.cp_remove_member(uuid,uuid),public.cp_teacher_link(uuid,uuid,uuid),public.cp_teacher_portal(uuid,date),public.cp_request_leave(uuid,timestamptz,timestamptz,text),public.cp_decide_leave(uuid,uuid,boolean),public.cp_confirm_session(uuid,uuid,text,text) to authenticated;
commit;
