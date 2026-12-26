begin;
-- Branding already has a scoped settings JSONB column. No schema rewrite, no
-- public table grant, and no changes to existing publicShowRooms or other keys.
-- Only bounded safe display tokens are projected through existing authorized views.
create function public.cp_brand_logo_valid(v text) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare b bytea; m text[];
begin
 if v is null or length(v)>200000 then return false; end if;
 m:=regexp_match(v,'^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$');
 if m is null or length(m[2])%4<>0 then return false;end if;
 begin b:=decode(m[2],'base64'); exception when others then return false; end;
 if m[1]='png' then return substring(b from 1 for 8)=decode('89504e470d0a1a0a','hex');end if;
 if m[1]='jpeg' then return substring(b from 1 for 3)=decode('ffd8ff','hex');end if;
 return substring(b from 1 for 4)=decode('52494646','hex') and substring(b from 9 for 4)=decode('57454250','hex');
end$$;
create function public.cp_brand_fields(o uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
select coalesce((select jsonb_strip_nulls(jsonb_build_object(
 'appName',case when jsonb_typeof(s.branding->'appName')='string' and length(btrim(s.branding->>'appName')) between 1 and 64 and (s.branding->>'appName') !~ '[[:cntrl:]]' then btrim(s.branding->>'appName') else null end,
 'accent',case when s.branding->>'accent' in ('#4F46E5','#1D4ED8','#0F766E','#92400E','#BE185D') then s.branding->>'accent' else null end,
 'logo',case when jsonb_typeof(s.branding->'logo')='string' and public.cp_brand_logo_valid(s.branding->>'logo') then s.branding->>'logo' else null end))
  from public.organization_settings s where s.organization_id=o),'{}'::jsonb)
$$;
create function public.cp_get_branding(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not public.cp_member(o) then raise exception 'Forbidden';end if;
 return public.cp_brand_fields(o);
end$$;
create function public.cp_save_branding(o uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare n text;a text;l text;
begin
 perform public.cp_lock_org(o);
 if not public.cp_manager(o) then raise exception 'Forbidden';end if;
 if p is null or jsonb_typeof(p)<>'object' or not (p ?& array['appName','accent','logo']) or exists(select 1 from jsonb_object_keys(p) k where k not in ('appName','accent','logo')) then raise exception 'Invalid branding fields';end if;
 if (jsonb_typeof(p->'appName') not in ('string','null')) or (jsonb_typeof(p->'accent') not in ('string','null')) or (jsonb_typeof(p->'logo') not in ('string','null')) then raise exception 'Invalid branding value';end if;
 n:=nullif(btrim(p->>'appName'),'');a:=p->>'accent';l:=p->>'logo';
 if n is not null and (length(n)>64 or n~'[[:cntrl:]]') then raise exception 'Invalid app name';end if;
 if a is not null and a not in ('#4F46E5','#1D4ED8','#0F766E','#92400E','#BE185D') then raise exception 'Invalid accent';end if;
 if l is not null and not public.cp_brand_logo_valid(l) then raise exception 'Invalid raster logo';end if;
 update public.organization_settings s set branding=(case when jsonb_typeof(s.branding)='object' then s.branding else '{}'::jsonb end - 'appName' - 'accent' - 'logo')
 || jsonb_strip_nulls(jsonb_build_object('appName',n,'accent',a,'logo',l)) where s.organization_id=o;
 if not found then raise exception 'Organisation settings missing';end if;
 insert into public.audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'branding_changed',jsonb_build_object('customName',n is not null,'customAccent',a is not null,'customLogo',l is not null));
 return public.cp_brand_fields(o);
end$$;
revoke all on function public.cp_brand_logo_valid(text),public.cp_brand_fields(uuid),public.cp_get_branding(uuid),public.cp_save_branding(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cp_get_branding(uuid),public.cp_save_branding(uuid,jsonb) to authenticated;
do $$ begin if exists(select 1 from pg_roles where rolname='service_role') then execute 'revoke all on function public.cp_brand_logo_valid(text),public.cp_brand_fields(uuid),public.cp_get_branding(uuid),public.cp_save_branding(uuid,jsonb) from service_role'; end if; end $$;
-- Preserve exact public access checks, snapshots, and previous grants. Only append
-- the allowlisted presentation fields after the already-authorized publication.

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
 return jsonb_build_object('branding',public.cp_brand_fields(o),'version',ver.id,'weekStart',ver.week_start,'publishedAt',ver.published_at,
 'organization',snap.organization_name,'batch',snap.batch_name,'branch',snap.branch_name,
 'entries',coalesce((select jsonb_agg(
  jsonb_set(case when snap.show_rooms then x.data else jsonb_set(x.data,'{roomNames}','[]'::jsonb) end,'{batchNames}',jsonb_build_array(snap.batch_name))
  order by (x.data->>'start')::timestamptz,x.entry_id)
 from published_entry_snapshots x where x.organization_id=o and x.version_id=ver.id and b=any(x.batch_ids) and x.student_visible),'[]'::jsonb));
end$$;

create or replace function public.cp_public_master_schedule(slug text,token text,w date default null) returns jsonb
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
 return jsonb_build_object('branding',public.cp_brand_fields(o),'organization',org_name,'timezone',tz,'weekStart',week_date,'version',v.id,'publishedAt',v.published_at,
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
 return jsonb_build_object('branding',public.cp_brand_fields(o),'teacher',n,'teacherId',t,'weekStart',w,'entries',entries,'leaves',leaves);
end$$;

commit;
