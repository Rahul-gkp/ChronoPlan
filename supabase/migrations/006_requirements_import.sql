begin;
create or replace function public.cp_import_requirements(o uuid,records jsonb) returns int
language plpgsql security definer set search_path=public,pg_temp as $$
declare rec jsonb;bid uuid; sid uuid; req uuid; bids uuid[]; num int:=0;
begin
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 if jsonb_typeof(records) is distinct from 'array' or jsonb_array_length(records)>10000 then raise exception 'Invalid requirement import';end if;
 for rec in select value from jsonb_array_elements(records) loop
  if jsonb_typeof(rec->'batch_ids') is distinct from 'array' then raise exception 'Requirement batch_ids array is required';end if;
  select array_agg(x.value::uuid order by x.value::uuid) into bids from jsonb_array_elements_text(rec->'batch_ids') x;
  if coalesce(cardinality(bids),0)<1 or (select count(distinct x) from unnest(bids) x)<>cardinality(bids) then raise exception 'Requirement must have distinct batches';end if;
  bid:=(rec->>'branch_id')::uuid;sid:=(rec->>'subject_id')::uuid;
  if not exists(select 1 from branches where organization_id=o and id=bid and active) or not exists(select 1 from subjects where organization_id=o and id=sid and active) then raise exception 'Invalid branch or subject';end if;
  if exists(select 1 from unnest(bids) a where not exists(
   select 1 from batches b join batch_subjects bs on bs.organization_id=o and bs.batch_id=b.id and bs.subject_id=sid
   where b.organization_id=o and b.id=a and b.branch_id=bid and b.active)) then raise exception 'Every batch must be active, at the selected branch, and have the subject assigned';end if;
  if exists(select 1 from batch_lecture_requirements r where r.organization_id=o and r.branch_id=bid and r.subject_id=sid
    and (select array_agg(b.batch_id order by b.batch_id) from requirement_batches b where b.organization_id=o and b.requirement_id=r.id)=bids) then raise exception 'Matching lecture requirement already exists; edit the existing requirement';end if;
  req:=coalesce((rec->>'id')::uuid,gen_random_uuid());
  insert into batch_lecture_requirements(id,organization_id,branch_id,subject_id,count,duration_minutes,priority)
  values(req,o,bid,sid,(rec->>'count')::int,(rec->>'duration_minutes')::int,coalesce((rec->>'priority')::int,1));
  insert into requirement_batches select o,req,x from unnest(bids) x;
  num:=num+1;
 end loop;
 insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'requirements_imported',jsonb_build_object('count',num));
 return num;
end$$;
revoke all on function public.cp_import_requirements(uuid,jsonb) from public,anon;
grant execute on function public.cp_import_requirements(uuid,jsonb) to authenticated;
commit;
