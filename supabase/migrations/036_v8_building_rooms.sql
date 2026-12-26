-- V8: organisation-owned classroom directory with branch/building names.
-- Do not create, relabel, move, archive or assume capacity for existing rooms.
begin;
alter table public.classrooms add column building_name text not null default '';
alter table public.classrooms add constraint cp_room_building_name check
 (char_length(building_name)<=80 and building_name=btrim(building_name));

-- Existing rows (including legacy zero-capacity rooms) are not rewritten.
-- A room becomes schedulable only after a real positive capacity is entered.
-- Do not move a historical room's branch: archive it and add a new identity.
create function public.cp_v8_room_guard() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 new.building_name:=btrim(coalesce(new.building_name,''));
 if new.active and new.capacity<=0 then
  raise exception 'Enter verified positive seating capacity before activating a classroom';
 end if;
 if tg_op='UPDATE' and new.branch_id<>old.branch_id and (
  exists(select 1 from schedule_entry_rooms x where x.organization_id=old.organization_id and x.room_id=old.id)
  or exists(select 1 from academic_events x where x.organization_id=old.organization_id and x.room_id=old.id)
 ) then raise exception 'Referenced classroom cannot change branch; archive it and create a replacement in the correct branch'; end if;
 -- Enforce normalized unique codes for all new/changed identities, without
 -- rewriting pre-existing legacy case/whitespace duplicates.
 if tg_op='INSERT' or new.branch_id<>old.branch_id or new.code<>old.code then
  if length(btrim(new.code))=0 then raise exception 'Classroom code is required'; end if;
  if exists(select 1 from classrooms r where r.organization_id=new.organization_id and r.branch_id=new.branch_id and r.id<>new.id
  and regexp_replace(lower(r.code),'[[:space:]]+','','g')=regexp_replace(lower(new.code),'[[:space:]]+','','g'))
  then raise exception 'Classroom code already exists in this branch'; end if;
 end if;
 return new;
end$$;
create trigger cp_v8_room_guard before insert or update on public.classrooms
for each row execute function public.cp_v8_room_guard();

-- Scope and compare a server-generated preview. Same tenant lock as timetable
-- editing and other master writes. Existing room codes or same-building room
-- names are retained, including archived entries. Unassigned legacy rooms
-- with the same name are shown as existing rather than duplicated.
create function public.cp_v8_room_setup(o uuid,br uuid,building text,name_prefix text,code_prefix text,
 first_number int,last_number int,seats int,apply boolean,expected text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare plan jsonb; fingerprint text; created int:=0; existing_count int;
begin
 if auth.uid() is null or not cp_manager(o) then raise exception 'Forbidden'; end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden'; end if;
 if not exists(select 1 from branches where organization_id=o and id=br and active) then raise exception 'Choose an active branch'; end if;
 if building is null or btrim(building)='' or char_length(btrim(building))>80 then raise exception 'Enter a building name (1–80 characters)'; end if;
 if name_prefix is null or btrim(name_prefix)='' or char_length(name_prefix)>80 then raise exception 'Room name prefix is required (up to 80 characters)'; end if;
 if code_prefix is null or char_length(code_prefix)>50 then raise exception 'Room code prefix may have up to 50 characters'; end if;
 if first_number is null or last_number is null or first_number<1 or last_number>9999 or last_number<first_number or last_number-first_number>=100 then raise exception 'Choose a range of 1–100 rooms (numbers 1–9999)';end if;
 if seats is not null and (seats<=0 or seats>100000) then raise exception 'Enter verified positive seating capacity or leave it blank';end if;
 if apply is null then raise exception 'Specify preview or apply';end if;
 building:=btrim(building);
 select jsonb_agg(jsonb_build_object('number',n,'name',nm,'code',cd,'buildingName',building,
 'capacity',coalesce(seats,0),'active',seats is not null,'existing',hits) order by n)
 into plan from (
  select n,btrim(name_prefix)||' '||n as nm,btrim(code_prefix)||n as cd
  from generate_series(first_number,last_number) n
 ) generated
 cross join lateral (
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'code',r.code,'buildingName',r.building_name,'capacity',r.capacity,'active',r.active)
   order by r.id),'[]'::jsonb) hits from classrooms r where r.organization_id=o and r.branch_id=br
   and (regexp_replace(lower(r.code),'[[:space:]]+','','g')=regexp_replace(lower(cd),'[[:space:]]+','','g')
    or (lower(btrim(r.name))=lower(nm) and (r.building_name='' or lower(r.building_name)=lower(building))))
 ) matched;
 fingerprint:=md5(jsonb_build_object('organization',o,'branch',br,'rooms',plan)::text);
 select count(*) into existing_count from jsonb_array_elements(plan) item where jsonb_array_length(item->'existing')>0;
 if apply then
  if expected is distinct from fingerprint then raise exception 'Classroom preview changed; preview again before creating';end if;
  insert into classrooms(organization_id,branch_id,building_name,name,code,capacity,active)
  select o,br,building,item->>'name',item->>'code',(item->>'capacity')::int,(item->>'active')::boolean
   from jsonb_array_elements(plan) item where jsonb_array_length(item->'existing')=0;
  get diagnostics created=row_count;
  if created>0 then
   insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'rooms_bulk_created',
    jsonb_build_object('branch',br,'building',building,'first',first_number,'last',last_number,'created',created,'existingRetained',existing_count,'active',seats is not null));
  end if;
 end if;
 return jsonb_build_object('fingerprint',fingerprint,'rooms',plan,'wouldCreate',jsonb_array_length(plan)-existing_count,'existingRetained',existing_count,'created',created);
end$$;

-- Guard turning on organisation-wide room enforcement: no guessed capacities
-- or zero-strength batches; each active batch and combined lecture requirement
-- must fit at least one room in its own branch. The scheduler still performs
-- time, maintenance, capacity, overlap and current master validation per entry.
create function public.cp_v8_room_policy_ready(o uuid) returns void
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from batches b join branches br on br.organization_id=o and br.id=b.branch_id and br.active
  where b.organization_id=o and b.active)
 then raise exception 'Create active batches and classrooms before requiring room allocation';end if;
 if exists(select 1 from classrooms r where r.organization_id=o and r.active and r.capacity<=0)
 then raise exception 'Verify capacity or archive every active classroom with unknown capacity';end if;
 if exists(select 1 from batches b join branches br on br.organization_id=o and br.id=b.branch_id and br.active
  where b.organization_id=o and b.active and (b.strength<=0 or not exists(select 1 from classrooms r
   where r.organization_id=o and r.branch_id=b.branch_id and r.active and r.capacity>0 and r.capacity>=b.strength)))
 then raise exception 'Verify active batch sizes and provide a classroom that fits each batch at its branch';end if;
 if exists(
  select 1 from batch_lecture_requirements r join branches br on br.organization_id=o and br.id=r.branch_id and br.active
   join requirement_batches link on link.organization_id=o and link.requirement_id=r.id
   left join batches b on b.organization_id=o and b.id=link.batch_id and b.active and b.branch_id=r.branch_id
   where r.organization_id=o and r.count>0
   group by r.id,r.branch_id
   having count(*)>1 and (count(b.id)<>count(*) or min(b.strength)<=0 or sum(b.strength)>
     coalesce((select max(c.capacity)::bigint from classrooms c where c.organization_id=o and c.branch_id=r.branch_id and c.active and c.capacity>0),0))
 )
 then raise exception 'Check combined-lecture batch sizes and provide a classroom that fits each group';end if;
end$$;
create function public.cp_v8_room_policy_guard() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.rooms_required and (tg_op='INSERT' or not old.rooms_required) then
  perform cp_v8_room_policy_ready(new.organization_id);
 end if;
 return new;
end$$;
create trigger cp_v8_room_policy_guard before insert or update of rooms_required on public.organization_settings
 for each row execute function public.cp_v8_room_policy_guard();

revoke all on function public.cp_v8_room_guard(),public.cp_v8_room_policy_ready(uuid),public.cp_v8_room_policy_guard(),
 public.cp_v8_room_setup(uuid,uuid,text,text,text,int,int,int,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.cp_v8_room_setup(uuid,uuid,text,text,text,int,int,int,boolean,text) to authenticated;

-- New publications include building labels only; stored old snapshots are untouched.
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
   'roomNames',coalesce((select jsonb_agg(case when r.building_name='' then r.name else r.name||' · '||r.building_name end order by r.building_name,r.name,r.id) from schedule_entry_rooms a join classrooms r on r.id=a.room_id and r.organization_id=new.organization_id where a.organization_id=new.organization_id and a.entry_id=e.id),'[]'::jsonb),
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

-- Preserve room building names in the explicit academic archive allowlist.
create or replace function public.cp_v7_backup_payload(o uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare j jsonb; master jsonb; versions jsonb; orgname text; tz text;
begin
 select name into orgname from organizations where id=o;
 select timezone into tz from organization_settings where organization_id=o;
 -- Avoid constructing arbitrarily large history arrays before the exact byte
 -- guard. Large installations must use the ordinary project backup workflow.
 if (select count(*) from schedule_versions where organization_id=o)>3000
    or (select count(*) from schedule_entries where organization_id=o)>50000 then
  raise exception 'Academic archive is too large; use a private project-level database backup instead';
 end if;
 -- Explicit allowlisted academic fields. Do not copy contact details, member
 -- accounts, Auth IDs, invite/public tokens, push devices, logs or secrets.
 master:=jsonb_build_object(
 'settings', (select jsonb_build_object('timezone',timezone,'roomsRequired',rooms_required) from organization_settings where organization_id=o),
 'branches', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'open',open,'close',close) order by id),'[]') from branches where organization_id=o),
 'subjects', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active) order by id),'[]') from subjects where organization_id=o),
 'courses', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active) order by id),'[]') from courses where organization_id=o),
 'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'weeklyOffs',weekly_offs,'maxDailyLectures',max_daily_lectures,'maxWeeklyLectures',max_weekly_lectures,'maxDailyMinutes',max_daily_minutes,'maxConsecutive',max_consecutive,'minBreakMinutes',min_break_minutes,'substituteEligible',substitute_eligible) order by id),'[]') from teachers where organization_id=o),
 'batches', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'branchId',branch_id,'courseId',course_id,'strength',strength,'operatingDays',operating_days,'maxDailyClasses',max_daily_classes) order by id),'[]') from batches where organization_id=o),
 'rooms', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'active',active,'branchId',branch_id,'buildingName',building_name,'capacity',capacity,'equipment',equipment) order by id),'[]') from classrooms where organization_id=o),
 'slots',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'branchId',branch_id,'label',label,'startTime',start_time,'endTime',end_time,'days',days) order by id),'[]') from time_slots where organization_id=o),
 'sessionTypes',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'color',color,'teacherRequired',teacher_required,'roomRequired',room_required,'batchRequired',batch_required,'blocksResources',blocks_resources,'countsWorkload',counts_workload,'studentVisible',student_visible) order by id),'[]') from session_types where organization_id=o),
 'travel',(select coalesce(jsonb_agg(jsonb_build_object('fromBranchId',from_branch_id,'toBranchId',to_branch_id,'minutes',minutes) order by from_branch_id,to_branch_id),'[]') from branch_travel_times where organization_id=o),
 'requirements',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'branchId',branch_id,'subjectId',subject_id,'count',count,'durationMinutes',duration_minutes,'priority',priority) order by id),'[]') from batch_lecture_requirements where organization_id=o),
 'teacherSubjects',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'subjectId',subject_id) order by teacher_id,subject_id),'[]') from teacher_subjects where organization_id=o),
 'teacherBatches',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'batchId',batch_id) order by teacher_id,batch_id),'[]') from teacher_batches where organization_id=o),
 'teacherBranches',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'branchId',branch_id) order by teacher_id,branch_id),'[]') from teacher_branches where organization_id=o),
 'teacherAliases',(select coalesce(jsonb_agg(jsonb_build_object('teacherId',teacher_id,'alias',alias) order by teacher_id,alias),'[]') from teacher_aliases where organization_id=o),
 'batchSubjects',(select coalesce(jsonb_agg(jsonb_build_object('batchId',batch_id,'subjectId',subject_id) order by batch_id,subject_id),'[]') from batch_subjects where organization_id=o),
 'requirementBatches',(select coalesce(jsonb_agg(jsonb_build_object('requirementId',requirement_id,'batchId',batch_id) order by requirement_id,batch_id),'[]') from requirement_batches where organization_id=o),
 'availability',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'teacherId',teacher_id,'branchId',branch_id,'start',starts_at,'end',ends_at,'state',state) order by id),'[]') from teacher_availability where organization_id=o),
 'academicEvents',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'category',category,'start',starts_at,'end',ends_at,'branchId',branch_id,'teacherId',teacher_id,'batchId',batch_id,'roomId',room_id,'blocksScheduling',blocks_scheduling) order by id),'[]') from academic_events where organization_id=o)
 );
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'weekStart',v.week_start,'state',v.state,'revision',v.revision,'entries',cp_snapshot_entries(o,v.id)) order by v.week_start desc,v.created_at desc,v.id),'[]') into versions from schedule_versions v where v.organization_id=o;
 j:=jsonb_build_object('format','chronoplan-academic-backup','schemaVersion',1,'createdAt',now(),'organizationId',o,
  'organizationName',orgname,'timezone',tz,'master',master,'versions',versions);
 if octet_length(j::text)>20000000 then raise exception 'Archive exceeds 20 MB; use a private project-level database backup instead';end if;
 return j;
end$$;


commit;
