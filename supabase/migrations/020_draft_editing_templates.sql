-- Atomic multi-session edits, revision-bound undo/redo, validated weekly
-- templates, and rolled-back edit previews. No existing rows are changed.
begin;

create table public.draft_edit_states(
 organization_id uuid not null,version_id uuid not null,
 history_revision integer not null check(history_revision>=0),
 floor_sequence integer not null default 0,cursor_sequence integer not null default 0,head_sequence integer not null default 0,
 primary key(organization_id,version_id),
 foreign key(organization_id,version_id) references public.schedule_versions(organization_id,id) on delete cascade,
 check(floor_sequence>=0 and floor_sequence<=cursor_sequence and cursor_sequence<=head_sequence)
);
create table public.draft_edit_steps(
 organization_id uuid not null,version_id uuid not null,sequence integer not null check(sequence>0),
 before_entries jsonb not null check(jsonb_typeof(before_entries)='array'),
 after_entries jsonb not null check(jsonb_typeof(after_entries)='array'),
 actor uuid,created_at timestamptz not null default now(),
 primary key(organization_id,version_id,sequence),
 foreign key(organization_id,version_id) references public.draft_edit_states(organization_id,version_id) on delete cascade
);
create table public.schedule_templates(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),
 source_version_id uuid not null,source_week date not null,source_revision integer not null,source_timezone text not null,
 name text not null check(length(btrim(name)) between 1 and 100),
 entries jsonb not null check(jsonb_typeof(entries)='array'),
 created_by uuid,created_at timestamptz not null default now(),archived_at timestamptz,
 foreign key(organization_id,source_version_id) references public.schedule_versions(organization_id,id)
);
create unique index schedule_template_active_name on public.schedule_templates(organization_id,lower(name)) where archived_at is null;
alter table public.draft_edit_states enable row level security;
alter table public.draft_edit_steps enable row level security;
alter table public.schedule_templates enable row level security;
-- These are private application internals. Only explicitly authorized
-- security-definer RPCs can access them, even on broad hosted defaults.
revoke all on public.draft_edit_states,public.draft_edit_steps,public.schedule_templates from public,anon,authenticated;

-- Canonical exact row/association snapshots. Store only the fields used by
-- cp_write_entry, preserving IDs, real timestamps and sorted resource arrays.
create or replace function public.cp_snapshot_entries(o uuid,v uuid,ids uuid[] default null) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object(
 'id',e.id,'branchId',e.branch_id,'subjectId',e.subject_id,'typeId',e.type_id,
 'requirementId',e.requirement_id,'title',e.title,'status',e.status,'locked',e.locked,
 'start',to_char(e.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
 'end',to_char(e.ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
 'batchIds',coalesce((select jsonb_agg(a.batch_id order by a.batch_id) from schedule_entry_batches a where a.organization_id=o and a.entry_id=e.id),'[]'::jsonb),
 'teacherIds',coalesce((select jsonb_agg(a.teacher_id order by a.teacher_id) from schedule_entry_teachers a where a.organization_id=o and a.entry_id=e.id),'[]'::jsonb),
 'roomIds',coalesce((select jsonb_agg(a.room_id order by a.room_id) from schedule_entry_rooms a where a.organization_id=o and a.entry_id=e.id),'[]'::jsonb)
 ) order by e.id),'[]'::jsonb)
 from schedule_entries e where e.organization_id=o and e.version_id=v and (ids is null or e.id=any(ids))
$$;

-- Private edit core. The caller must already hold the exact editable draft
-- lock (cp_require_draft). No revision bump/reservation rebuild yet: a swap
-- may temporarily collide while editing its rows, but final validation is mandatory.
create or replace function public.cp_mutate_draft(o uuid,v uuid,upserts jsonb,delete_ids uuid[]) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare e jsonb; ent uuid; before_entries jsonb; after_entries jsonb; touched uuid[]; affected integer;
begin
 if jsonb_typeof(upserts) is distinct from 'array' or delete_ids is null then raise exception 'Expected upserts array and delete IDs array';end if;
 if jsonb_array_length(upserts)+cardinality(delete_ids)>2000 then raise exception 'A draft edit may touch at most 2000 sessions';end if;
 if exists(select 1 from jsonb_array_elements(upserts) x where jsonb_typeof(x.value) is distinct from 'object' or nullif(x.value->>'id','') is null)
 then raise exception 'Every upsert must be a full session with an explicit UUID';end if;
 if exists(select 1 from jsonb_array_elements(upserts) x
   where jsonb_typeof(x.value->'title') is distinct from 'string'
      or jsonb_typeof(x.value->'status') is distinct from 'string'
      or jsonb_typeof(x.value->'locked') is distinct from 'boolean'
      or jsonb_typeof(x.value->'branchId') is distinct from 'string'
      or jsonb_typeof(x.value->'typeId') is distinct from 'string'
      or not (x.value?'subjectId'))
 then raise exception 'Upserts must include full title, status, lock, branch, session type and subject fields';end if;
 if exists(select 1 from jsonb_array_elements(upserts) x group by (x.value->>'id')::uuid having count(*)>1)
 then raise exception 'Duplicate upsert session IDs';end if;
 if (select count(distinct x) from unnest(delete_ids) x)<>cardinality(delete_ids) then raise exception 'Duplicate or null delete IDs';end if;
 if exists(select 1 from jsonb_array_elements(upserts) x where (x.value->>'id')::uuid=any(delete_ids)) then raise exception 'Cannot both edit and delete the same session';end if;
 if exists(select 1 from unnest(delete_ids) x where not exists(select 1 from schedule_entries e where e.organization_id=o and e.version_id=v and e.id=x and not e.locked))
 then raise exception 'Locked or missing session in delete list';end if;
 select coalesce(array_agg(distinct x),'{}'::uuid[]) into touched
 from (select (a.value->>'id')::uuid x from jsonb_array_elements(upserts) a union all select unnest(delete_ids)) s;
 before_entries:=cp_snapshot_entries(o,v,touched);
 -- cp_write_entry itself refuses a foreign version or locked existing entry.
 delete from schedule_entries where organization_id=o and version_id=v and id=any(delete_ids) and not locked;
 get diagnostics affected=row_count;
 if affected<>cardinality(delete_ids) then raise exception 'Locked or missing session in delete list';end if;
 for e in select value from jsonb_array_elements(upserts) loop
  ent:=cp_write_entry(o,v,e);
 end loop;
 after_entries:=cp_snapshot_entries(o,v,touched);
 return jsonb_build_object('before',before_entries,'after',after_entries);
end$$;

-- Bounded per-draft history. A revision change outside the edit RPC (import,
-- generation, lock, review, reopen, publication) makes the old stack stale.
-- After an undo a new edit discards the redo branch. Revisions never go backward.
create or replace function public.cp_record_draft_edit(o uuid,v uuid,expected int,new_revision int,delta jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare h draft_edit_states; next_seq integer;
begin
 -- Creating/locking a session is a history boundary. Never replay a lock by
 -- deleting/rewriting a locked session under a normal editor permission.
 if exists(select 1 from jsonb_array_elements(delta->'after') x where (x.value->>'locked')::boolean)
 then return;end if;
 select * into h from draft_edit_states where organization_id=o and version_id=v for update;
 if not found or h.history_revision<>expected then
  delete from draft_edit_states where organization_id=o and version_id=v;
  insert into draft_edit_states(organization_id,version_id,history_revision) values(o,v,expected) returning * into h;
 end if;
 delete from draft_edit_steps where organization_id=o and version_id=v and sequence>h.cursor_sequence;
 next_seq:=h.cursor_sequence+1;
 insert into draft_edit_steps(organization_id,version_id,sequence,before_entries,after_entries,actor)
 values(o,v,next_seq,delta->'before',delta->'after',auth.uid());
 delete from draft_edit_steps where organization_id=o and version_id=v and sequence<=next_seq-50;
 update draft_edit_states set history_revision=new_revision,cursor_sequence=next_seq,head_sequence=next_seq,
   floor_sequence=greatest(h.floor_sequence,next_seq-50)
 where organization_id=o and version_id=v;
end$$;

create or replace function public.cp_edit_draft_core(o uuid,v uuid,expected int,upserts jsonb,delete_ids uuid[],action_name text,legacy_delete_repair boolean default false) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare d jsonb;new_revision integer;detail jsonb;
begin
 perform cp_require_draft(o,v,expected);
 d:=cp_mutate_draft(o,v,upserts,delete_ids);
 -- A legacy single delete was deliberately available to repair an invalid
 -- draft after master data changes. Preserve that removal-only escape hatch:
 -- it cannot add conflicts, and it does not grant any bulk/update bypass.
 if legacy_delete_repair and (jsonb_array_length(upserts)<>0 or cardinality(delete_ids)<>1) then raise exception 'Invalid repair operation';end if;
 if not legacy_delete_repair or not exists(select 1 from cp_version_errors(o,v)) then perform cp_assert_version(o,v);end if;
 if d->'before'=d->'after' then return expected;end if;
 detail:=jsonb_build_object('upsertCount',jsonb_array_length(upserts),'deleteCount',cardinality(delete_ids));
 if action_name='entry_saved' then detail:=detail||jsonb_build_object('entry',upserts->0->'id');end if;
 if action_name='entry_deleted' then detail:=detail||jsonb_build_object('entry',delete_ids[1]);end if;
 new_revision:=cp_bump_version(o,v,action_name,detail);
 perform cp_record_draft_edit(o,v,expected,new_revision,d);
 return new_revision;
end$$;

create or replace function public.cp_edit_draft(o uuid,v uuid,expected int,upserts jsonb,delete_ids uuid[]) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 return cp_edit_draft_core(o,v,expected,upserts,delete_ids,'draft_edited',false);
end$$;

-- Existing client entry points use the same history and optimistic locks.
create or replace function public.cp_save_entry(o uuid,v uuid,expected int,e jsonb) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if jsonb_typeof(e) is distinct from 'object' then raise exception 'Invalid session object';end if;
 if nullif(e->>'id','') is null then e:=jsonb_set(e,'{id}',to_jsonb(gen_random_uuid()));end if;
 -- Legacy single-save clients could omit the following fields.
 if e->>'title' is null then e:=jsonb_set(e,'{title}','""'::jsonb);end if;
 if e->>'status' is null then e:=jsonb_set(e,'{status}','"scheduled"'::jsonb);end if;
 if e->>'locked' is null then e:=jsonb_set(e,'{locked}','false'::jsonb);end if;
 if not (e?'subjectId') then e:=jsonb_set(e,'{subjectId}','null'::jsonb);end if;
 return cp_edit_draft_core(o,v,expected,jsonb_build_array(e),'{}'::uuid[],'entry_saved',false);
end$$;
create or replace function public.cp_delete_entry(o uuid,v uuid,expected int,entry uuid) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 return cp_edit_draft_core(o,v,expected,'[]'::jsonb,array[entry],'entry_deleted',true);
end$$;

create or replace function public.cp_draft_history_state(o uuid,v uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;h draft_edit_states; valid boolean;
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v;
 if not found then raise exception 'Forbidden';end if;
 select * into h from draft_edit_states where organization_id=o and version_id=v;
 valid:=found and ver.state='draft' and h.history_revision=ver.revision;
 return jsonb_build_object('canUndo',coalesce(valid and h.cursor_sequence>h.floor_sequence,false),
   'canRedo',coalesce(valid and h.cursor_sequence<h.head_sequence,false),'revision',ver.revision);
end$$;

create or replace function public.cp_replay_draft_edit(o uuid,v uuid,expected int,redo boolean) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare h draft_edit_states;s draft_edit_steps; seq integer;target jsonb;current_expected jsonb;touched uuid[];to_delete uuid[];n integer;
begin
 perform cp_require_draft(o,v,expected);
 select * into h from draft_edit_states where organization_id=o and version_id=v for update;
 if not found or h.history_revision<>expected then raise exception 'Draft history is stale or unavailable';end if;
 if redo then
  if h.cursor_sequence>=h.head_sequence then raise exception 'Nothing to redo';end if;
  seq:=h.cursor_sequence+1;
 else
  if h.cursor_sequence<=h.floor_sequence then raise exception 'Nothing to undo';end if;
  seq:=h.cursor_sequence;
 end if;
 select * into strict s from draft_edit_steps where organization_id=o and version_id=v and sequence=seq;
 target:=case when redo then s.after_entries else s.before_entries end;
 current_expected:=case when redo then s.before_entries else s.after_entries end;
 select coalesce(array_agg(distinct x),'{}'::uuid[]) into touched
 from (select (a.value->>'id')::uuid x from jsonb_array_elements(target) a union all
       select (b.value->>'id')::uuid from jsonb_array_elements(current_expected) b) ids;
 if cp_snapshot_entries(o,v,touched) is distinct from current_expected then raise exception 'Draft history rows changed outside this edit';end if;
 select coalesce(array_agg((a.value->>'id')::uuid),'{}'::uuid[]) into to_delete
 from jsonb_array_elements(current_expected) a
 where not exists(select 1 from jsonb_array_elements(target) b where b.value->>'id'=a.value->>'id');
 perform cp_mutate_draft(o,v,target,to_delete);
 perform cp_assert_version(o,v);
 n:=cp_bump_version(o,v,case when redo then 'draft_redone' else 'draft_undone' end,jsonb_build_object('sequence',seq));
 update draft_edit_states set history_revision=n,cursor_sequence=case when redo then seq else seq-1 end
 where organization_id=o and version_id=v;
 return n;
end$$;
create or replace function public.cp_undo_draft(o uuid,v uuid,expected int) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin return cp_replay_draft_edit(o,v,expected,false);end$$;
create or replace function public.cp_redo_draft(o uuid,v uuid,expected int) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
begin return cp_replay_draft_edit(o,v,expected,true);end$$;

-- Genuine database candidate preview. A deliberate nested subtransaction
-- rollback removes every mutation, resource rebuild and queued trigger.
-- Permission/revision errors are raised outside the preview block normally.
create or replace function public.cp_preview_draft_edit(o uuid,v uuid,expected int,upserts jsonb,delete_ids uuid[]) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;conflicts jsonb;msg text;
begin
 perform cp_require_draft(o,v,expected);
 begin
  perform cp_mutate_draft(o,v,upserts,delete_ids);
  conflicts:=cp_validate_version(o,v);
  if conflicts='[]'::jsonb then perform cp_assert_version(o,v);end if;
  result:=jsonb_build_object('valid',conflicts='[]'::jsonb,'conflicts',conflicts);
  raise exception using errcode='CP009',message='Rollback candidate preview';
 exception
  when sqlstate 'CP009' then null;
  when others then
   get stacked diagnostics msg=message_text;
   result:=jsonb_build_object('valid',false,'conflicts',jsonb_build_array(jsonb_build_object('code','EDIT_INVALID','severity','critical','message',msg,'sessionIds','[]'::jsonb)),'message',msg);
 end;
 return result;
end$$;

-- Weekly template snapshots use an exact source version/revision, exclude
-- cancelled entries, and retain lock flags. Applying never overwrites rows;
-- all dates are shifted in the original organization timezone, revalidated
-- against current resources and rules, and completion status is reset.
create or replace function public.cp_create_schedule_template(o uuid,v uuid,expected int,name text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;tz text;items jsonb;n uuid;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 if name is null or length(btrim(name)) not between 1 and 100 then raise exception 'Template name is required (1–100 characters)';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 select * into ver from schedule_versions where organization_id=o and id=v for update;
 if not found or ver.revision<>expected then raise exception 'Source version changed';end if;
 select timezone into strict tz from organization_settings where organization_id=o;
 if exists(select 1 from cp_version_errors(o,v)) then raise exception 'Resolve source timetable conflicts before saving a template';end if;
 select coalesce(jsonb_agg(x.value order by x.value->>'id'),'[]'::jsonb) into items
 from jsonb_array_elements(cp_snapshot_entries(o,v)) x where x.value->>'status'<>'cancelled';
 if jsonb_array_length(items)>2000 then raise exception 'Templates may contain at most 2000 sessions';end if;
 insert into schedule_templates(organization_id,source_version_id,source_week,source_revision,source_timezone,name,entries,created_by)
 values(o,v,ver.week_start,ver.revision,tz,btrim(name),items,auth.uid()) returning id into n;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'schedule_template_created',jsonb_build_object('template',n,'source',v,'revision',expected,'entries',jsonb_array_length(items)));
 return n;
end$$;
create or replace function public.cp_list_schedule_templates(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not cp_editor(o) then raise exception 'Forbidden';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'weekStart',source_week,'revision',source_revision,
 'entryCount',jsonb_array_length(entries),'createdAt',created_at,'active',archived_at is null) order by created_at desc,id)
 from schedule_templates where organization_id=o),'[]'::jsonb);
end$$;
create or replace function public.cp_apply_schedule_template(o uuid,v uuid,expected int,template_id uuid) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare ver schedule_versions;tpl schedule_templates;tz text;shift integer; e jsonb;entries jsonb:='[]';n integer;
begin
 perform cp_require_draft(o,v,expected);
 select * into ver from schedule_versions where organization_id=o and id=v;
 select * into tpl from schedule_templates where organization_id=o and id=template_id and archived_at is null;
 if not found then raise exception 'Template unavailable';end if;
 select timezone into strict tz from organization_settings where organization_id=o;
 if tz<>tpl.source_timezone then raise exception 'Template timezone has changed; review before applying';end if;
 shift:=ver.week_start-tpl.source_week;
 for e in select value from jsonb_array_elements(tpl.entries) loop
  e:=e||jsonb_build_object('id',gen_random_uuid(),'status','scheduled',
   'start',to_char(((((e->>'start')::timestamptz at time zone tz)+shift*interval '1 day') at time zone tz) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'end',to_char(((((e->>'end')::timestamptz at time zone tz)+shift*interval '1 day') at time zone tz) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  entries:=entries||jsonb_build_array(e);
 end loop;
 n:=cp_edit_draft_core(o,v,expected,entries,'{}'::uuid[],'schedule_template_applied',false);
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'schedule_template_apply_source',jsonb_build_object('template',template_id,'version',v,'revision',n,'entries',jsonb_array_length(entries)));
 return n;
end$$;
create or replace function public.cp_archive_schedule_template(o uuid,template_id uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 update schedule_templates set archived_at=now() where organization_id=o and id=template_id and archived_at is null;
 if not found then raise exception 'Template unavailable';end if;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'schedule_template_archived',jsonb_build_object('template',template_id));
end$$;

-- Keep template snapshots immutable even if a privileged direct write is
-- attempted: archive only, once. No in-place source/name/entry modification.
create or replace function public.cp_guard_template_snapshot() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Template snapshot is immutable; archive instead';end if;
 if (to_jsonb(old)-'archived_at') is distinct from (to_jsonb(new)-'archived_at')
 or old.archived_at is not null or new.archived_at is null then
  raise exception 'Template snapshot is immutable; archive instead';
 end if;
 return new;
end$$;
create trigger cp_template_immutable before update or delete on public.schedule_templates
for each row execute function public.cp_guard_template_snapshot();

-- Revoke residual default grants from all newly added operations. Preserve
-- explicit authenticated entry points and leave anon/public unable to use them.
revoke all on function public.cp_snapshot_entries(uuid,uuid,uuid[]),public.cp_mutate_draft(uuid,uuid,jsonb,uuid[]),
 public.cp_record_draft_edit(uuid,uuid,int,int,jsonb),public.cp_edit_draft_core(uuid,uuid,int,jsonb,uuid[],text,bool),
 public.cp_replay_draft_edit(uuid,uuid,int,bool),public.cp_guard_template_snapshot() from public,anon,authenticated;
revoke all on function public.cp_edit_draft(uuid,uuid,int,jsonb,uuid[]),public.cp_draft_history_state(uuid,uuid),
 public.cp_undo_draft(uuid,uuid,int),public.cp_redo_draft(uuid,uuid,int),public.cp_preview_draft_edit(uuid,uuid,int,jsonb,uuid[]),
 public.cp_save_entry(uuid,uuid,int,jsonb),public.cp_delete_entry(uuid,uuid,int,uuid),
 public.cp_create_schedule_template(uuid,uuid,int,text),public.cp_list_schedule_templates(uuid),
 public.cp_apply_schedule_template(uuid,uuid,int,uuid),public.cp_archive_schedule_template(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cp_edit_draft(uuid,uuid,int,jsonb,uuid[]),public.cp_draft_history_state(uuid,uuid),
 public.cp_undo_draft(uuid,uuid,int),public.cp_redo_draft(uuid,uuid,int),public.cp_preview_draft_edit(uuid,uuid,int,jsonb,uuid[]),
 public.cp_save_entry(uuid,uuid,int,jsonb),public.cp_delete_entry(uuid,uuid,int,uuid),
 public.cp_create_schedule_template(uuid,uuid,int,text),public.cp_list_schedule_templates(uuid),
 public.cp_apply_schedule_template(uuid,uuid,int,uuid),public.cp_archive_schedule_template(uuid,uuid) to authenticated;
commit;
