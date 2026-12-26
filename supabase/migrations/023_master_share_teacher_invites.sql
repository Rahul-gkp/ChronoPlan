begin;
-- Organisation-wide sharing is independent of every existing batch and board URL.
-- No rows or links are enabled merely by applying this migration.
create table public.public_master_links(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 token text unique,enabled boolean not null default false,
 updated_at timestamptz not null default now(),
 check((enabled and token is not null and token ~ '^[a-f0-9]{64}$') or (not enabled and token is null))
);
create table public.teacher_join_invites(
 organization_id uuid not null,teacher_id uuid not null,
 code_hash bytea not null unique check(octet_length(code_hash)=32),
 email text not null check(length(email) between 3 and 320 and email=lower(btrim(email))),
 expires_at timestamptz not null,issued_at timestamptz not null default now(),
 primary key(organization_id,teacher_id),
 foreign key(organization_id,teacher_id) references public.teachers(organization_id,id) on delete cascade
);
alter table public.public_master_links enable row level security;
alter table public.teacher_join_invites enable row level security;
revoke all on public.public_master_links,public.teacher_join_invites from public,anon,authenticated;

create function public.cp_set_master_link(o uuid,enabled boolean) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare link text;
begin
 perform public.cp_lock_org(o);
 if not public.cp_manager(o) then raise exception 'Forbidden';end if;
 if enabled is null then raise exception 'Specify whether to enable the master link';end if;
 if enabled then
  select l.token into link from public.public_master_links l where l.organization_id=o and l.enabled;
  if link is null then link:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');end if;
 end if;
 insert into public.public_master_links(organization_id,token,enabled) values(o,link,enabled)
 on conflict(organization_id) do update set token=excluded.token,enabled=excluded.enabled,updated_at=now();
 insert into public.audit_logs(organization_id,actor,action,details)
 values(o,auth.uid(),'public_master_link_changed',jsonb_build_object('enabled',enabled));
 return link;
end$$;

create function public.cp_get_master_link(o uuid) returns text
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not public.cp_manager(o) then raise exception 'Forbidden';end if;
 return (select token from public.public_master_links l where l.organization_id=o and l.enabled);
end$$;

create function public.cp_public_master_schedule(slug text,token text,w date default null) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare o uuid; org_name text; tz text; week_date date; v public.schedule_versions; show_rooms boolean;
begin
 if token is null or token !~ '^[a-f0-9]{64}$' then return null;end if;
 select l.organization_id,org.name,s.timezone into o,org_name,tz
 from public.public_master_links l
 join public.organizations org on org.id=l.organization_id
 join public.organization_settings s on s.organization_id=l.organization_id
 where l.enabled and l.token=cp_public_master_schedule.token and org.slug=cp_public_master_schedule.slug;
 if not found then return null;end if;
 week_date:=coalesce(w,date_trunc('week',now() at time zone tz)::date);
 if extract(isodow from week_date)<>1 then return null;end if;
 select * into v from public.schedule_versions sv where sv.organization_id=o and sv.week_start=week_date and sv.state='published';
 if not found then return null;end if;
 select coalesce((select snap.organization_name from public.published_batch_snapshots snap
  where snap.organization_id=o and snap.version_id=v.id order by snap.batch_id limit 1),org_name) into org_name;
 select coalesce(bool_and(snap.show_rooms),false) into show_rooms
 from public.published_batch_snapshots snap where snap.organization_id=o and snap.version_id=v.id;
 -- Do not return x.data wholesale: whitelist every public field. In particular,
 -- never include membership, teacher contacts, internal notes or actual status.
 return jsonb_build_object('organization',org_name,'timezone',tz,'weekStart',week_date,'version',v.id,'publishedAt',v.published_at,
 'entries',coalesce((select jsonb_agg(jsonb_build_object(
  'id',x.entry_id,'title',x.data->'title','start',x.data->'start','end',x.data->'end',
  'subject',x.data->'subject','teacherNames',coalesce(x.data->'teacherNames','[]'::jsonb),
  'roomNames',case when show_rooms then coalesce(x.data->'roomNames','[]'::jsonb) else '[]'::jsonb end,
  'batchNames',coalesce(x.data->'batchNames','[]'::jsonb),'branch',x.data->'branch',
  'status',x.data->'status','type',x.data->'type'
 ) order by (x.data->>'start')::timestamptz,x.entry_id)
 from public.published_entry_snapshots x
 where x.organization_id=o and x.version_id=v.id and x.student_visible),'[]'::jsonb));
end$$;

-- Owner issues a one-time, 72-hour code, tied to an exact verified email
-- supplied by the owner. The code is never stored in plaintext in this table.
-- No account creation, mail sending, or automatic publication takes place.
create function public.cp_issue_teacher_invite(o uuid,t uuid,email_address text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare code text; expiry timestamptz:=now()+interval '72 hours'; address text:=lower(btrim(email_address));
begin
 perform public.cp_lock_org(o);
 if not public.cp_owner(o) then raise exception 'Owner required';end if;
 if address is null or length(address)>320 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'A valid teacher email is required';end if;
 if not exists(select 1 from public.teachers x where x.organization_id=o and x.id=t and x.active)
 or exists(select 1 from public.teacher_user_links l where l.organization_id=o and l.teacher_id=t) then
  raise exception 'Select an active teacher without an account link';
 end if;
 code:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into public.teacher_join_invites(organization_id,teacher_id,code_hash,email,expires_at)
 values(o,t,sha256(convert_to(code,'UTF8')),address,expiry)
 on conflict(organization_id,teacher_id) do update set code_hash=excluded.code_hash,email=excluded.email,expires_at=excluded.expires_at,issued_at=now();
 insert into public.audit_logs(organization_id,actor,action,details)
 values(o,auth.uid(),'teacher_invite_issued',jsonb_build_object('teacher_id',t));
 return jsonb_build_object('code',code,'expiresAt',expiry);
end$$;
create function public.cp_list_teacher_invites(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not public.cp_owner(o) then raise exception 'Owner required';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('teacherId',i.teacher_id,'email',i.email,'expiresAt',i.expires_at) order by i.expires_at)
 from public.teacher_join_invites i where i.organization_id=o),'[]'::jsonb);
end$$;
create function public.cp_revoke_teacher_invite(o uuid,t uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform public.cp_lock_org(o);
 if not public.cp_owner(o) then raise exception 'Owner required';end if;
 delete from public.teacher_join_invites i where i.organization_id=o and i.teacher_id=t;
 insert into public.audit_logs(organization_id,actor,action,details)
 values(o,auth.uid(),'teacher_invite_revoked',jsonb_build_object('teacher_id',t));
end$$;
create function public.cp_accept_teacher_invite(code text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); digest bytea; orgid uuid; invite public.teacher_join_invites; address text; existing_role text;
begin
 if uid is null or code is null or code !~ '^[a-f0-9]{64}$' then raise exception 'Invalid, expired, or unavailable invitation';end if;
 -- The trusted Auth table, not client-supplied user metadata or email, decides.
 -- JSON extraction keeps isolated migrations compatible with minimal Auth fixtures.
 select lower(btrim(to_jsonb(u)->>'email')) into address from auth.users u
 where u.id=uid and (to_jsonb(u)->>'email_confirmed_at') is not null
 and coalesce(to_jsonb(u)->>'is_anonymous','false')<>'true';
 if address is null then raise exception 'Sign in with the confirmed email invited by your owner';end if;
 digest:=sha256(convert_to(code,'UTF8'));
 select i.organization_id into orgid from public.teacher_join_invites i where i.code_hash=digest;
 if not found then raise exception 'Invalid, expired, or unavailable invitation';end if;
 perform public.cp_lock_org(orgid);
 select * into invite from public.teacher_join_invites i where i.code_hash=digest and i.organization_id=orgid for update;
 if not found or invite.expires_at<=now() or invite.email<>address then raise exception 'Invalid, expired, or unavailable invitation';end if;
 if not exists(select 1 from public.teachers t where t.organization_id=orgid and t.id=invite.teacher_id and t.active)
 or exists(select 1 from public.teacher_user_links l where l.organization_id=orgid and (l.teacher_id=invite.teacher_id or l.user_id=uid)) then
  raise exception 'Invalid, expired, or unavailable invitation';
 end if;
 select m.role into existing_role from public.organization_members m where m.organization_id=orgid and m.user_id=uid;
 if found and existing_role<>'teacher' then raise exception 'An existing role must be reviewed by the owner before linking';end if;
 insert into public.organization_members(organization_id,user_id,role) values(orgid,uid,'teacher') on conflict do nothing;
 insert into public.teacher_user_links(organization_id,teacher_id,user_id) values(orgid,invite.teacher_id,uid);
 delete from public.teacher_join_invites i where i.organization_id=orgid and i.teacher_id=invite.teacher_id;
 insert into public.audit_logs(organization_id,actor,action,details)
 values(orgid,uid,'teacher_invite_accepted',jsonb_build_object('teacher_id',invite.teacher_id));
 return orgid;
end$$;
-- Existing UUID-based linking remains available; make the two writes atomic.
create function public.cp_save_teacher_member(o uuid,u uuid,t uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if t is null then raise exception 'Select a verified teacher';end if;
 perform public.cp_set_member(o,u,'teacher');
 perform public.cp_teacher_link(o,u,t);
 delete from public.teacher_join_invites i where i.organization_id=o and i.teacher_id=t;
end$$;

revoke all on function public.cp_set_master_link(uuid,boolean),public.cp_get_master_link(uuid),public.cp_public_master_schedule(text,text,date),public.cp_issue_teacher_invite(uuid,uuid,text),public.cp_list_teacher_invites(uuid),public.cp_revoke_teacher_invite(uuid,uuid),public.cp_accept_teacher_invite(text),public.cp_save_teacher_member(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.cp_set_master_link(uuid,boolean),public.cp_get_master_link(uuid),public.cp_issue_teacher_invite(uuid,uuid,text),public.cp_list_teacher_invites(uuid),public.cp_revoke_teacher_invite(uuid,uuid),public.cp_accept_teacher_invite(text),public.cp_save_teacher_member(uuid,uuid,uuid) to authenticated;
grant execute on function public.cp_public_master_schedule(text,text,date) to anon,authenticated;
do $$begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'revoke all on public.public_master_links,public.teacher_join_invites from service_role';
  execute 'revoke all on function public.cp_set_master_link(uuid,boolean),public.cp_get_master_link(uuid),public.cp_public_master_schedule(text,text,date),public.cp_issue_teacher_invite(uuid,uuid,text),public.cp_list_teacher_invites(uuid),public.cp_revoke_teacher_invite(uuid,uuid),public.cp_accept_teacher_invite(text),public.cp_save_teacher_member(uuid,uuid,uuid) from service_role';
 end if;
end$$;
commit;
