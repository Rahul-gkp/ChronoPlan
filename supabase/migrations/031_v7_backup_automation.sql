-- Optional same-project logical academic archive retention. Disabled by
-- default; no cron extension is installed and no jobs are scheduled here.
begin;

create table public.academic_backup_settings(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 enabled boolean not null default false,
 cadence text not null default 'weekly' check(cadence in ('daily','weekly')),
 weekday int not null default 7 check(weekday between 1 and 7),
 hour int not null default 2 check(hour between 0 and 23),
 next_run_at timestamptz,
 last_run_at timestamptz,
 last_status text not null default 'idle' check(last_status in ('idle','saved','error'))
);
create table public.academic_backup_snapshots(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 created_at timestamptz not null default now(),
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 byte_count int not null check(byte_count between 1 and 10000000),
 version_count int not null check(version_count>=0)
);
create index academic_backup_due on public.academic_backup_settings(next_run_at) where enabled;
create index academic_backup_recent on public.academic_backup_snapshots(organization_id,created_at desc,id);
alter table public.academic_backup_settings enable row level security;
alter table public.academic_backup_snapshots enable row level security;
revoke all on public.academic_backup_settings,public.academic_backup_snapshots from public,anon,authenticated;

create or replace function public.cp_v7_backup_next(tz text,cad text,d int,h int,at_time timestamptz) returns timestamptz
language plpgsql stable set search_path=public,pg_temp as $$
declare local_now timestamp:=at_time at time zone tz;candidate timestamp;
begin
 candidate:=date_trunc('day',local_now)+h*interval '1 hour';
 if cad='weekly' then candidate:=candidate+((d-extract(isodow from local_now)::int+7)%7)*interval '1 day';end if;
 if candidate<=local_now then candidate:=candidate+case when cad='weekly' then interval '7 days' else interval '1 day' end;end if;
 return candidate at time zone tz;
end$$;

create or replace function public.cp_v7_backup_configure(o uuid,on_off bool,cad text,d int,h int) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare tz text;
begin
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 if on_off is null or cad is null or cad not in ('daily','weekly') or d is null or d not between 1 and 7 or h is null or h not between 0 and 23 then raise exception 'Invalid backup cadence';end if;
 perform cp_lock_org(o);
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 select timezone into tz from organization_settings where organization_id=o;
 insert into academic_backup_settings(organization_id,enabled,cadence,weekday,hour,next_run_at)
 values(o,on_off,cad,d,h,case when on_off then cp_v7_backup_next(tz,cad,d,h,now()) end)
 on conflict(organization_id) do update set enabled=excluded.enabled,cadence=excluded.cadence,weekday=excluded.weekday,hour=excluded.hour,next_run_at=excluded.next_run_at;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'academic_backup_configured',jsonb_build_object('enabled',on_off,'cadence',cad,'weekday',d,'hour',h));
end$$;

create or replace function public.cp_v7_backup_settings(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare s academic_backup_settings;
begin
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 select * into s from academic_backup_settings where organization_id=o;
 return jsonb_build_object('enabled',coalesce(s.enabled,false),'cadence',coalesce(s.cadence,'weekly'),'weekday',coalesce(s.weekday,7),
  'hour',coalesce(s.hour,2),'nextRunAt',s.next_run_at,'lastRunAt',s.last_run_at,'lastStatus',coalesce(s.last_status,'idle'));
end$$;

create or replace function public.cp_v7_backup_list(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'createdAt',created_at,'byteCount',byte_count,'versionCount',version_count) order by created_at desc,id)
  from academic_backup_snapshots where organization_id=o),'[]');
end$$;

create or replace function public.cp_v7_backup_get(o uuid,sid uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare j jsonb;
begin
 if not cp_owner(o) then raise exception 'Forbidden';end if;
 select payload into j from academic_backup_snapshots where organization_id=o and id=sid;
 if not found then raise exception 'Backup snapshot unavailable';end if;
 return j;
end$$;

-- Invoked by an explicitly configured pg_cron job as trusted database admin,
-- or by service_role. No caller-provided tenant or timestamps; at most three
-- due organisations per tick, three archives per organisation, 10 MB each.
-- Lock the organisation first (same order as normal master/config changes).
-- Failed copies preserve every previous archive and expose a generic status.
create or replace function public.cp_v7_backup_tick() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare oid uuid;fresh uuid;s academic_backup_settings;tz text;j jsonb;bytes int;ok int:=0;failed int:=0;
begin
 for oid in select organization_id from academic_backup_settings where enabled and next_run_at<=now() order by next_run_at,organization_id limit 3 loop
  perform 1 from organizations where id=oid for update skip locked;
  if not found then continue;end if;
  select * into s from academic_backup_settings where organization_id=oid and enabled and next_run_at<=now() for update;
  if not found then continue;end if;
  select timezone into tz from organization_settings where organization_id=oid;
  begin
   j:=cp_v7_backup_payload(oid);
   bytes:=octet_length(j::text);
   if bytes>10000000 then raise exception 'Automatic archive exceeds 10 MB';end if;
   insert into academic_backup_snapshots(organization_id,payload,byte_count,version_count) values(oid,j,bytes,jsonb_array_length(j->'versions')) returning id into fresh;
   delete from academic_backup_snapshots where organization_id=oid and id in
    (select id from academic_backup_snapshots where organization_id=oid and id<>fresh order by created_at desc,id offset 2);
   update academic_backup_settings set next_run_at=cp_v7_backup_next(tz,s.cadence,s.weekday,s.hour,now()),last_run_at=now(),last_status='saved' where organization_id=oid;
   ok:=ok+1;
  exception when others then
   -- Insertion and pruning roll back together if any portion failed.
   update academic_backup_settings set next_run_at=cp_v7_backup_next(tz,s.cadence,s.weekday,s.hour,now()),last_run_at=now(),last_status='error' where organization_id=oid;
   failed:=failed+1;
  end;
 end loop;
 return jsonb_build_object('saved',ok,'failed',failed);
end$$;

revoke all on function public.cp_v7_backup_next(text,text,int,int,timestamptz),public.cp_v7_backup_configure(uuid,bool,text,int,int),public.cp_v7_backup_settings(uuid),
 public.cp_v7_backup_list(uuid),public.cp_v7_backup_get(uuid,uuid),public.cp_v7_backup_tick() from public,anon,authenticated;
grant execute on function public.cp_v7_backup_configure(uuid,bool,text,int,int),public.cp_v7_backup_settings(uuid),public.cp_v7_backup_list(uuid),public.cp_v7_backup_get(uuid,uuid) to authenticated;
do $$begin if exists(select 1 from pg_roles where rolname='service_role') then
 revoke all on public.academic_backup_settings,public.academic_backup_snapshots from service_role;
 revoke all on function public.cp_v7_backup_next(text,text,int,int,timestamptz) from service_role;
 grant execute on function public.cp_v7_backup_tick() to service_role;
end if;end$$;
commit;
