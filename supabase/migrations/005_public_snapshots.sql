begin;
-- Public views are immutable allowlisted snapshots captured in the
-- publication transaction. Public requests never query live teacher records.
create table public.published_entry_snapshots(
 organization_id uuid not null,version_id uuid not null,entry_id uuid not null,
 teacher_ids uuid[] not null,batch_ids uuid[] not null,student_visible boolean not null,data jsonb not null,
 primary key(organization_id,version_id,entry_id),
 foreign key(organization_id,version_id) references public.schedule_versions(organization_id,id)
);
create table public.published_batch_snapshots(
 organization_id uuid not null,version_id uuid not null,batch_id uuid not null,
 organization_name text not null,batch_name text not null,branch_name text not null,
 show_rooms boolean not null default false,
 primary key(organization_id,version_id,batch_id),
 foreign key(organization_id,version_id) references public.schedule_versions(organization_id,id)
);
create table public.public_schedule_links(
 organization_id uuid not null,batch_id uuid not null,token text unique,enabled boolean not null default false,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(organization_id,batch_id),
 foreign key(organization_id,batch_id) references public.batches(organization_id,id),
 check((enabled and token is not null) or (not enabled and token is null))
);
alter table public.published_entry_snapshots enable row level security;
alter table public.published_batch_snapshots enable row level security;
alter table public.public_schedule_links enable row level security;
revoke all on public.published_entry_snapshots,public.published_batch_snapshots,public.public_schedule_links from public,anon,authenticated;
create index published_entries_teacher_ids_idx on public.published_entry_snapshots using gin(teacher_ids);
create index published_entries_batch_ids_idx on public.published_entry_snapshots using gin(batch_ids);

create or replace function public.cp_capture_publication() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.state<>'published' or old.state='published' then return new;end if;
 insert into published_entry_snapshots(organization_id,version_id,entry_id,teacher_ids,batch_ids,student_visible,data)
 select new.organization_id,new.id,e.id,
  array(select a.teacher_id from schedule_entry_teachers a where a.organization_id=new.organization_id and a.entry_id=e.id order by a.teacher_id),
  array(select a.batch_id from schedule_entry_batches a where a.organization_id=new.organization_id and a.entry_id=e.id order by a.batch_id),
  y.student_visible,
  jsonb_build_object('id',e.id,'title',y.name,'start',e.starts_at,'end',e.ends_at,'subject',s.name,
   'teacherNames',coalesce((select jsonb_agg(t.name order by t.name,t.id) from schedule_entry_teachers a join teachers t on t.id=a.teacher_id and t.organization_id=new.organization_id where a.organization_id=new.organization_id and a.entry_id=e.id),'[]'::jsonb),
   'roomNames',coalesce((select jsonb_agg(r.name order by r.name,r.id) from schedule_entry_rooms a join classrooms r on r.id=a.room_id and r.organization_id=new.organization_id where a.organization_id=new.organization_id and a.entry_id=e.id),'[]'::jsonb),
   'batchNames',coalesce((select jsonb_agg(b.name order by b.name,b.id) from schedule_entry_batches a join batches b on b.id=a.batch_id and b.organization_id=new.organization_id where a.organization_id=new.organization_id and a.entry_id=e.id),'[]'::jsonb),
   'branch',br.name,'status',e.status,'type',y.name)
 from schedule_entries e join session_types y on y.id=e.type_id and y.organization_id=new.organization_id
 join branches br on br.id=e.branch_id and br.organization_id=new.organization_id
 left join subjects s on s.id=e.subject_id and s.organization_id=new.organization_id
 where e.organization_id=new.organization_id and e.version_id=new.id;
 insert into published_batch_snapshots(organization_id,version_id,batch_id,organization_name,batch_name,branch_name,show_rooms)
 select new.organization_id,new.id,b.id,o.name,b.name,br.name,coalesce((settings.branding->'publicShowRooms')='true'::jsonb,false)
 from batches b join branches br on br.id=b.branch_id and br.organization_id=b.organization_id
 join organizations o on o.id=b.organization_id join organization_settings settings on settings.organization_id=b.organization_id
 where b.organization_id=new.organization_id and (b.active or exists(select 1 from published_entry_snapshots x where x.organization_id=new.organization_id and x.version_id=new.id and b.id=any(x.batch_ids)));
 return new;
end$$;
create trigger cp_published_snapshot after update of state on public.schedule_versions
for each row when(new.state='published' and old.state<>'published') execute function public.cp_capture_publication();
create or replace function public.cp_reject_snapshot_mutation() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin raise exception 'Published data snapshot is immutable';end$$;
create trigger cp_batch_snapshot_immutable before update or delete on public.published_batch_snapshots for each row execute function public.cp_reject_snapshot_mutation();
create trigger cp_entry_snapshot_immutable before update or delete on public.published_entry_snapshots for each row execute function public.cp_reject_snapshot_mutation();

create or replace function public.cp_member_role(o uuid) returns text
language sql stable security definer set search_path=public,pg_temp as $$
select role from organization_members where organization_id=o and user_id=auth.uid()
$$;
create or replace function public.cp_set_public_batch(o uuid,b uuid,enabled boolean) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare link text;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 if enabled is null then raise exception 'Specify whether to enable the link';end if;
 if not exists(select 1 from batches where organization_id=o and id=b and (active or not enabled)) then raise exception 'Batch not found or inactive';end if;
 if enabled then
  select token into link from public_schedule_links where organization_id=o and batch_id=b and public_schedule_links.enabled;
  if link is null then link:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');end if;
 end if;
 insert into public_schedule_links(organization_id,batch_id,token,enabled) values(o,b,link,enabled)
 on conflict(organization_id,batch_id) do update set token=excluded.token,enabled=excluded.enabled,updated_at=now();
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'public_link_changed',jsonb_build_object('batch',b,'enabled',enabled));
 return link;
end$$;
create or replace function public.cp_list_public_batches(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('batchId',l.batch_id,'token',l.token,'enabled',l.enabled) order by l.batch_id) from public_schedule_links l where l.organization_id=o),'[]'::jsonb);
end$$;
create or replace function public.cp_public_schedule(slug text,token text,w date default null) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare o uuid;b uuid;tz text;ver schedule_versions;snap published_batch_snapshots;week_date date;
begin
 -- Invalid or disabled links have exactly the same response.
 if token is null or length(token)<>64 then return null;end if;
 select p.organization_id,p.batch_id,s.timezone into o,b,tz from public_schedule_links p
 join organizations org on org.id=p.organization_id join organization_settings s on s.organization_id=org.id
 join batches x on x.id=p.batch_id and x.organization_id=p.organization_id and x.active
 where p.enabled and p.token=cp_public_schedule.token and org.slug=cp_public_schedule.slug;
 if not found then return null;end if;
 week_date:=coalesce(w,date_trunc('week',now() at time zone tz)::date);
 if extract(isodow from week_date)<>1 then return null;end if;
 select * into ver from schedule_versions where organization_id=o and week_start=week_date and state='published';
 if not found then return null;end if;
 select * into snap from published_batch_snapshots where organization_id=o and version_id=ver.id and batch_id=b;
 if not found then return null;end if;
 return jsonb_build_object('version',ver.id,'weekStart',ver.week_start,'publishedAt',ver.published_at,
 'organization',snap.organization_name,'batch',snap.batch_name,'branch',snap.branch_name,
 'entries',coalesce((select jsonb_agg(
  jsonb_set(case when snap.show_rooms then x.data else jsonb_set(x.data,'{roomNames}','[]'::jsonb) end,'{batchNames}',jsonb_build_array(snap.batch_name))
  order by (x.data->>'start')::timestamptz,x.entry_id)
 from published_entry_snapshots x where x.organization_id=o and x.version_id=ver.id and b=any(x.batch_ids) and x.student_visible),'[]'::jsonb));
end$$;
revoke all on function public.cp_capture_publication(),public.cp_reject_snapshot_mutation() from public,anon,authenticated;
revoke all on function public.cp_member_role(uuid),public.cp_set_public_batch(uuid,uuid,bool),public.cp_list_public_batches(uuid) from public,anon;
grant execute on function public.cp_member_role(uuid),public.cp_set_public_batch(uuid,uuid,bool),public.cp_list_public_batches(uuid) to authenticated;
revoke all on function public.cp_public_schedule(text,text,date) from public;
grant execute on function public.cp_public_schedule(text,text,date) to anon,authenticated;
commit;
