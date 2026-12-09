create function private.can_manage_field_guides() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles
    where id=auth.uid() and account_status='active' and role in ('admin','agronomist'));
$$;
revoke all on function private.can_manage_field_guides() from public,anon;
grant execute on function private.can_manage_field_guides() to authenticated;

create policy staff_manage_field_guides on public.library_entries for all to authenticated
  using (private.can_manage_field_guides()) with check (private.can_manage_field_guides());
alter policy library_storage_manage on storage.objects
  using (bucket_id='agrocic-library' and private.can_manage_field_guides())
  with check (bucket_id='agrocic-library' and private.can_manage_field_guides());

alter policy tasks_insert on public.tasks
  with check(private.is_admin() and owner_id=auth.uid() and private.owns_crop(crop_id) and status='pending');
alter policy tasks_update on public.tasks
  using(private.is_admin() and owner_id=auth.uid() and private.owns_crop(crop_id))
  with check(private.is_admin() and owner_id=auth.uid());

alter table public.field_rules drop constraint field_rule_observation_conditions,
  add column observation_days integer not null default 1,
  add column observation_window_days integer not null default 1,
  add constraint field_rule_observation_conditions check (
    jsonb_typeof(observation_conditions)='object'
    and (observation_conditions='{}' or event='observation')
    and (observation_conditions - array['soil_condition','rain','vigor','leaf_color','apparent_health','incident_type','library_entry_id'])='{}'
    and (not observation_conditions ? 'library_entry_id'
      or coalesce(observation_conditions->>'library_entry_id','') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
  ),
  add constraint field_rule_observation_window check (
    observation_days between 1 and observation_window_days and observation_window_days between 1 and 366
    and (observation_window_days=1 or observation_conditions ? 'library_entry_id')
  );
grant insert(observation_days,observation_window_days) on public.field_rules to authenticated;

create index reports_guide_history on public.reports(crop_id,(details->>'library_entry_id'),observed_at desc)
  where details ? 'library_entry_id';

create function private.validate_report_guide() returns trigger
language plpgsql security definer set search_path='' as $$
declare guide text:=new.details->>'library_entry_id';
begin
  if guide is null or (tg_op='UPDATE' and guide is not distinct from old.details->>'library_entry_id') then return new; end if;
  if new.kind not in ('crop','incident')
    or not exists(select 1 from public.library_entries entry join public.crops crop on crop.id=new.crop_id
        where entry.id::text=guide and entry.category in ('pest','disease','deficiency')
          and (entry.crop_type_id is null or entry.crop_type_id=crop.crop_type_id)) then
    raise exception 'La guía seleccionada no corresponde a esta observación.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger validate_report_guide before insert or update of details on public.reports
  for each row execute function private.validate_report_guide();

create or replace function private.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; guide_id uuid; event_count integer; actual public.activities; calculated public.agronomic_calculations; event_key text; review_case uuid;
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
      guide_id=(rule.observation_conditions->>'library_entry_id')::uuid;
      if guide_id is not null and not exists(
        select 1 from public.library_entries g where g.id=guide_id and g.published and g.reviewed_at is not null
          and g.category in ('pest','disease','deficiency') and (g.crop_type_id is null or g.crop_type_id=parcel.crop_type_id)
      ) then continue; end if;
      select * into observation from public.reports r where r.crop_id=p_crop_id and (r.kind in ('crop','incident') or (r.kind='plot' and rule.observation_conditions ?| array['rain','soil_condition']))
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.details @> rule.observation_conditions
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=case when guide_id is not null and event_on is not null then guide_id::text || ':' || event_on::text else observation.id::text end;
      if guide_id is not null and event_on is not null and rule.observation_days>1 then
        select count(distinct (r.observed_at at time zone 'America/Lima')::date) into event_count
        from public.reports r where r.crop_id=p_crop_id and r.kind in ('crop','incident')
          and r.details ? 'library_entry_id' and r.details->>'library_entry_id'=guide_id::text
          and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
          and r.details @> rule.observation_conditions
          and r.observed_at >= ((event_on-rule.observation_window_days+1)::timestamp at time zone 'America/Lima')
          and r.observed_at<=observation.observed_at;
        if event_count<rule.observation_days then continue; end if;
      end if;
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

create or replace function public.actionable_task_reminders(p_from timestamptz)
returns table(id uuid,crop_id uuid,title text,due_at timestamptz) language sql stable security invoker set search_path='' as $$
  select t.id,t.crop_id,t.title,t.due_at from public.tasks t
  join public.crops c on c.id=t.crop_id
  join public.field_rules r on r.id=t.field_rule_id
  where t.owner_id=auth.uid() and c.archived_at is null and not t.field_obsolete
    and t.status='pending' and t.due_at>=p_from
    and (r.requires_rule_key is null or exists (
      select 1 from public.tasks previous join public.field_rules prerequisite on prerequisite.id=previous.field_rule_id
      where previous.crop_id=t.crop_id and previous.status='completed' and previous.due_at<=t.due_at
        and prerequisite.rule_key=r.requires_rule_key and prerequisite.stage=r.stage
    ))
  order by t.due_at,t.id limit 100;
$$;
