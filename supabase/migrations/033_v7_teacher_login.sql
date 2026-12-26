begin;
-- Synthetic Auth identities are provisioned only by the owner-mediated Edge function.
-- No passwords are stored here. Historical revoked identities stay bound and cannot be reused.
create table public.managed_teacher_logins(
 user_id uuid primary key references auth.users(id) on delete cascade,
 organization_id uuid not null references public.organizations(id) on delete cascade,
 teacher_id uuid not null,
 login_id text unique not null check(login_id~'^cp-[a-f0-9]{20}$'),
 created_at timestamptz not null default now(), revoked_at timestamptz
);
create unique index managed_teacher_login_active on public.managed_teacher_logins(organization_id,teacher_id) where revoked_at is null;
alter table public.managed_teacher_logins enable row level security;
revoke all on public.managed_teacher_logins from public,anon,authenticated,service_role;

-- Defense in depth: even the ordinary member/invitation APIs cannot elevate or
-- re-link a managed identity. App metadata is administrator-set, not user metadata.
create function public.cp_managed_login_membership_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if exists(select 1 from auth.users where id=new.user_id and raw_app_meta_data->>'chronoplan_managed'='true')
 and not exists(select 1 from managed_teacher_logins l where l.user_id=new.user_id and l.organization_id=new.organization_id and l.revoked_at is null and new.role='teacher')
 then raise exception 'Managed teacher login cannot be reassigned';end if;
 return new;
end$$;
create trigger cp_managed_login_membership_guard before insert or update on public.organization_members for each row execute function public.cp_managed_login_membership_guard();

create function public.cp_managed_login_link_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if exists(select 1 from auth.users where id=new.user_id and raw_app_meta_data->>'chronoplan_managed'='true')
 and not exists(select 1 from managed_teacher_logins l where l.user_id=new.user_id and l.organization_id=new.organization_id and l.teacher_id=new.teacher_id and l.revoked_at is null)
 then raise exception 'Managed teacher login cannot be reassigned';end if;
 return new;
end$$;
create trigger cp_managed_login_link_guard before insert or update on public.teacher_user_links for each row execute function public.cp_managed_login_link_guard();
create function public.cp_managed_login_revoked() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update managed_teacher_logins set revoked_at=now() where organization_id=old.organization_id and user_id=old.user_id and revoked_at is null;
 return old;
end$$;
create trigger cp_managed_login_member_revoked after delete on public.organization_members for each row execute function public.cp_managed_login_revoked();
-- Removing the teacher record or its link revokes the managed account's membership.
create function public.cp_managed_login_link_removed() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update managed_teacher_logins set revoked_at=now() where organization_id=old.organization_id and user_id=old.user_id and revoked_at is null;
 if found then delete from organization_members where organization_id=old.organization_id and user_id=old.user_id and role='teacher';end if;
 return old;
end$$;
create trigger cp_managed_login_link_removed after delete on public.teacher_user_links for each row execute function public.cp_managed_login_link_removed();

create function public.cp_managed_teacher_logins(o uuid) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_owner(o) then raise exception 'Owner required';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('teacherId',l.teacher_id,'userId',l.user_id,'loginId',l.login_id,'createdAt',l.created_at) order by l.created_at desc)
 from managed_teacher_logins l join teacher_user_links x on x.organization_id=l.organization_id and x.user_id=l.user_id and x.teacher_id=l.teacher_id
 where l.organization_id=o and l.revoked_at is null),'[]'::jsonb);
end$$;

-- Edge invokes this before creating a new Auth identity, and commit rechecks under tenant lock.
create function public.cp_managed_teacher_check(o uuid,t uuid,actor_id uuid,expected_user uuid) returns void
 language plpgsql security definer set search_path=public,pg_temp as $$
declare linked uuid;
begin
 perform cp_lock_org(o);
 if not exists(select 1 from organization_members where organization_id=o and user_id=actor_id and role='owner') then raise exception 'Owner required';end if;
 if not exists(select 1 from teachers where organization_id=o and id=t and active) then raise exception 'Active teacher required';end if;
 select user_id into linked from teacher_user_links where organization_id=o and teacher_id=t;
 if linked is distinct from expected_user then raise exception 'Teacher link changed; refresh first';end if;
 if expected_user is not null and (
  not exists(select 1 from managed_teacher_logins where organization_id=o and teacher_id=t and user_id=expected_user and revoked_at is null)
  or not exists(select 1 from organization_members where organization_id=o and user_id=expected_user and role='teacher')
  or exists(select 1 from organization_members where user_id=expected_user and organization_id<>o)
 ) then raise exception 'Existing account is not managed here';end if;
end$$;

create function public.cp_managed_teacher_commit(o uuid,t uuid,actor_id uuid,new_user uuid,login text,expected_user uuid) returns void
 language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform cp_managed_teacher_check(o,t,actor_id,expected_user);
 if login !~ '^cp-[a-f0-9]{20}$' or not exists(select 1 from auth.users where id=new_user
   and email=login||'@teachers.chronoplan.invalid' and email_confirmed_at is not null
   and raw_app_meta_data->>'chronoplan_managed'='true'
   and raw_app_meta_data->>'chronoplan_organization'=o::text and raw_app_meta_data->>'chronoplan_teacher'=t::text)
 or exists(select 1 from organization_members where user_id=new_user)
 or exists(select 1 from managed_teacher_logins where user_id=new_user)
 then raise exception 'Fresh managed account required';end if;
 if expected_user is not null then
  update managed_teacher_logins set revoked_at=now() where user_id=expected_user;
  delete from organization_members where organization_id=o and user_id=expected_user and role='teacher';
 end if;
 insert into managed_teacher_logins(user_id,organization_id,teacher_id,login_id) values(new_user,o,t,login);
 insert into organization_members(organization_id,user_id,role) values(o,new_user,'teacher');
 insert into teacher_user_links(organization_id,teacher_id,user_id) values(o,t,new_user);
 delete from teacher_join_invites where organization_id=o and teacher_id=t;
 insert into audit_logs(organization_id,actor,action,details) values(o,actor_id,
 case when expected_user is null then 'managed_teacher_created' else 'managed_teacher_replaced' end,
 jsonb_build_object('teacher_id',t,'user_id',new_user,'previous_user_id',expected_user));
end$$;

-- Exposed read RPC is owner-only. Mutation RPCs are service-only and still
-- revalidate the verified actor ID supplied by the Edge function.
revoke all on function public.cp_managed_login_membership_guard(),public.cp_managed_login_link_guard(),public.cp_managed_login_revoked(),public.cp_managed_login_link_removed(),public.cp_managed_teacher_logins(uuid),public.cp_managed_teacher_check(uuid,uuid,uuid,uuid),public.cp_managed_teacher_commit(uuid,uuid,uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cp_managed_teacher_logins(uuid) to authenticated;
grant execute on function public.cp_managed_teacher_check(uuid,uuid,uuid,uuid),public.cp_managed_teacher_commit(uuid,uuid,uuid,uuid,text,uuid) to service_role;
commit;
