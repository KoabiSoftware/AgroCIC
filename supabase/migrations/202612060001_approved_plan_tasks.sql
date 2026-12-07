-- Existing review-only fertilizer rules keep that behavior. Automatic rules are version-bound.
alter table public.field_rules add column method_version_id uuid references public.agronomic_formula_versions;
alter table public.field_rules drop constraint field_rules_event_check, drop constraint field_rules_check2;
alter table public.field_rules add constraint field_rules_event_check
  check(event in ('transplant','preflower','fertilization','observation','plan_calculated')),
  add constraint field_rules_method_scope check(
    (event='plan_calculated' and category='fertilization' and method_version_id is not null and mode is not null)
    or (event<>'plan_calculated' and method_version_id is null and (category<>'fertilization' or review_only))
  );
grant insert(method_version_id) on public.field_rules to authenticated;

create function private.validate_field_method_scope() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.method_version_id is not null and (tg_op='INSERT' or new.approved_at is distinct from old.approved_at) and not exists(
    select 1 from public.agronomic_formula_versions m
    where m.id=new.method_version_id and m.status='approved' and m.superseded_at is null and m.modality=new.mode
      and m.managed_definition is not null and (coalesce(jsonb_array_length(m.managed_definition->'stages'),0)=0
        or m.managed_definition->'stages' ? new.stage)
  ) then
    raise exception 'La regla requiere un método publicado vigente para su etapa y modalidad' using errcode='23514';
  end if;
  return new;
end $$;
create trigger validate_field_method_scope before insert or update on public.field_rules
  for each row execute function private.validate_field_method_scope();

create function private.current_own_field_plan(p_crop_id uuid,p_method_id uuid)
returns public.agronomic_calculations language sql stable security definer set search_path='' as $$
  select run.* from public.agronomic_calculations run
  join public.crops crop on crop.id=run.crop_id
  join public.agronomic_formula_versions method on method.id=run.formula_version_id
  join public.soil_analyses sample on sample.crop_id=crop.id and sample.owner_id=crop.owner_id
    and sample.id::text=run.input_snapshot->'source'->>'id'
  where run.crop_id=p_crop_id and run.formula_version_id=p_method_id and run.status='calculated'
    and run.id=(select latest.id from public.agronomic_calculations latest where latest.crop_id=p_crop_id
      and latest.status='calculated' order by latest.created_at desc,latest.id desc limit 1)
    and crop.archived_at is null and method.crop_type_id=crop.crop_type_id
    and method.status='approved' and method.superseded_at is null
    and sample.review_status='validated' and sample.revision::text=run.input_snapshot->'source'->>'revision'
    and run.input_snapshot->'source'->>'type'='own'
    and run.plan_revision=(select v.revision from public.plans p
      join lateral (select pv.revision from public.plan_versions pv where pv.plan_id=p.id order by pv.revision desc limit 1) v on true
      where p.crop_id=p_crop_id order by p.updated_at desc,p.id limit 1)
    and not exists(select 1 from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'
      and a.status in ('completed','partial','skipped') and a.created_at>run.created_at)
  order by run.created_at desc,run.id desc limit 1;
$$;
revoke all on function private.current_own_field_plan(uuid,uuid) from public,anon,authenticated;

create or replace function private.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; actual public.activities; calculated public.agronomic_calculations; event_key text; review_case uuid;
  missing jsonb:='[]'::jsonb; sources jsonb:='[]'::jsonb;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into parcel from public.crops where id=p_crop_id for update;
  select details into profile from public.plans where crop_id=p_crop_id order by updated_at desc,id limit 1;
  profile=coalesce(profile,'{}'::jsonb);
  if parcel.stage='unknown' then missing=missing || jsonb_build_array('Confirma la etapa del cafetal.'); end if;
  for rule in select * from public.field_rules r where r.stage=parcel.stage and r.approved_at is not null and r.superseded_at is null loop
    event_on=null; event_key=null; observation=null; actual=null;
    if rule.mode is not null and nullif(profile->>'fertilization_mode','') is null then
      missing=missing || jsonb_build_array('Completa la modalidad de fertilización.'); continue;
    elsif rule.mode is not null and rule.mode is distinct from profile->>'fertilization_mode' then
      continue;
    end if;
    if rule.event='plan_calculated' then
      select * into calculated from private.current_own_field_plan(p_crop_id,rule.method_version_id);
      if calculated.id is null then continue; end if;
      event_on=(calculated.created_at at time zone 'America/Lima')::date;
      event_key=calculated.id::text;
    elsif rule.event='observation' then
      select * into observation from public.reports r where r.crop_id=p_crop_id and r.kind in ('crop','incident')
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=observation.id::text;
    elsif rule.event='fertilization' then
      select * into actual from public.activities a where a.crop_id=p_crop_id and a.category='fertilization' and a.status<>'skipped'
        order by a.performed_at desc,a.id limit 1;
      event_on=(actual.performed_at at time zone 'America/Lima')::date;
      if actual.id is null then
        begin event_on=nullif(profile->>'last_application','')::date; exception when invalid_datetime_format or datetime_field_overflow then event_on=null; end;
      end if;
      event_key=coalesce(actual.id::text,event_on::text);
    else
      begin
        event_on=nullif(profile->>(case when rule.event='transplant' then 'transplanted_on' else 'last_preflowering_on' end),'')::date;
      exception when invalid_datetime_format or datetime_field_overflow then event_on=null;
      end;
      event_key=event_on::text;
    end if;
    if event_on is null then
      if rule.event<>'observation' then missing=missing || jsonb_build_array(case rule.event when 'transplant' then 'Completa la fecha de trasplante.' when 'preflower' then 'Completa la fecha de prefloración.' else 'Completa la fecha de la última fertilización.' end); end if;
      continue;
    end if;
    if rule.review_only or (rule.event='fertilization' and actual.details->'capture_incomplete'='true'::jsonb) then
      review_case=null;
      insert into public.field_review_cases(crop_id,rule_id,event_key,reason,source_report_id)
      values(p_crop_id,rule.id,event_key,rule.explanation,observation.id) on conflict do nothing returning id into review_case;
      if review_case is not null then
        insert into public.notifications(user_id,title,body,target_type,target_id)
        select a.agronomist_id,'Labor por revisar',rule.title,'task',review_case from public.assignments a
          join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and coalesce((p.notification_preferences->>'reviews')::boolean,true);
      end if;
      continue;
    end if;
    sources=sources || jsonb_build_array(jsonb_build_object('rule',rule.id,'event',event_key));
    if exists (select 1 from public.tasks t join public.field_rules previous on previous.id=t.field_rule_id
        where t.crop_id=p_crop_id and previous.rule_key=rule.rule_key and t.field_event_key=event_key and t.status in ('completed','skipped')) then continue; end if;
    insert into public.tasks(crop_id,owner_id,category,title,notes,due_at,field_rule_id,field_event_key)
    values(p_crop_id,parcel.owner_id,rule.category,rule.title,rule.explanation,
      ((event_on+rule.offset_days) + coalesce(rule.work_time,time '00:00')) at time zone 'America/Lima',rule.id,event_key)
      on conflict(crop_id,field_rule_id,field_event_key) do update set field_obsolete=false where public.tasks.field_obsolete;
  end loop;
  update public.tasks t set field_obsolete=true where t.crop_id=p_crop_id and t.field_rule_id is not null and t.status in ('pending','partial')
    and not t.field_obsolete and not sources @> jsonb_build_array(jsonb_build_object('rule',t.field_rule_id,'event',t.field_event_key));
  return jsonb_build_object('missing',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from jsonb_array_elements(missing) item),
    'review_count',(select count(*) from public.field_review_cases where crop_id=p_crop_id));
end;
$$;

create or replace function public.evaluate_field_agenda(p_crop_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare evaluation jsonb; routine_evaluated boolean;
begin
  evaluation := private.evaluate_field_agenda(p_crop_id);
  select exists (
    select 1 from public.crops c
    join public.field_rules r on r.stage=c.stage and r.approved_at is not null and r.superseded_at is null and not r.review_only
    left join lateral (
      select p.details->>'fertilization_mode' as mode from public.plans p
      where p.crop_id=c.id order by p.updated_at desc,p.id limit 1
    ) plan on true
    where c.id=p_crop_id and (r.mode is null or r.mode=plan.mode)
      and (r.event<>'plan_calculated' or (private.current_own_field_plan(p_crop_id,r.method_version_id)).id is not null)
  ) into routine_evaluated;
  return evaluation || jsonb_build_object('routine_evaluated',routine_evaluated and jsonb_array_length(evaluation->'missing')=0);
end;
$$;
