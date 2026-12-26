-- Explicit, manager-confirmed, additive subject assignments from the manual
-- editor. Existing teacher/batch/room eligibility validation is unchanged.
begin;
create function public.cp_v8_assign_batch_subject(o uuid,br uuid,s uuid,batch_ids uuid[])
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare missing uuid[];created int;
begin
 if auth.uid() is null or not cp_manager(o) then raise exception 'Forbidden';end if;
 if batch_ids is null or cardinality(batch_ids)<1 or cardinality(batch_ids)>100
  or array_position(batch_ids,null) is not null
  or (select count(distinct x) from unnest(batch_ids) x)<>cardinality(batch_ids)
 then raise exception 'Confirm a distinct active batch list (1–100 batches)';end if;
 perform cp_lock_org(o);
 if not cp_manager(o) then raise exception 'Forbidden';end if;
 if not exists(select 1 from branches where organization_id=o and id=br and active) then raise exception 'Choose an active branch';end if;
 if not exists(select 1 from subjects where organization_id=o and id=s and active) then raise exception 'Choose an active subject';end if;
 if (select count(*) from batches b where b.organization_id=o and b.id=any(batch_ids) and b.active and b.branch_id=br)<>cardinality(batch_ids)
 then raise exception 'All selected batches must be active and in the chosen branch';end if;
 -- Never broaden scope, infer a subject, or remove any existing association.
 select coalesce(array_agg(b order by b),'{}'::uuid[]) into missing from unnest(batch_ids) b
 where not exists(select 1 from batch_subjects x where x.organization_id=o and x.batch_id=b and x.subject_id=s);
 insert into batch_subjects(organization_id,batch_id,subject_id) select o,b,s from unnest(missing) b
 on conflict(organization_id,batch_id,subject_id) do nothing;
 get diagnostics created=row_count;
 if created>0 then insert into audit_logs(organization_id,actor,action,details) values(o,auth.uid(),'batch_subjects_confirmed',
  jsonb_build_object('branchId',br,'subjectId',s,'batchIds',missing,'source','manual_session_editor'));end if;
 return jsonb_build_object('added',created,'requested',cardinality(batch_ids));
end$$;
revoke all on function public.cp_v8_assign_batch_subject(uuid,uuid,uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.cp_v8_assign_batch_subject(uuid,uuid,uuid,uuid[]) to authenticated;
commit;
