-- Explicit public branch boards, teacher-accessible public batch links, and
-- private per-device published-schedule reminder consent and delivery queue.
-- SQL never sends notifications. Delivery requires a separately gated worker.
begin;

create table public.public_board_links(
 organization_id uuid not null, branch_id uuid not null, token text unique,
 enabled boolean not null default false,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(organization_id,branch_id),
 foreign key(organization_id,branch_id) references public.branches(organization_id,id) on delete cascade,
 check((enabled and token is not null and token ~ '^[a-f0-9]{64}$') or (not enabled and token is null))
);
alter table public.public_board_links enable row level security;
revoke all on public.public_board_links from public,anon,authenticated;

create or replace function public.cp_set_board_link(o uuid,b uuid,enabled boolean) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare link text;
begin
 perform public.cp_lock_org(o);
 if not public.cp_manager(o) then raise exception 'Forbidden';end if;
 if enabled is null then raise exception 'Specify whether to enable the board';end if;
 if not exists(select 1 from public.branches br where br.organization_id=o and br.id=b and (br.active or not enabled)) then
  raise exception 'Branch not found or inactive';
 end if;
 if enabled then
  select l.token into link from public.public_board_links l where l.organization_id=o and l.branch_id=b and l.enabled;
  if link is null then link:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');end if;
 end if;
 insert into public.public_board_links(organization_id,branch_id,token,enabled)
 values(o,b,link,enabled) on conflict(organization_id,branch_id) do update
 set token=excluded.token,enabled=excluded.enabled,updated_at=now();
 insert into public.audit_logs(organization_id,actor,action,details)
 values(o,auth.uid(),'public_board_link_changed',jsonb_build_object('branch',b,'enabled',enabled));
 return link;
end$$;

create or replace function public.cp_list_board_links(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not public.cp_manager(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('branchId',l.branch_id,'token',l.token,'enabled',l.enabled) order by l.branch_id)
 from public.public_board_links l where l.organization_id=o),'[]'::jsonb);
end$$;

create or replace function public.cp_public_board(slug text,token text) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare org_id uuid; branch_id_value uuid; org_name text; branch_name text; tz text;
 now_at timestamptz:=now(); current_week date; day_end timestamptz; v public.schedule_versions; show_rooms boolean:=false; entries jsonb;
begin
 -- Invalid, inactive and revoked bearer links have the same response.
 if token is null or token !~ '^[a-f0-9]{64}$' then return null;end if;
 select l.organization_id,l.branch_id,org.name,br.name,s.timezone into org_id,branch_id_value,org_name,branch_name,tz
 from public.public_board_links l
 join public.organizations org on org.id=l.organization_id
 join public.organization_settings s on s.organization_id=l.organization_id
 join public.branches br on br.organization_id=l.organization_id and br.id=l.branch_id and br.active
 where l.enabled and l.token=cp_public_board.token and org.slug=cp_public_board.slug;
 if not found then return null;end if;
 current_week:=date_trunc('week',now_at at time zone tz)::date;
 day_end:=(date_trunc('day',now_at at time zone tz)+interval '1 day') at time zone tz;
 select * into v from public.schedule_versions sv where sv.organization_id=org_id and sv.week_start=current_week and sv.state='published';
 if not found then
  return jsonb_build_object('organization',org_name,'branch',branch_name,'timezone',tz,'weekStart',current_week,'publishedAt',null,'now',now_at,'entries','[]'::jsonb);
 end if;
 -- Published entries and snapshots are immutable. Use the entry's stable
 -- branch ID to scope rows (never compare possibly duplicate branch names).
 select coalesce((select snap.organization_name from public.published_batch_snapshots snap
  where snap.organization_id=org_id and snap.version_id=v.id order by snap.batch_id limit 1),org_name) into org_name;
 select coalesce(bool_and(snap.show_rooms),false) into show_rooms
 from public.published_batch_snapshots snap where snap.organization_id=org_id and snap.version_id=v.id;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',x.entry_id,'title',x.data->'title','start',x.data->'start','end',x.data->'end',
  'subject',x.data->'subject','teacherNames',coalesce(x.data->'teacherNames','[]'::jsonb),
  'roomNames',case when show_rooms then coalesce(x.data->'roomNames','[]'::jsonb) else '[]'::jsonb end,
  'batchNames',coalesce(x.data->'batchNames','[]'::jsonb),'branch',x.data->'branch',
  'status',x.data->'status','type',x.data->'type'
 ) order by e.starts_at,x.entry_id),'[]'::jsonb) into entries
 from public.published_entry_snapshots x
 join public.schedule_entries e on e.organization_id=x.organization_id and e.version_id=x.version_id and e.id=x.entry_id
 where x.organization_id=org_id and x.version_id=v.id and e.branch_id=branch_id_value
   and x.student_visible and e.ends_at>now_at and e.starts_at<day_end;
 select coalesce((select x.data->>'branch' from public.published_entry_snapshots x
  join public.schedule_entries e on e.organization_id=x.organization_id and e.version_id=x.version_id and e.id=x.entry_id
  where x.organization_id=org_id and x.version_id=v.id and e.branch_id=branch_id_value and x.student_visible
  order by e.starts_at,x.entry_id limit 1),branch_name) into branch_name;
 return jsonb_build_object('organization',org_name,'branch',branch_name,'timezone',tz,'weekStart',current_week,'publishedAt',v.published_at,'now',now_at,'entries',entries);
end$$;

create or replace function public.cp_teacher_public_links(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare tz text; current_week date;
begin
 if not exists(select 1 from public.teacher_user_links l
  join public.organization_members m on m.organization_id=l.organization_id and m.user_id=l.user_id and m.role='teacher'
  join public.teachers t on t.organization_id=l.organization_id and t.id=l.teacher_id and t.active
  where l.organization_id=o and l.user_id=auth.uid()) then raise exception 'Your account is not linked to an active teacher';end if;
 select s.timezone into tz from public.organization_settings s where s.organization_id=o;
 current_week:=date_trunc('week',now() at time zone tz)::date;
 -- Enabled and active links with a published snapshot only. Prefer current
 -- and upcoming weeks, otherwise latest past published week. No drafts.
 return coalesce((select jsonb_agg(jsonb_build_object(
  'batchId',p.batch_id,'batchName',snap.batch_name,'branchName',snap.branch_name,
  'slug',org.slug,'token',p.token,'weekStart',snap.week_start,'publishedAt',snap.published_at
 ) order by snap.batch_name,snap.branch_name,p.batch_id)
 from public.public_schedule_links p
 join public.organizations org on org.id=p.organization_id
 join public.batches b on b.organization_id=p.organization_id and b.id=p.batch_id and b.active
 join public.branches br on br.organization_id=b.organization_id and br.id=b.branch_id and br.active
 join lateral (
  select bs.batch_name,bs.branch_name,v.week_start,v.published_at
  from public.published_batch_snapshots bs
  join public.schedule_versions v on v.organization_id=bs.organization_id and v.id=bs.version_id and v.state='published'
  where bs.organization_id=p.organization_id and bs.batch_id=p.batch_id
  order by case when v.week_start>=current_week then 0 else 1 end,
   abs(v.week_start-current_week),v.week_start desc limit 1
 ) snap on true
 where p.organization_id=o and p.enabled and p.token is not null),'[]'::jsonb);
end$$;
revoke all on function public.cp_set_board_link(uuid,uuid,boolean),public.cp_list_board_links(uuid),public.cp_teacher_public_links(uuid),public.cp_public_board(text,text) from public,anon,authenticated;
grant execute on function public.cp_set_board_link(uuid,uuid,boolean),public.cp_list_board_links(uuid),public.cp_teacher_public_links(uuid) to authenticated;
grant execute on function public.cp_public_board(text,text) to anon,authenticated;

-- Private browser credentials. HTTPS browser provider allowlist, no userinfo,
-- nondefault ports, textual IPs, arbitrary hosts, fragments or backslashes.
create or replace function public.cp_push_endpoint_allowed(p_endpoint text) returns boolean
language sql immutable set search_path=public,pg_temp as $$
 select coalesce(octet_length(p_endpoint) between 1 and 2048 and
 p_endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^#[:space:][:cntrl:]]+$'
 and position(chr(92) in p_endpoint)=0,false)
$$;
create or replace function public.cp_push_keys_valid(p_dh text,p_auth text) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
begin
 if p_dh is null or p_auth is null or p_dh !~ '^[A-Za-z0-9_-]{87}=?$' or p_auth !~ '^[A-Za-z0-9_-]{22}={0,2}$' then return false;end if;
 return get_byte(decode(translate(rtrim(p_dh,'='),'-_','+/')||'=','base64'),0)=4
 and octet_length(decode(translate(rtrim(p_dh,'='),'-_','+/')||'=','base64'))=65
 and octet_length(decode(translate(rtrim(p_auth,'='),'-_','+/')||'==','base64'))=16;
exception when others then return false;
end$$;

create table public.push_devices(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique check(public.cp_push_endpoint_allowed(endpoint)),
 p256dh text not null,auth_key text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(id,user_id),check(public.cp_push_keys_valid(p256dh,auth_key))
);
create table public.push_consents(
 organization_id uuid not null,user_id uuid not null,device_id uuid not null,
 lead_minutes int not null default 15 check(lead_minutes between 5 and 60),
 consented_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(organization_id,user_id,device_id),
 foreign key(organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade,
 foreign key(device_id,user_id) references public.push_devices(id,user_id) on delete cascade
);
create table public.push_reminder_jobs(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,user_id uuid not null,device_id uuid not null,
 teacher_id uuid not null,version_id uuid not null,entry_id uuid not null,
 starts_at timestamptz not null,reminder_minute timestamptz generated always as (date_trunc('minute',starts_at at time zone 'UTC') at time zone 'UTC') stored,
 due_at timestamptz not null,next_attempt_at timestamptz not null,
 state text not null default 'pending' check(state in ('pending','claimed','sent','failed','discarded')),
 attempts int not null default 0 check(attempts between 0 and 3),
 claim_token uuid,lease_until timestamptz,created_at timestamptz not null default now(),finished_at timestamptz,
 unique(organization_id,user_id,device_id,reminder_minute),
 foreign key(organization_id,user_id,device_id) references public.push_consents(organization_id,user_id,device_id) on delete cascade,
 foreign key(organization_id,teacher_id) references public.teachers(organization_id,id) on delete cascade,
 foreign key(organization_id,version_id) references public.schedule_versions(organization_id,id) on delete cascade,
 foreign key(organization_id,entry_id) references public.schedule_entries(organization_id,id) on delete cascade,
 check(due_at<starts_at),
 check((state='claimed' and claim_token is not null and lease_until is not null) or (state<>'claimed' and claim_token is null and lease_until is null))
);
create index push_reminder_due_idx on public.push_reminder_jobs(state,next_attempt_at,starts_at);
create index push_consent_device_idx on public.push_consents(device_id);
alter table public.push_devices enable row level security;
alter table public.push_consents enable row level security;
alter table public.push_reminder_jobs enable row level security;
revoke all on public.push_devices,public.push_consents,public.push_reminder_jobs from public,anon,authenticated;

create or replace function public.cp_push_status(o uuid,endpoint text default null) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare u uuid:=auth.uid(); own_device uuid; lead int; count_devices int; is_eligible boolean; linked boolean:=false;
begin
 if u is null or not public.cp_member(o) then raise exception 'Forbidden';end if;
 select d.id into own_device from public.push_devices d where d.user_id=u and d.endpoint=cp_push_status.endpoint;
 if own_device is not null then
  select c.lead_minutes into lead from public.push_consents c where c.organization_id=o and c.user_id=u and c.device_id=own_device;
  select exists(select 1 from public.push_consents c where c.device_id=own_device and c.user_id=u) into linked;
 end if;
 select count(*)::int into count_devices from public.push_consents c where c.organization_id=o and c.user_id=u;
 select exists(select 1 from public.teacher_user_links l join public.teachers t on t.organization_id=l.organization_id and t.id=l.teacher_id and t.active
 join public.organization_members m on m.organization_id=l.organization_id and m.user_id=l.user_id and m.role='teacher'
 where l.organization_id=o and l.user_id=u) into is_eligible;
 return jsonb_build_object('enabled',lead is not null,'deviceCount',count_devices,'deviceLinked',linked,'leadMinutes',coalesce(lead,15),'eligible',is_eligible);
end$$;

create or replace function public.cp_push_subscribe(o uuid,endpoint text,p256dh text,auth_key text,minutes int default 15) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid:=auth.uid(); d public.push_devices;
begin
 if u is null or not public.cp_member(o) then raise exception 'Forbidden';end if;
 if minutes is null or minutes<5 or minutes>60 then raise exception 'Reminder lead must be 5–60 minutes';end if;
 if not public.cp_push_endpoint_allowed(endpoint) or not public.cp_push_keys_valid(p256dh,auth_key) then raise exception 'Invalid or unsupported browser push subscription';end if;
 perform public.cp_lock_org(o);
 if not public.cp_member(o) then raise exception 'Forbidden';end if;
 -- Same physical endpoint cannot be attached under a different account
 -- until that owner revokes consent or resets/unsubscribes the browser.
 insert into public.push_devices(user_id,endpoint,p256dh,auth_key)
 values(u,endpoint,rtrim(p256dh,'='),rtrim(auth_key,'=')) on conflict on constraint push_devices_endpoint_key do nothing;
 select * into d from public.push_devices pd where pd.endpoint=cp_push_subscribe.endpoint for update;
 if not found or d.user_id<>u then raise exception 'This browser subscription cannot be linked; reset browser notifications and try again';end if;
 if not exists(select 1 from public.push_consents c where c.organization_id=o and c.user_id=u and c.device_id=d.id)
 and (select count(*) from public.push_consents c where c.organization_id=o and c.user_id=u)>=10 then
  raise exception 'Maximum 10 consenting devices per organization; remove an old device first';
 end if;
 update public.push_devices pd set p256dh=rtrim(cp_push_subscribe.p256dh,'='),auth_key=rtrim(cp_push_subscribe.auth_key,'='),updated_at=now() where pd.id=d.id;
 insert into public.push_consents(organization_id,user_id,device_id,lead_minutes) values(o,u,d.id,minutes)
 on conflict(organization_id,user_id,device_id) do update set lead_minutes=excluded.lead_minutes,updated_at=now();
 return public.cp_push_status(o,endpoint);
end$$;

create or replace function public.cp_push_unsubscribe(o uuid,endpoint text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid:=auth.uid(); d uuid;
begin
 if u is null or not public.cp_member(o) then raise exception 'Forbidden';end if;
 select pd.id into d from public.push_devices pd where pd.user_id=u and pd.endpoint=cp_push_unsubscribe.endpoint for update;
 if found then
  delete from public.push_consents c where c.organization_id=o and c.user_id=u and c.device_id=d;
  delete from public.push_devices pd where pd.id=d and not exists(select 1 from public.push_consents c where c.device_id=d);
 end if;
 return public.cp_push_status(o,endpoint);
end$$;

create or replace function public.cp_push_detach_device(endpoint text) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null then raise exception 'Forbidden';end if;
 delete from public.push_devices d where d.user_id=auth.uid() and d.endpoint=cp_push_detach_device.endpoint;
 return found;
end$$;
revoke all on function public.cp_push_endpoint_allowed(text),public.cp_push_keys_valid(text,text),public.cp_push_status(uuid,text),public.cp_push_subscribe(uuid,text,text,text,int),public.cp_push_unsubscribe(uuid,text),public.cp_push_detach_device(text) from public,anon,authenticated;
grant execute on function public.cp_push_status(uuid,text),public.cp_push_subscribe(uuid,text,text,text,int),public.cp_push_unsubscribe(uuid,text),public.cp_push_detach_device(text) to authenticated;

-- Check live consent, active linked teacher and current publication again on
-- claim and immediately before dispatch. Revoked or archived jobs cannot send.
create or replace function public.cp_push_job_current(j uuid,p_now timestamptz) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select exists(
  select 1 from public.push_reminder_jobs job
  join public.push_consents c on c.organization_id=job.organization_id and c.user_id=job.user_id and c.device_id=job.device_id
  join public.push_devices d on d.id=c.device_id and d.user_id=c.user_id
  join public.organization_members m on m.organization_id=job.organization_id and m.user_id=job.user_id and m.role='teacher'
  join public.teacher_user_links l on l.organization_id=job.organization_id and l.user_id=job.user_id and l.teacher_id=job.teacher_id
  join public.teachers t on t.organization_id=l.organization_id and t.id=l.teacher_id and t.active
  join public.schedule_versions v on v.organization_id=job.organization_id and v.id=job.version_id and v.state='published'
  join public.published_entry_snapshots x on x.organization_id=v.organization_id and x.version_id=v.id and x.entry_id=job.entry_id and job.teacher_id=any(x.teacher_ids)
  join public.schedule_entries e on e.organization_id=x.organization_id and e.version_id=x.version_id and e.id=x.entry_id and e.starts_at=job.starts_at
  where job.id=j and e.status<>'cancelled' and job.starts_at>p_now
   and job.starts_at<=p_now+make_interval(mins=>c.lead_minutes) and public.cp_push_endpoint_allowed(d.endpoint)
 )
$$;

create or replace function public.cp_push_queue_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare affected int;
begin
 if p_now is null then raise exception 'Queue time required';end if;
 delete from public.push_reminder_jobs where starts_at<p_now-interval '30 days';
 update public.push_reminder_jobs set state='discarded',claim_token=null,lease_until=null,finished_at=p_now
 where state in ('pending','claimed') and starts_at<=p_now;
 insert into public.push_reminder_jobs(organization_id,user_id,device_id,teacher_id,version_id,entry_id,starts_at,due_at,next_attempt_at)
 select distinct on(c.organization_id,c.user_id,c.device_id,date_trunc('minute',e.starts_at at time zone 'UTC'))
  c.organization_id,c.user_id,c.device_id,t.id,v.id,x.entry_id,e.starts_at,e.starts_at-make_interval(mins=>c.lead_minutes),p_now
 from public.push_consents c
 join public.push_devices d on d.id=c.device_id and d.user_id=c.user_id
 join public.organization_members m on m.organization_id=c.organization_id and m.user_id=c.user_id and m.role='teacher'
 join public.teacher_user_links l on l.organization_id=c.organization_id and l.user_id=c.user_id
 join public.teachers t on t.organization_id=l.organization_id and t.id=l.teacher_id and t.active
 join public.published_entry_snapshots x on x.organization_id=c.organization_id and t.id=any(x.teacher_ids)
 join public.schedule_versions v on v.organization_id=x.organization_id and v.id=x.version_id and v.state='published'
 join public.schedule_entries e on e.organization_id=x.organization_id and e.version_id=x.version_id and e.id=x.entry_id
 where e.status<>'cancelled' and e.starts_at>p_now and e.starts_at<=p_now+make_interval(mins=>c.lead_minutes)
   and public.cp_push_endpoint_allowed(d.endpoint)
 order by c.organization_id,c.user_id,c.device_id,date_trunc('minute',e.starts_at at time zone 'UTC'),e.starts_at,x.entry_id
 -- Dedupe by consenting device, tenant and UTC start minute (displayed class
 -- precision; cloning may remove fractional seconds). A pending
 -- reminder can follow an approved revision; a sent one is never requeued.
 on conflict(organization_id,user_id,device_id,reminder_minute) do update
 set teacher_id=excluded.teacher_id,version_id=excluded.version_id,entry_id=excluded.entry_id,starts_at=excluded.starts_at,
 due_at=excluded.due_at,next_attempt_at=excluded.next_attempt_at,state='pending',
 attempts=0,claim_token=null,lease_until=null,finished_at=null
 where push_reminder_jobs.state not in ('sent','failed')
 and (push_reminder_jobs.teacher_id,push_reminder_jobs.version_id,push_reminder_jobs.entry_id,push_reminder_jobs.starts_at,push_reminder_jobs.due_at)
 is distinct from (excluded.teacher_id,excluded.version_id,excluded.entry_id,excluded.starts_at,excluded.due_at);
 get diagnostics affected=row_count;
 return affected;
end$$;

create or replace function public.cp_push_claim_due(p_limit int default 20,p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 50 or p_now is null then raise exception 'Invalid claim limit or time';end if;
 with due as(
  select job.id from public.push_reminder_jobs job
  where (job.state='pending' or (job.state='claimed' and job.lease_until<=p_now))
   and job.attempts<3 and job.due_at<=p_now and job.next_attempt_at<=p_now
   and public.cp_push_job_current(job.id,p_now)
  order by job.due_at,job.id limit p_limit for update skip locked
 ), claimed as(
  update public.push_reminder_jobs job
  set state='claimed',attempts=job.attempts+1,claim_token=gen_random_uuid(),lease_until=p_now+interval '2 minutes'
  from due where job.id=due.id returning job.id,job.claim_token
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'leaseToken',claim_token)),'[]'::jsonb) into result from claimed;
 return result;
end$$;

create or replace function public.cp_push_job_payload(j uuid,lease uuid,p_now timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if not public.cp_push_job_current(j,p_now) then return null;end if;
 select jsonb_build_object('endpoint',d.endpoint,'p256dh',d.p256dh,'auth',d.auth_key,'expiresAt',job.starts_at,
  'notification',jsonb_build_object('title','Upcoming class','body','Your published class starts at '||
   to_char(job.starts_at at time zone s.timezone,'FMHH12:MI AM')||
   ' ('||case when s.timezone='Asia/Kolkata' then 'IST' else s.timezone end||').',
   'target','teacher','tag','chronoplan-reminder-'||job.id::text))
 into result from public.push_reminder_jobs job
 join public.push_devices d on d.id=job.device_id and d.user_id=job.user_id
 join public.push_consents c on c.organization_id=job.organization_id and c.user_id=job.user_id and c.device_id=job.device_id
 join public.organization_settings s on s.organization_id=job.organization_id
 where job.id=j and job.state='claimed' and job.claim_token=lease and job.lease_until>p_now;
 return result;
end$$;

create or replace function public.cp_push_finish(j uuid,lease uuid,outcome text,p_now timestamptz default now()) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare job public.push_reminder_jobs; retry_at timestamptz;
begin
 if outcome is null or outcome not in ('sent','expired','retry','discard','failed') or p_now is null then raise exception 'Invalid reminder delivery outcome';end if;
 -- Endpoint revocation locks the device before its cascading consent/jobs.
 -- Match that order on provider expiry to avoid lock inversion with sign-out.
 if outcome='expired' then
  select * into job from public.push_reminder_jobs r where r.id=j and r.state='claimed' and r.claim_token=lease;
  if not found then return false;end if;
  perform 1 from public.push_devices d where d.id=job.device_id and d.user_id=job.user_id for update;
  if not found then return false;end if;
 end if;
 select * into job from public.push_reminder_jobs r where r.id=j and r.state='claimed' and r.claim_token=lease for update;
 if not found then return false;end if;
 if outcome='expired' then
  -- Provider 404/410 invalidates this exact physical subscription.
  delete from public.push_devices d where d.id=job.device_id and d.user_id=job.user_id;
  return true;
 end if;
 retry_at:=p_now+make_interval(secs=>30*(2^greatest(0,job.attempts-1))::int);
 if outcome='retry' and job.attempts<3 and retry_at<job.starts_at and public.cp_push_job_current(j,p_now) then
  update public.push_reminder_jobs set state='pending',next_attempt_at=retry_at,claim_token=null,lease_until=null where id=j;
 else
  update public.push_reminder_jobs set state=case when outcome='sent' then 'sent' when outcome='discard' then 'discarded' else 'failed' end,
   claim_token=null,lease_until=null,finished_at=p_now where id=j;
 end if;
 return true;
end$$;

revoke all on function public.cp_push_job_current(uuid,timestamptz),public.cp_push_queue_due(timestamptz),public.cp_push_claim_due(int,timestamptz),public.cp_push_job_payload(uuid,uuid,timestamptz),public.cp_push_finish(uuid,uuid,text,timestamptz) from public,anon,authenticated;
-- Supabase provisions service_role. Bare PG fixtures can still migrate
-- without this role, but dispatch functions then remain private.
do $$begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'revoke all on public.push_devices,public.push_consents,public.push_reminder_jobs,public.public_board_links from service_role';
  execute 'grant execute on function public.cp_push_queue_due(timestamptz),public.cp_push_claim_due(int,timestamptz),public.cp_push_job_payload(uuid,uuid,timestamptz),public.cp_push_finish(uuid,uuid,text,timestamptz) to service_role';
 end if;
end$$;
commit;
