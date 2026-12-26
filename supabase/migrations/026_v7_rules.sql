-- V7 no-code rule changes operate directly on the same master constraints
-- used by both scheduling engines and by the authoritative PostgreSQL validator.
-- No shadow/unenforced rule table is introduced.
begin;

-- Private safe projections: rules never reveal teacher contact info.
create or replace function public.cp_v7_rule_state(o uuid,kind text,target_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 case kind
 when 'batch' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name,'code',code,'branchId',branch_id,
    'operating_days',operating_days,'max_daily_classes',max_daily_classes) order by id),'[]') into result
  from batches where organization_id=o and id=any(target_ids);
 when 'teacher' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name,'code',code,'weekly_offs',weekly_offs,
    'max_daily_lectures',max_daily_lectures,'max_weekly_lectures',max_weekly_lectures,
    'max_daily_minutes',max_daily_minutes,'max_consecutive',max_consecutive,'min_break_minutes',min_break_minutes) order by id),'[]') into result
  from teachers where organization_id=o and id=any(target_ids);
 when 'branch' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name,'code',code,'open',open,'close',close) order by id),'[]') into result
  from branches where organization_id=o and id=any(target_ids);
 when 'slot' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'branchId',branch_id,
    'days',days,'start_time',start_time,'end_time',end_time) order by id),'[]') into result
  from time_slots where organization_id=o and id=any(target_ids);
 else raise exception 'Unsupported rule type';
 end case;
 return result;
end$$;

-- The preview is intentionally bounded to current and future weeks. It
-- reports all relevant version metadata and checks up to 20 versions.
-- Historical immutable publications and past schedules are not rewritten.
create or replace function public.cp_v7_rule_versions(o uuid,kind text,target_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare tz text; today date; week_floor date;
begin
 select timezone into tz from organization_settings where organization_id=o;
 if tz is null then raise exception 'Organization settings required';end if;
 today:=(now() at time zone tz)::date;
 week_floor:=today-(extract(isodow from today)::int-1);
 return coalesce((
  select jsonb_agg(jsonb_build_object('id',v.id,'week',v.week_start,'state',v.state,'revision',v.revision)
    order by v.week_start, v.id)
  from schedule_versions v where v.organization_id=o and v.state<>'archived' and v.week_start>=week_floor
   and exists(select 1 from schedule_entries e where e.organization_id=o and e.version_id=v.id and e.status<>'cancelled'
    and ( (kind='branch' and e.branch_id=any(target_ids))
     or (kind='batch' and exists(select 1 from schedule_entry_batches l where l.organization_id=o and l.entry_id=e.id and l.batch_id=any(target_ids)))
     or (kind='teacher' and exists(select 1 from schedule_entry_teachers l where l.organization_id=o and l.entry_id=e.id and l.teacher_id=any(target_ids)))))
 ),'[]'::jsonb);
end$$;

create or replace function public.cp_v7_rule_issue_state(o uuid,versions jsonb) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare version jsonb; issues jsonb; result jsonb:='{}'::jsonb; n int:=0;
begin
 for version in select value from jsonb_array_elements(versions) loop
  exit when n>=20;
  -- Include conflict identity, not just counts: a different affected
  -- session with the same code is a changed preview.
  select coalesce(jsonb_agg(issue order by issue::text),'[]'::jsonb) into issues from (
   select jsonb_build_object('code',code,'message',message,'ids',
      (select coalesce(jsonb_agg(x order by x),'[]') from unnest(session_ids) x)) as issue
   from cp_version_errors(o,(version->>'id')::uuid)
  ) i;
  result:=result||jsonb_build_object(version->>'id',issues);n:=n+1;
 end loop;
 return result;
end$$;

-- A manager can request a preview with preview_token=NULL. The function
-- calculates the real database impacts inside a subtransaction which is
-- deliberately rolled back. No schedule rows are touched even on apply.
-- Apply recomputes the entire plan under the existing tenant write lock
-- and rejects a stale token, so approval cannot silently apply a different
-- plan. The checksum is an optimistic concurrency guard, not a credential.
create or replace function public.cp_v7_operating_rule(
 o uuid,kind text,target_ids uuid[],change jsonb,preview_token text default null,confirm_impact boolean default false
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 allowed text[]; k text; d int[]; dfield text; from_t time; to_t time; x text;
 before_state jsonb; after_state jsonb; all_versions jsonb; before_issues jsonb; after_issues jsonb;
 impacts jsonb:='[]'; version jsonb; v_id text; prev jsonb; proposed jsonb; new_issues jsonb;
 slots_warning jsonb:='[]'; current_token text; changed_count int; needs_confirmation boolean;
 result jsonb; proposed_total int:=0;
begin
 if auth.uid() is null or not cp_manager(o) then raise exception 'Manager required';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Manager required';end if;
 if target_ids is null or cardinality(target_ids) not between 1 and 100
   or array_position(target_ids,null) is not null
   or (select count(distinct id) from unnest(target_ids) id)<>cardinality(target_ids)
 then raise exception 'Select 1 to 100 distinct targets';end if;
 if change is null or jsonb_typeof(change)<>'object' or change='{}'::jsonb then raise exception 'Rule changes required';end if;
 case kind
 when 'batch' then allowed:=array['operating_days','max_daily_classes'];dfield:='operating_days';
 when 'teacher' then allowed:=array['weekly_offs','max_daily_lectures','max_weekly_lectures','max_daily_minutes','max_consecutive','min_break_minutes'];dfield:='weekly_offs';
 when 'branch' then allowed:=array['open','close'];
 when 'slot' then allowed:=array['days','start_time','end_time'];dfield:='days';
 else raise exception 'Unsupported rule type';
 end case;
 if exists(select 1 from jsonb_object_keys(change) c where not c=any(allowed)) then raise exception 'Unknown rule field';end if;
 if dfield is not null and change?dfield then
  if jsonb_typeof(change->dfield)<>'array' or jsonb_array_length(change->dfield)>7
   or (kind<>'teacher' and jsonb_array_length(change->dfield)=0) then raise exception 'Invalid weekdays';end if;
  if exists(select 1 from jsonb_array_elements(change->dfield) item where jsonb_typeof(item)<>'number' or item::text !~ '^[1-7]$')
   then raise exception 'Weekdays must be unique ISO numbers 1-7';end if;
  select coalesce(array_agg(distinct item::int order by item::int),'{}') into d from jsonb_array_elements_text(change->dfield) item;
  if cardinality(d)<>jsonb_array_length(change->dfield) then raise exception 'Weekdays must be unique';end if;
  change:=jsonb_set(change,array[dfield],to_jsonb(d));
 end if;
 foreach k in array allowed loop
  if k in ('max_daily_classes','max_daily_lectures','max_weekly_lectures','max_daily_minutes','max_consecutive','min_break_minutes') and change?k then
   x:=change->>k;
   if jsonb_typeof(change->k)<>'number' or x is null or x !~ '^[0-9]{1,5}$'
     or x::int < (case when k='min_break_minutes' then 0 else 1 end)
     or x::int > (case when k='max_weekly_lectures' then 10080 else 1440 end)
     then raise exception 'Invalid workload limit: %',k;end if;
  end if;
 end loop;
 if kind='branch' or (kind='slot' and (change?'start_time' or change?'end_time')) then
  if kind='branch' then
   if not(change?'open' and change?'close') then raise exception 'Specify both opening and closing time';end if;
   k:='open';x:='close';
  else
   if not(change?'start_time' and change?'end_time') then raise exception 'Specify both slot times';end if;
   k:='start_time';x:='end_time';
  end if;
  if jsonb_typeof(change->k)<>'string' or jsonb_typeof(change->x)<>'string'
    or change->>k !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
    or change->>x !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
  then raise exception 'Enter valid clock times';end if;
  from_t:=(change->>k)::time;to_t:=(change->>x)::time;
  if from_t>=to_t then raise exception 'End time must follow start time';end if;
  change:=jsonb_set(jsonb_set(change,array[k],to_jsonb(from_t)),array[x],to_jsonb(to_t));
 end if;
 before_state:=cp_v7_rule_state(o,kind,target_ids);
 if jsonb_array_length(before_state)<>cardinality(target_ids) then raise exception 'Rule target missing or outside organization';end if;
 all_versions:=cp_v7_rule_versions(o,kind,target_ids);
 before_issues:=cp_v7_rule_issue_state(o,all_versions);
 begin
  case kind
  when 'batch' then
   update batches set operating_days=case when change?'operating_days' then d else operating_days end,
      max_daily_classes=coalesce((change->>'max_daily_classes')::int,max_daily_classes)
    where organization_id=o and id=any(target_ids);
  when 'teacher' then
   update teachers set weekly_offs=case when change?'weekly_offs' then d else weekly_offs end,
    max_daily_lectures=coalesce((change->>'max_daily_lectures')::int,max_daily_lectures),
    max_weekly_lectures=coalesce((change->>'max_weekly_lectures')::int,max_weekly_lectures),
    max_daily_minutes=coalesce((change->>'max_daily_minutes')::int,max_daily_minutes),
    max_consecutive=coalesce((change->>'max_consecutive')::int,max_consecutive),
    min_break_minutes=coalesce((change->>'min_break_minutes')::int,min_break_minutes)
    where organization_id=o and id=any(target_ids);
  when 'branch' then
   update branches set open=from_t,close=to_t where organization_id=o and id=any(target_ids);
  when 'slot' then
   update time_slots set days=case when change?'days' then d else days end,
     start_time=coalesce(from_t,start_time),end_time=coalesce(to_t,end_time)
    where organization_id=o and id=any(target_ids);
  end case;
  after_state:=cp_v7_rule_state(o,kind,target_ids);
  select count(*) into changed_count from jsonb_array_elements(before_state) prior
   join jsonb_array_elements(after_state) following on prior->>'id'=following->>'id'
   where prior<>following;
  after_issues:=cp_v7_rule_issue_state(o,all_versions);
  for version in select value from jsonb_array_elements(all_versions) loop
   v_id:=version->>'id';
   if not (after_issues?v_id) then continue;end if;
   prev:=before_issues->v_id;proposed:=after_issues->v_id;
   select coalesce(jsonb_agg(item order by item::text),'[]') into new_issues from (
    select value item from jsonb_array_elements(proposed)
    except all
    select value item from jsonb_array_elements(prev)
   ) diff;
   proposed_total:=proposed_total+jsonb_array_length(new_issues);
   impacts:=impacts||jsonb_build_array(version||jsonb_build_object('before',jsonb_array_length(prev),
      'after',jsonb_array_length(proposed),'newIssues',jsonb_array_length(new_issues),'newCodes',
      (select coalesce(jsonb_agg(code order by code),'[]') from (select distinct item->>'code' code from jsonb_array_elements(new_issues) item) codes)));
  end loop;
  if kind in ('branch','slot') then
   select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'branch',b.name,
   'start',s.start_time,'end',s.end_time,'open',b.open,'close',b.close) order by s.id),'[]') into slots_warning
   from time_slots s join branches b on b.organization_id=o and b.id=s.branch_id
   where s.organization_id=o and ((kind='branch' and s.branch_id=any(target_ids)) or (kind='slot' and s.id=any(target_ids)))
    and (s.start_time<b.open or s.end_time>b.close);
  end if;
  needs_confirmation:=proposed_total>0 or jsonb_array_length(slots_warning)>0 or jsonb_array_length(all_versions)>20;
  current_token:=md5(jsonb_build_object('org',o,'kind',kind,'patch',change,'before',before_state,'after',after_state,
    'versions',all_versions,'beforeIssues',before_issues,'afterIssues',after_issues,'slotWarnings',slots_warning)::text);
  result:=jsonb_build_object('token',current_token,'applied',preview_token is not null,'changed',changed_count,
    'before',before_state,'after',after_state,'impacts',impacts,'versionCount',jsonb_array_length(all_versions),
    'reviewedVersions',jsonb_array_length(impacts),'slotWarnings',slots_warning,'needsConfirmation',needs_confirmation);
  if preview_token is null then
   -- An intentional exception rolls back all simulated UPDATEs and any
   -- trigger side effects. PL/pgSQL variables retain the preview result.
   raise sqlstate 'CP001' using message='Rule preview rollback';
  end if;
  if preview_token is distinct from current_token then raise exception 'Rule preview is stale; review again';end if;
  if changed_count=0 then raise exception 'Rule has no changes';end if;
  if needs_confirmation and confirm_impact is distinct from true then raise exception 'Acknowledge rule impact before applying';end if;
  insert into audit_logs(organization_id,actor,action,details)
    values(o,auth.uid(),'operating_rule_applied',jsonb_build_object('kind',kind,'changes',change,'before',before_state,
      'after',after_state,'impacts',impacts,'versionCount',jsonb_array_length(all_versions),'slotWarnings',slots_warning));
 exception when sqlstate 'CP001' then
  if preview_token is not null then raise;end if;
 end;
 return result;
end$$;

revoke all on function public.cp_v7_rule_state(uuid,text,uuid[]),public.cp_v7_rule_versions(uuid,text,uuid[]),
 public.cp_v7_rule_issue_state(uuid,jsonb),public.cp_v7_operating_rule(uuid,text,uuid[],jsonb,text,boolean)
 from public,anon,authenticated;
grant execute on function public.cp_v7_operating_rule(uuid,text,uuid[],jsonb,text,boolean) to authenticated;
commit;
