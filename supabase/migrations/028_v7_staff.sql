-- V7 scoped staff workspace; no changes to timetable/publication write permissions.
begin;
create table public.v7_branch_manager_access(
 organization_id uuid not null, user_id uuid not null, branch_id uuid not null,
 assigned_at timestamptz not null default now(),
 primary key(organization_id,user_id,branch_id),
 foreign key(organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade,
 foreign key(organization_id,branch_id) references public.branches(organization_id,id) on delete cascade
);
create table public.v7_staff_requests(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 requested_by uuid not null references auth.users(id), teacher_id uuid, branch_id uuid,
 entry_id uuid, kind text not null check(kind in ('availability','session_change')),
 availability_state text check(availability_state in ('available','preferred','unavailable','reserved')),
 change_type text check(change_type in ('timing','coverage','cancellation','other')),
 starts_at timestamptz, ends_at timestamptz, reason text not null check(length(reason) between 1 and 500),
 state text not null default 'pending' check(state in ('pending','approved','rejected','cancelled')),
 created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid references auth.users(id),
 decision_note text check(length(decision_note)<=500), applied_availability_id uuid,
 foreign key(organization_id,teacher_id) references public.teachers(organization_id,id),
 foreign key(organization_id,branch_id) references public.branches(organization_id,id),
 foreign key(organization_id,entry_id) references public.schedule_entries(organization_id,id),
 check((starts_at is null and ends_at is null) or (starts_at is not null and ends_at is not null and starts_at<ends_at)),
 check((kind='availability' and teacher_id is not null and entry_id is null and availability_state is not null
        and change_type is null and starts_at is not null and ends_at is not null)
    or (kind='session_change' and branch_id is not null and entry_id is not null and availability_state is null
        and change_type is not null and ((change_type='timing' and starts_at is not null and ends_at is not null)
                                       or (change_type<>'timing' and starts_at is null and ends_at is null))))
);
create index v7_staff_requests_inbox_idx on public.v7_staff_requests(organization_id,state,created_at desc);
create index v7_staff_requests_own_idx on public.v7_staff_requests(organization_id,requested_by,created_at desc);
alter table public.v7_branch_manager_access enable row level security;
alter table public.v7_staff_requests enable row level security;
revoke all on public.v7_branch_manager_access,public.v7_staff_requests from public,anon,authenticated;

-- Stale assignments must not be resurrected if an owner later reassigns the role.
create function public.cp_v7_clear_branch_scope() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if old.role='branch_manager' and new.role<>'branch_manager' then
  delete from v7_branch_manager_access where organization_id=old.organization_id and user_id=old.user_id;
 end if;
 return new;
end$$;
create trigger cp_v7_clear_role_scope after update of role on public.organization_members
for each row execute function public.cp_v7_clear_branch_scope();

create function public.cp_v7_branch_allowed(o uuid,b uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from v7_branch_manager_access a
 join organization_members m on m.organization_id=a.organization_id and m.user_id=a.user_id and m.role='branch_manager'
 join branches br on br.organization_id=a.organization_id and br.id=a.branch_id and br.active
 where a.organization_id=o and a.branch_id=b and a.user_id=auth.uid())
$$;
create function public.cp_v7_teacher_for(o uuid) returns uuid
language sql stable security definer set search_path=public,pg_temp as $$
 select l.teacher_id from teacher_user_links l
 join organization_members m on m.organization_id=l.organization_id and m.user_id=l.user_id and m.role='teacher'
 join teachers t on t.organization_id=l.organization_id and t.id=l.teacher_id and t.active
 where l.organization_id=o and l.user_id=auth.uid()
$$;

create function public.cp_v7_assign_branch(o uuid,u uuid,b uuid,enabled boolean) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_owner(o) then raise exception 'Owner required';end if;
 perform cp_lock_org(o);
 if not cp_owner(o) then raise exception 'Owner required';end if;
 if enabled is null or not exists(select 1 from organization_members where organization_id=o and user_id=u and role='branch_manager')
 or not exists(select 1 from branches where organization_id=o and id=b and (active or not enabled)) then
  raise exception 'Select a branch manager and valid branch in this organization';
 end if;
 if enabled then insert into v7_branch_manager_access(organization_id,user_id,branch_id) values(o,u,b) on conflict do nothing;
 else delete from v7_branch_manager_access where organization_id=o and user_id=u and branch_id=b;end if;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v7_branch_access',jsonb_build_object('member',u,'branch',b,'enabled',enabled));
end$$;

-- A request projection never contains another organization's records, contacts,
-- internal schedule notes, or private public-link tokens. Internal helper only.
create function public.cp_v7_request_list(o uuid,scope text) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(row_data order by pending desc,created desc,id),'[]'::jsonb)
 from (select r.id,r.created_at created,(r.state='pending') pending,
 jsonb_build_object('id',r.id,'kind',r.kind,'requesterId',case when scope='manager' then r.requested_by else null end,'teacherId',r.teacher_id,'teacher',t.name,
  'branchId',r.branch_id,'branch',b.name,'entryId',r.entry_id,'session',y.name,'subject',s.name,
  'sessionStart',e.starts_at,'sessionEnd',e.ends_at,'availabilityState',r.availability_state,
  'changeType',r.change_type,'start',r.starts_at,'end',r.ends_at,'reason',r.reason,'state',r.state,
  'createdAt',r.created_at,'decidedAt',r.decided_at,'decisionNote',r.decision_note,
  'availabilityApplied',r.applied_availability_id is not null) row_data
 from v7_staff_requests r
 left join teachers t on t.organization_id=r.organization_id and t.id=r.teacher_id
 left join branches b on b.organization_id=r.organization_id and b.id=r.branch_id
 left join schedule_entries e on e.organization_id=r.organization_id and e.id=r.entry_id
 left join session_types y on y.organization_id=e.organization_id and y.id=e.type_id
 left join subjects s on s.organization_id=e.organization_id and s.id=e.subject_id
 where r.organization_id=o and (
  (scope='manager' and cp_manager(o)) or
  (scope='teacher' and r.requested_by=auth.uid() and r.teacher_id=cp_v7_teacher_for(o)) or
  (scope='branch' and r.requested_by=auth.uid() and r.teacher_id is null and cp_v7_branch_allowed(o,r.branch_id)))
 order by (r.state='pending') desc,r.created_at desc,r.id limit 250) q
$$;
create function public.cp_v7_staff_manager(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_manager(o) then raise exception 'Manager required';end if;
 return jsonb_build_object('requests',cp_v7_request_list(o,'manager'),
 'branchManagers',case when cp_owner(o) then coalesce((select jsonb_agg(jsonb_build_object('userId',m.user_id,
 'branchIds',coalesce((select jsonb_agg(a.branch_id order by a.branch_id) from v7_branch_manager_access a where a.organization_id=o and a.user_id=m.user_id),'[]'::jsonb)) order by m.user_id)
 from organization_members m where m.organization_id=o and m.role='branch_manager'),'[]'::jsonb) else '[]'::jsonb end);
end$$;

create function public.cp_v7_teacher_desk(o uuid,w date) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare t uuid; zone text;
begin
 t:=cp_v7_teacher_for(o);
 if t is null then raise exception 'Linked active teacher required';end if;
 if w is null or extract(isodow from w)<>1 or w<date '2000-01-01' or w>date '2100-01-01' then raise exception 'Select a valid Monday';end if;
 select timezone into zone from organization_settings where organization_id=o;
 return jsonb_build_object('timezone',zone,'teacher',(select name from teachers where organization_id=o and id=t),
  'branches',coalesce((select jsonb_agg(jsonb_build_object('id',br.id,'name',br.name) order by br.name) from teacher_branches a join branches br on br.organization_id=a.organization_id and br.id=a.branch_id and br.active where a.organization_id=o and a.teacher_id=t),'[]'::jsonb),
  'availability',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'branch',br.name,'state',a.state,'start',a.starts_at,'end',a.ends_at) order by a.starts_at,a.id) from teacher_availability a left join branches br on br.organization_id=a.organization_id and br.id=a.branch_id where a.organization_id=o and a.teacher_id=t and a.ends_at>(w::timestamp at time zone zone) and a.starts_at<((w+7)::timestamp at time zone zone)),'[]'::jsonb),
  'sessions',coalesce((select jsonb_agg(x.data||jsonb_build_object('branchId',e.branch_id) order by e.starts_at,e.id)
   from published_entry_snapshots x join schedule_versions v on v.organization_id=x.organization_id and v.id=x.version_id and v.state='published' and v.week_start=w
   join schedule_entries e on e.organization_id=x.organization_id and e.id=x.entry_id and e.version_id=v.id
   where x.organization_id=o and t=any(x.teacher_ids)),'[]'::jsonb),
  'requests',cp_v7_request_list(o,'teacher'));
end$$;

create function public.cp_v7_branch_desk(o uuid,w date) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare zone text; allowed uuid[];
begin
 if cp_member_role(o) is distinct from 'branch_manager' then raise exception 'Branch manager required';end if;
 if w is null or extract(isodow from w)<>1 or w<date '2000-01-01' or w>date '2100-01-01' then raise exception 'Select a valid Monday';end if;
 select timezone into zone from organization_settings where organization_id=o;
 select coalesce(array_agg(a.branch_id),'{}'::uuid[]) into allowed from v7_branch_manager_access a
 join branches b on b.organization_id=a.organization_id and b.id=a.branch_id and b.active
 where a.organization_id=o and a.user_id=auth.uid();
 return jsonb_build_object('timezone',zone,
 'branches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code) order by b.name) from branches b where b.organization_id=o and b.id=any(allowed)),'[]'::jsonb),
 'teachers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'branchId',a.branch_id) order by t.name,a.branch_id) from teacher_branches a join teachers t on t.organization_id=a.organization_id and t.id=a.teacher_id and t.active where a.organization_id=o and a.branch_id=any(allowed)),'[]'::jsonb),
 'batches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'branchId',b.branch_id,'strength',b.strength) order by b.name) from batches b where b.organization_id=o and b.branch_id=any(allowed) and b.active),'[]'::jsonb),
 'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'code',r.code,'branchId',r.branch_id,'capacity',r.capacity,'active',r.active) order by r.name) from classrooms r where r.organization_id=o and r.branch_id=any(allowed)),'[]'::jsonb),
 'sessions',coalesce((select jsonb_agg(x.data||jsonb_build_object('branchId',e.branch_id) order by e.starts_at,e.id)
 from published_entry_snapshots x join schedule_versions v on v.organization_id=x.organization_id and v.id=x.version_id and v.state='published' and v.week_start=w
 join schedule_entries e on e.organization_id=x.organization_id and e.id=x.entry_id and e.version_id=v.id
 where x.organization_id=o and e.branch_id=any(allowed)),'[]'::jsonb),
 'requests',cp_v7_request_list(o,'branch'));
end$$;

create function public.cp_v7_request_availability(o uuid,b uuid,s timestamptz,e timestamptz,a text,n text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare t uuid; k uuid;
begin
 if cp_v7_teacher_for(o) is null then raise exception 'Linked active teacher required';end if;
 perform cp_lock_org(o);
 t:=cp_v7_teacher_for(o);
 if t is null then raise exception 'Linked active teacher required';end if;
 if s is null or e is null or not isfinite(s) or not isfinite(e) or s<now() or s>=e or e-s>interval '31 days' or e>now()+interval '365 days'
 or a is null or a not in ('available','preferred','unavailable','reserved') or n is null or length(btrim(n)) not between 1 and 500
 or (b is not null and not exists(select 1 from teacher_branches ab join branches br on br.organization_id=ab.organization_id and br.id=ab.branch_id and br.active where ab.organization_id=o and ab.teacher_id=t and ab.branch_id=b))
 then raise exception 'Invalid availability interval, branch, or reason';end if;
 if (select count(*) from v7_staff_requests where organization_id=o and requested_by=auth.uid() and state='pending')>=30 then raise exception 'Too many pending requests; cancel or resolve a request first';end if;
 if exists(select 1 from v7_staff_requests where organization_id=o and teacher_id=t and kind='availability' and state='pending' and starts_at=s and ends_at=e and branch_id is not distinct from b and availability_state=a) then raise exception 'This availability request is already pending';end if;
 insert into v7_staff_requests(organization_id,requested_by,teacher_id,branch_id,kind,availability_state,starts_at,ends_at,reason)
 values(o,auth.uid(),t,b,'availability',a,s,e,btrim(n)) returning id into k;
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 select o,user_id,'v7-request:'||k,'Teacher availability request','Review the new availability request in Staff requests.' from organization_members where organization_id=o and role in ('owner','academic_manager') on conflict do nothing;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v7_staff_request_created',jsonb_build_object('request',k,'kind','availability'));
 return k;
end$$;

create function public.cp_v7_request_change(o uuid,x uuid,c text,s timestamptz,e timestamptz,n text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare t uuid; b uuid; k uuid; r text;
begin
 r:=cp_member_role(o);
 if r is null or r not in ('teacher','branch_manager') then raise exception 'Teacher or assigned branch manager required';end if;
 perform cp_lock_org(o);
 r:=cp_member_role(o);t:=cp_v7_teacher_for(o);
 select en.branch_id into b from schedule_entries en
 join schedule_versions v on v.organization_id=en.organization_id and v.id=en.version_id and v.state='published'
 where en.organization_id=o and en.id=x and en.status='scheduled' and en.ends_at>now()
 and ((r='teacher' and t is not null and exists(select 1 from schedule_entry_teachers et where et.organization_id=o and et.entry_id=x and et.teacher_id=t))
 or (r='branch_manager' and cp_v7_branch_allowed(o,en.branch_id)));
 if not found then raise exception 'Session not available in your assigned published timetable';end if;
 if c is null or c not in ('timing','coverage','cancellation','other') or n is null or length(btrim(n)) not between 1 and 500
 or (c='timing' and (s is null or e is null or not isfinite(s) or not isfinite(e) or s<now() or s>=e or e-s>interval '24 hours' or e>now()+interval '365 days'))
 or (c<>'timing' and (s is not null or e is not null)) then raise exception 'Invalid change request';end if;
 if (select count(*) from v7_staff_requests where organization_id=o and requested_by=auth.uid() and state='pending')>=30 then raise exception 'Too many pending requests; cancel or resolve a request first';end if;
 if exists(select 1 from v7_staff_requests where organization_id=o and requested_by=auth.uid() and entry_id=x and kind='session_change' and state='pending') then raise exception 'A change request for this session is already pending';end if;
 insert into v7_staff_requests(organization_id,requested_by,teacher_id,branch_id,entry_id,kind,change_type,starts_at,ends_at,reason)
 values(o,auth.uid(),t,b,x,'session_change',c,s,e,btrim(n)) returning id into k;
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 select o,user_id,'v7-request:'||k,'Timetable change request','Review the new request in Staff requests.' from organization_members where organization_id=o and role in ('owner','academic_manager') on conflict do nothing;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v7_staff_request_created',jsonb_build_object('request',k,'kind','session_change'));
 return k;
end$$;

create function public.cp_v7_cancel_request(o uuid,k uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_member(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 update v7_staff_requests r set state='cancelled',decided_at=now(),decided_by=auth.uid()
 where r.organization_id=o and r.id=k and r.requested_by=auth.uid() and r.state='pending'
 and ((r.teacher_id is not null and r.teacher_id=cp_v7_teacher_for(o)) or (r.teacher_id is null and cp_v7_branch_allowed(o,r.branch_id)));
 if not found then raise exception 'Pending request not available';end if;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v7_staff_request_cancelled',jsonb_build_object('request',k));
end$$;

create function public.cp_v7_decide_request(o uuid,k uuid,approve boolean,n text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r v7_staff_requests; a uuid; affected int:=0;
begin
 if not cp_manager(o) then raise exception 'Manager required';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 if approve is null or n is null or length(btrim(n)) not between 1 and 500 then raise exception 'A review note is required';end if;
 select * into r from v7_staff_requests where organization_id=o and id=k for update;
 if not found or r.state<>'pending' then raise exception 'Request already resolved or unavailable';end if;
 if approve then
  -- Validate the requester still has the exact role/link/scope. Rejected stale
  -- requests can still be closed by a manager for audit.
  if r.teacher_id is not null then
   if not exists(select 1 from teacher_user_links l join organization_members m on m.organization_id=l.organization_id and m.user_id=l.user_id and m.role='teacher'
       join teachers t on t.organization_id=l.organization_id and t.id=l.teacher_id and t.active
       where l.organization_id=o and l.user_id=r.requested_by and l.teacher_id=r.teacher_id) then raise exception 'Teacher link no longer active';end if;
  elsif not exists(select 1 from v7_branch_manager_access b join organization_members m on m.organization_id=b.organization_id and m.user_id=b.user_id and m.role='branch_manager'
        join branches br on br.organization_id=b.organization_id and br.id=b.branch_id and br.active
        where b.organization_id=o and b.user_id=r.requested_by and b.branch_id=r.branch_id) then raise exception 'Branch access no longer active';end if;
  if r.kind='availability' then
   if r.ends_at<=now() then raise exception 'Availability interval has already ended';end if;
   if r.branch_id is not null and not exists(select 1 from teacher_branches b join branches br on br.organization_id=b.organization_id and br.id=b.branch_id and br.active where b.organization_id=o and b.teacher_id=r.teacher_id and b.branch_id=r.branch_id) then raise exception 'Teacher branch no longer active';end if;
   select id into a from teacher_availability where organization_id=o and teacher_id=r.teacher_id and branch_id is not distinct from r.branch_id and starts_at=r.starts_at and ends_at=r.ends_at and state=r.availability_state limit 1;
   if a is null then
    insert into teacher_availability(organization_id,teacher_id,branch_id,starts_at,ends_at,state)
    values(o,r.teacher_id,r.branch_id,r.starts_at,r.ends_at,r.availability_state) returning id into a;
   end if;
   select count(*) into affected from schedule_entries e join schedule_versions v on v.organization_id=e.organization_id and v.id=e.version_id and v.state='published'
   join schedule_entry_teachers t on t.organization_id=e.organization_id and t.entry_id=e.id and t.teacher_id=r.teacher_id
   where e.organization_id=o and e.status<>'cancelled' and (r.branch_id is null or e.branch_id=r.branch_id)
   and e.starts_at<r.ends_at and e.ends_at>r.starts_at;
  else
   if not exists(select 1 from schedule_entries e join schedule_versions v on v.organization_id=e.organization_id and v.id=e.version_id and v.state='published'
    where e.organization_id=o and e.id=r.entry_id and e.branch_id=r.branch_id and e.status='scheduled' and e.ends_at>now()
    and (r.teacher_id is null or exists(select 1 from schedule_entry_teachers t where t.organization_id=o and t.entry_id=e.id and t.teacher_id=r.teacher_id)))
   then raise exception 'Published session changed or ended; reject this request and request a new one';end if;
  end if;
 end if;
 update v7_staff_requests set state=case when approve then 'approved' else 'rejected' end,decided_at=now(),decided_by=auth.uid(),decision_note=btrim(n),applied_availability_id=a
 where organization_id=o and id=k;
 insert into notifications(organization_id,recipient_id,event_key,title,message)
 values(o,r.requested_by,'v7-decision:'||k,case when approve then 'Staff request approved' else 'Staff request rejected' end,
 case when approve and r.kind='availability' then 'Availability saved; published sessions are not automatically changed.'
      when approve then 'Change request accepted for follow-up. Published timetable remains unchanged until a manager publishes a new revision.'
      else 'Your request was reviewed. Open your workspace to see the decision note.' end) on conflict do nothing;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v7_staff_request_decided',jsonb_build_object('request',k,'approved',approve,'availabilityId',a,'overlappingPublishedSessions',affected));
 return jsonb_build_object('availabilityApplied',a is not null,'overlappingPublishedSessions',affected);
end$$;

revoke all on function public.cp_v7_clear_branch_scope(),public.cp_v7_branch_allowed(uuid,uuid),public.cp_v7_teacher_for(uuid),public.cp_v7_request_list(uuid,text),public.cp_v7_assign_branch(uuid,uuid,uuid,boolean),public.cp_v7_staff_manager(uuid),public.cp_v7_teacher_desk(uuid,date),public.cp_v7_branch_desk(uuid,date),public.cp_v7_request_availability(uuid,uuid,timestamptz,timestamptz,text,text),public.cp_v7_request_change(uuid,uuid,text,timestamptz,timestamptz,text),public.cp_v7_cancel_request(uuid,uuid),public.cp_v7_decide_request(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.cp_v7_assign_branch(uuid,uuid,uuid,boolean),public.cp_v7_staff_manager(uuid),public.cp_v7_teacher_desk(uuid,date),public.cp_v7_branch_desk(uuid,date),public.cp_v7_request_availability(uuid,uuid,timestamptz,timestamptz,text,text),public.cp_v7_request_change(uuid,uuid,text,timestamptz,timestamptz,text),public.cp_v7_cancel_request(uuid,uuid),public.cp_v7_decide_request(uuid,uuid,boolean,text) to authenticated;
do $$begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on public.v7_branch_manager_access,public.v7_staff_requests from service_role;
  revoke all on function public.cp_v7_clear_branch_scope(),public.cp_v7_branch_allowed(uuid,uuid),public.cp_v7_teacher_for(uuid),public.cp_v7_request_list(uuid,text),public.cp_v7_assign_branch(uuid,uuid,uuid,boolean),public.cp_v7_staff_manager(uuid),public.cp_v7_teacher_desk(uuid,date),public.cp_v7_branch_desk(uuid,date),public.cp_v7_request_availability(uuid,uuid,timestamptz,timestamptz,text,text),public.cp_v7_request_change(uuid,uuid,text,timestamptz,timestamptz,text),public.cp_v7_cancel_request(uuid,uuid),public.cp_v7_decide_request(uuid,uuid,boolean,text) from service_role;
 end if;
end$$;
commit;
