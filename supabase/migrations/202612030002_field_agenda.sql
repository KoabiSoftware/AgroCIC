update public.account_modalities set parcel_limit=5 where code='premium' and parcel_limit is null;

create table public.field_rules (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null check (rule_key ~ '^[a-z0-9-]{2,80}$'),
  version integer not null check (version > 0),
  stage text not null check (stage in ('nursery','growing','productive','harvest')),
  event text not null check (event in ('transplant','preflower','fertilization','observation')),
  symptom text check (symptom in ('spots','yellowing','insects','low_vigor','other')),
  mode text check (mode in ('organic','chemical')),
  offset_days integer not null check (offset_days between 0 and 730),
  work_time time,
  title text not null check (length(btrim(title)) between 1 and 160),
  category text not null check (category in ('observation','fertilization','maintenance','harvest','other')),
  explanation text not null check (length(btrim(explanation)) between 1 and 3000),
  steps text[] not null check (cardinality(steps) between 1 and 20),
  tip text check (length(tip) <= 1000),
  requires_rule_key text check (requires_rule_key <> rule_key),
  review_only boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  superseded_at timestamptz,
  unique(rule_key,version),
  check (event = 'observation' or symptom is null),
  check (category <> 'fertilization' or review_only)
);
create unique index field_rule_current on public.field_rules(rule_key) where approved_at is not null and superseded_at is null;
alter table public.field_rules enable row level security;
revoke all on public.field_rules from public,anon,authenticated;
grant select on public.field_rules to authenticated;
grant insert(rule_key,version,stage,event,symptom,mode,offset_days,work_time,title,category,explanation,steps,tip,requires_rule_key,review_only) on public.field_rules to authenticated;
create policy field_rule_read on public.field_rules for select to authenticated
  using (approved_at is not null or exists(select 1 from public.mvp_staff_permissions p where p.user_id=auth.uid() and p.capability='principal_agronomist'));
create policy field_rule_add on public.field_rules for insert to authenticated with check (
  created_by=auth.uid() and exists(select 1 from public.mvp_staff_permissions p where p.user_id=auth.uid() and p.capability='principal_agronomist')
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='agronomist')
);

create function public.approve_field_rule(p_rule_id uuid) returns public.field_rules
language plpgsql security definer set search_path='' as $$
declare draft public.field_rules;
begin
  if not exists(select 1 from public.mvp_staff_permissions p join public.profiles u on u.id=p.user_id
      where p.user_id=auth.uid() and p.capability='principal_agronomist' and u.role='agronomist') then
    raise exception 'Sólo el agrónomo principal puede aprobar reglas' using errcode='42501';
  end if;
  select * into draft from public.field_rules where id=p_rule_id;
  if not found then raise exception 'Regla no encontrada' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(draft.rule_key,24));
  select * into draft from public.field_rules where id=p_rule_id for update;
  if draft.approved_at is not null then return draft; end if;
  if exists(select 1 from public.field_rules r where r.rule_key=draft.rule_key and r.approved_at is not null and r.version>=draft.version) then
    raise exception 'La versión debe ser posterior a la vigente' using errcode='23514';
  end if;
  if draft.requires_rule_key is not null and not exists(select 1 from public.field_rules r where r.rule_key=draft.requires_rule_key
      and r.stage=draft.stage and r.approved_at is not null and r.superseded_at is null and not r.review_only
      and r.requires_rule_key is null) then
    raise exception 'El requisito debe ser una labor vigente e independiente de la misma etapa' using errcode='23514';
  end if;
  update public.field_rules set superseded_at=now() where rule_key=draft.rule_key and approved_at is not null and superseded_at is null;
  update public.field_rules set approved_by=auth.uid(),approved_at=now() where id=p_rule_id returning * into draft;
  return draft;
end;
$$;
revoke all on function public.approve_field_rule(uuid) from public,anon;
grant execute on function public.approve_field_rule(uuid) to authenticated;

alter table public.tasks add column field_rule_id uuid references public.field_rules(id),
  add column field_event_key text, add column field_obsolete boolean not null default false;
create unique index field_task_event on public.tasks(crop_id,field_rule_id,field_event_key);
create function private.protect_field_task() returns trigger language plpgsql set search_path='' as $$
begin
  if old.field_rule_id is not null and (new.title,new.category,new.notes,new.due_at) is distinct from (old.title,old.category,old.notes,old.due_at) then
    raise exception 'La fecha y los datos de esta labor proceden de una regla aprobada' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger protect_field_task before update of title,category,notes,due_at on public.tasks
  for each row execute function private.protect_field_task();
create table public.field_review_cases (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  rule_id uuid not null references public.field_rules(id),
  event_key text not null, reason text not null,
  source_report_id uuid references public.reports(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(crop_id,rule_id,event_key)
);
alter table public.field_review_cases enable row level security;
revoke all on public.field_review_cases from public,anon,authenticated;
grant select on public.field_review_cases to authenticated;
create policy field_cases_read on public.field_review_cases for select to authenticated
  using(private.can_read_crop(crop_id));

create function public.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; actual public.activities; event_key text; review_case uuid;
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
    if rule.event='observation' then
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
revoke all on function public.evaluate_field_agenda(uuid) from public,anon;
grant execute on function public.evaluate_field_agenda(uuid) to authenticated;

create or replace function private.validate_new_activity() returns trigger
language plpgsql set search_path='' as $$
declare linked public.tasks; rule public.field_rules;
begin
  if new.task_id is not null then
    select * into linked from public.tasks where id=new.task_id and category=new.category;
    if not found then raise exception 'La categoría debe coincidir con la tarea' using errcode='23514'; end if;
    if linked.field_rule_id is not null then
      select * into rule from public.field_rules where id=linked.field_rule_id;
      if linked.field_obsolete or rule.superseded_at is not null or not exists(select 1 from public.crops where id=new.crop_id and stage=rule.stage) then
        raise exception 'La labor cambió. Consulta la agenda actual' using errcode='23514';
      end if;
      if (new.performed_at at time zone 'America/Lima')::date < (linked.due_at at time zone 'America/Lima')::date then
        raise exception 'La labor aún no está disponible' using errcode='23514';
      end if;
      if rule.requires_rule_key is not null and not exists (select 1 from public.tasks t join public.field_rules r on r.id=t.field_rule_id
        where t.crop_id=new.crop_id and t.status='completed' and r.rule_key=rule.requires_rule_key and r.stage=rule.stage and t.due_at<=linked.due_at) then
        raise exception 'Primero completa la labor anterior' using errcode='23514';
      end if;
    end if;
  end if;
  if new.category='fertilization' and new.status<>'skipped' then
    if coalesce(new.details->'capture_incomplete','false'::jsonb) <> 'true'::jsonb and (
        nullif(btrim(new.details->>'product'),'') is null or new.details->>'quantity' is null or new.details->>'unit' is null) then
      raise exception 'Registra producto, cantidad y unidad o indica qué desconoces' using errcode='23514';
    end if;
    if (new.details->>'product' is not null and jsonb_typeof(new.details->'product') <> 'string')
      or (new.details->>'quantity' is not null and (jsonb_typeof(new.details->'quantity') <> 'number' or (new.details->>'quantity')::numeric<=0))
      or (new.details->>'unit' is not null and new.details->>'unit' not in ('kg','g','L','mL','g/planta'))
      or (new.details->>'plants_treated' is not null and (jsonb_typeof(new.details->'plants_treated') <> 'number' or new.details->>'plants_treated' !~ '^[1-9][0-9]*$'))
      or (new.details->>'hectares_treated' is not null and (jsonb_typeof(new.details->'hectares_treated') <> 'number' or (new.details->>'hectares_treated')::numeric<=0)) then
      raise exception 'Revisa las unidades y cantidades de la aplicación' using errcode='23514';
    end if;
  end if;
  if new.details ? 'expense' then
    if jsonb_typeof(new.details->'expense') is distinct from 'number' or coalesce(new.details->>'currency','') !~ '^[A-Z]{3}$' then
      raise exception 'Registra gasto y moneda válidos' using errcode='23514';
    end if;
    if (new.details->>'expense')::numeric < 0 then raise exception 'Gasto inválido' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;
