alter table public.field_rules
  add column observation_conditions jsonb not null default '{}',
  add column materials text[] not null default '{}',
  add column warnings text[] not null default '{}',
  add column result_keys text[] not null default '{}',
  add constraint field_rule_observation_conditions check (
    jsonb_typeof(observation_conditions)='object' and
    (observation_conditions='{}' or event='observation') and
    (observation_conditions - array['soil_condition','rain','vigor','leaf_color','apparent_health','incident_type'])='{}'
  ),
  add constraint field_rule_guide_size check (cardinality(materials)<=20 and cardinality(warnings)<=20 and cardinality(result_keys)<=20),
  add constraint field_rule_result_scope check (cardinality(result_keys)=0 or event='plan_calculated');
grant insert(observation_conditions,materials,warnings,result_keys) on public.field_rules to authenticated;

create function public.actionable_task_reminders(p_from timestamptz)
returns table(id uuid,crop_id uuid,title text,due_at timestamptz) language sql stable security invoker set search_path='' as $$
  select t.id,t.crop_id,t.title,t.due_at from public.tasks t
  join public.crops c on c.id=t.crop_id
  left join public.field_rules r on r.id=t.field_rule_id
  where t.owner_id=auth.uid() and c.archived_at is null and not t.field_obsolete
    and t.status='pending' and t.due_at>=p_from
    and (r.requires_rule_key is null or exists (
      select 1 from public.tasks previous join public.field_rules prerequisite on prerequisite.id=previous.field_rule_id
      where previous.crop_id=t.crop_id and previous.status='completed' and previous.due_at<=t.due_at
        and prerequisite.rule_key=r.requires_rule_key and prerequisite.stage=r.stage
    ))
  order by t.due_at,t.id limit 100;
$$;
revoke all on function public.actionable_task_reminders(timestamptz) from public,anon;
grant execute on function public.actionable_task_reminders(timestamptz) to authenticated;

create function private.validate_daily_observation() returns trigger language plpgsql set search_path='' as $$
declare data jsonb:=new.details; item text; allowed jsonb;
begin
  for item,allowed in select key,value from jsonb_each('{"rain":["yes","no"],"vigor":["low","medium","high"],"leaf_color":["yellowish","light_green","dark_green"],"apparent_health":["poor","fair","good"],"incident_type":["waterlogging","standing_water","physical_damage","frost","strong_wind","other"]}') loop
    if data ? item and not allowed @> jsonb_build_array(data->item) then
      raise exception 'Selecciona un valor válido para %.',item using errcode='23514';
    end if;
  end loop;
  if data ?| array['rain','rain_duration_minutes','rain_duration_over_minutes'] and new.kind<>'plot'
      or data ?| array['vigor','leaf_color','apparent_health'] and new.kind<>'crop'
      or data ?| array['incident_type','incident_description'] and new.kind<>'incident' then
    raise exception 'Los datos deben corresponder al tipo de observación.' using errcode='23514';
  end if;
  if data->>'rain'='yes' and (data ? 'rain_duration_minutes')=(data ? 'rain_duration_over_minutes')
      or data ?| array['rain_duration_minutes','rain_duration_over_minutes'] and data->>'rain' is distinct from 'yes' then
    raise exception 'Indica una duración cuando registres lluvia.' using errcode='23514';
  end if;
  if data ? 'rain_duration_minutes' and (jsonb_typeof(data->'rain_duration_minutes')<>'number' or
      case when data->>'rain_duration_minutes' ~ '^[0-9]{1,4}$' then (data->>'rain_duration_minutes')::integer not between 1 and 1440 else true end) then
    raise exception 'Indica la duración en un número válido de minutos.' using errcode='23514';
  end if;
  if data ? 'rain_duration_over_minutes' and data->'rain_duration_over_minutes'<>'120'::jsonb then
    raise exception 'Indica si la lluvia duró más de dos horas.' using errcode='23514';
  end if;
  if data->>'incident_type'='other' and (jsonb_typeof(data->'incident_description') is distinct from 'string' or
      coalesce(length(trim(data->>'incident_description')),0) not between 1 and 300) then
    raise exception 'Describe la incidencia observada.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger validate_daily_observation before insert or update of kind,details on public.reports
for each row execute function private.validate_daily_observation();

create function private.check_field_result_keys() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if cardinality(new.result_keys)>0 and exists (
    select 1 from unnest(new.result_keys) as requested(key)
    where not exists(select 1 from public.agronomic_formula_versions m
      cross join lateral jsonb_array_elements(m.managed_definition->'operations') op
      where m.id=new.method_version_id and op->>'key'=requested.key and op->'output'='true'::jsonb)
  ) then
    raise exception 'Las cantidades de la labor deben corresponder a resultados del método seleccionado.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger check_field_result_keys before insert on public.field_rules for each row execute function private.check_field_result_keys();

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
      select * into observation from public.reports r where r.crop_id=p_crop_id and (r.kind in ('crop','incident') or (r.kind='plot' and rule.observation_conditions ?| array['rain','soil_condition']))
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.details @> rule.observation_conditions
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
