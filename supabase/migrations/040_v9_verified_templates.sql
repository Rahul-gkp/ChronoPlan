-- V9 reviewed recurring lessons. Additive: existing versions, templates,
-- ACLs, RLS, generation jobs and draft-edit RPCs remain unchanged.
begin;

-- The manager chooses an exact set of regular lessons from one source revision.
-- Do not guess subjects, include exams or carry an old lock into a new week.
create or replace function public.cp_v9_create_regular_template(o uuid,v uuid,expected int,name text,selected_ids uuid[]) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;tz text;items jsonb;n uuid;
begin
 if auth.uid() is null or not cp_manager(o) then raise exception 'Forbidden';end if;
 if name is null or length(btrim(name)) not between 1 and 100 then raise exception 'Template name is required (1–100 characters)';end if;
 if selected_ids is null or cardinality(selected_ids) not between 1 and 2000
 or (select count(distinct x) from unnest(selected_ids) x)<>cardinality(selected_ids) then
  raise exception 'Choose 1–2000 distinct recurring lessons';
 end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.revision<>expected or ver.state not in ('draft','under_review','approved','published') then raise exception 'Source version changed or is unavailable';end if;
 select timezone into strict tz from organization_settings where organization_id=o;
 if exists(select 1 from cp_version_errors(o,v)) then raise exception 'Resolve source timetable conflicts before saving a template';end if;
 select coalesce(jsonb_agg(x.value||jsonb_build_object('status','scheduled','locked',false) order by x.value->>'id'),'[]'::jsonb)
 into items from jsonb_array_elements(cp_snapshot_entries(o,v,selected_ids)) x
 join session_types st on st.organization_id=o and st.id=(x.value->>'typeId')::uuid
 where lower(btrim(st.code)) in ('regular','lecture','regular lecture')
 and st.teacher_required and st.batch_required and st.blocks_resources and st.counts_workload
 and x.value->>'status'<>'cancelled'
 and nullif(x.value->>'subjectId','') is not null
 and jsonb_array_length(x.value->'batchIds')>0 and jsonb_array_length(x.value->'teacherIds')>0;
 if jsonb_array_length(items)<>cardinality(selected_ids) then
  raise exception 'Selection includes a missing, non-regular, cancelled or unverified lesson';
 end if;
 insert into schedule_templates(organization_id,source_version_id,source_week,source_revision,source_timezone,name,entries,created_by)
 values(o,v,ver.week_start,ver.revision,tz,btrim(name),items,auth.uid()) returning id into n;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'v9_regular_template_created',
  jsonb_build_object('template',n,'source',v,'revision',expected,'entries',jsonb_array_length(items)));
 return n;
end$$;

-- Only scoped editors can review an active immutable template. This exposes
-- selected scheduling fields already available to editors, never credentials
-- or teacher directory contacts. Archived templates cannot be reused here.
create or replace function public.cp_v9_template_reference(o uuid,template_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare t schedule_templates;
begin
 if auth.uid() is null or not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into t from schedule_templates where organization_id=o and id=template_id and archived_at is null;
 if not found then raise exception 'Template unavailable';end if;
 if jsonb_array_length(t.entries)>2000 or octet_length(t.entries::text)>10000000 then raise exception 'Template is too large';end if;
 return jsonb_build_object('id',t.id,'name',t.name,'weekStart',t.source_week,'revision',t.source_revision,
  'timezone',t.source_timezone,'entries',t.entries);
end$$;

-- Preview uses the same local-to-target date shifting as the existing apply
-- RPC and the existing rollback-only validator. Apply independently checks
-- availability, immutable template status, revision and all constraints.
create or replace function public.cp_v9_preview_schedule_template(o uuid,v uuid,expected int,template_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;tpl schedule_templates;tz text;shift integer;e jsonb;entries jsonb:='[]';result jsonb;
begin
 if auth.uid() is null then raise exception 'Forbidden';end if;
 perform cp_require_draft(o,v,expected);
 select * into ver from schedule_versions where organization_id=o and id=v;
 select * into tpl from schedule_templates where organization_id=o and id=template_id and archived_at is null;
 if not found then raise exception 'Template unavailable';end if;
 select timezone into strict tz from organization_settings where organization_id=o;
 if tz<>tpl.source_timezone then raise exception 'Template timezone has changed; review before applying';end if;
 if jsonb_array_length(tpl.entries) not between 1 and 2000 then raise exception 'Template has no sessions or is too large';end if;
 shift:=ver.week_start-tpl.source_week;
 for e in select value from jsonb_array_elements(tpl.entries) loop
  e:=e||jsonb_build_object('id',gen_random_uuid(),'status','scheduled',
   'start',to_char(((((e->>'start')::timestamptz at time zone tz)+shift*interval '1 day') at time zone tz) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'end',to_char(((((e->>'end')::timestamptz at time zone tz)+shift*interval '1 day') at time zone tz) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  entries:=entries||jsonb_build_array(e);
 end loop;
 result:=cp_preview_draft_edit(o,v,expected,entries,'{}'::uuid[]);
 return result||jsonb_build_object('entryCount',jsonb_array_length(entries),'templateId',tpl.id,'revision',expected,'weekStart',ver.week_start);
end$$;

revoke all on function public.cp_v9_create_regular_template(uuid,uuid,int,text,uuid[]),
 public.cp_v9_template_reference(uuid,uuid),public.cp_v9_preview_schedule_template(uuid,uuid,int,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.cp_v9_create_regular_template(uuid,uuid,int,text,uuid[]),
 public.cp_v9_template_reference(uuid,uuid),public.cp_v9_preview_schedule_template(uuid,uuid,int,uuid)
 to authenticated;
commit;
