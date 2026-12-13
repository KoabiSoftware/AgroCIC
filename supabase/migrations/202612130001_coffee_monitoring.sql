-- Independent plot and plant reports may describe one event. Use the latest answer to each question.
alter table public.field_rules drop constraint field_rule_observation_window,
 add constraint field_rule_observation_window check (observation_days between 1 and observation_window_days
  and observation_window_days between 1 and 366 and (observation_window_days=1 or event='observation' and observation_conditions <> '{}'));

-- Only institutional samples registered by administration are shared with the principal.
create function private.technical_lead() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from public.mvp_staff_permissions p join public.profiles u on u.id=p.user_id
   where u.id=auth.uid() and u.role='agronomist' and u.account_status='active' and p.capability='principal_agronomist');
$$;
revoke all on function private.technical_lead() from public,anon;
grant execute on function private.technical_lead() to authenticated;
create or replace function private.can_manage_soil(p_crop uuid,p_creator uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select private.is_admin() or (exists(select 1 from public.profiles where id=auth.uid() and role='agronomist' and account_status='active')
   and (case when p_crop is null then p_creator=auth.uid() or (private.technical_lead() and
    exists(select 1 from public.profiles where id=p_creator and role='admin'))
    else private.can_review_crop(p_crop) end));
$$;
create policy principal_institutional_evidence on storage.objects for select to authenticated using (
 bucket_id='agrocic-soil' and private.technical_lead() and exists(select 1 from public.soil_analyses a
  where a.evidence_path=name and a.crop_id is null and a.owner_id is null and a.sample_type='reference')
);

-- Professional archive. Contents and coordinates are never checked into source control.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('agrocic-sources','agrocic-sources',false,10485760,array['application/pdf','application/geo+json','application/json','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create table public.soil_sources(
 sha256 text primary key check(sha256 ~ '^[a-f0-9]{64}$'),
 filename text not null check(length(filename) between 1 and 240),
 object_path text unique not null,
 summary jsonb not null default '{}',
 created_at timestamptz not null default now(),
 created_by uuid default auth.uid() references public.profiles on delete set null
);
alter table public.soil_sources enable row level security;
revoke all on public.soil_sources from public,anon,authenticated;
grant select on public.soil_sources to authenticated;
grant insert(sha256,filename,object_path,summary) on public.soil_sources to authenticated;
grant select,insert on public.soil_sources to service_role;
create policy sources_read on public.soil_sources for select to authenticated using (private.is_admin() or private.technical_lead());
create policy sources_add on public.soil_sources for insert to authenticated with check (
 (private.is_admin() or private.technical_lead()) and object_path=sha256 and created_by=auth.uid()
);
create policy sources_blob_read on storage.objects for select to authenticated using (
 bucket_id='agrocic-sources' and (private.is_admin() or private.technical_lead()));
create policy sources_blob_add on storage.objects for insert to authenticated with check (
 bucket_id='agrocic-sources' and name ~ '^[a-f0-9]{64}$' and (private.is_admin() or private.technical_lead()));

create unique index soil_geo_code on public.soil_analyses(sample_code) where source_row like 'geo:%';
create unique index soil_geo_retry on public.soil_analyses(source_sha256,source_row) where source_row like 'geo:%';

create function public.archive_field_rule(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.field_rules;
begin
 if not private.technical_lead() then raise exception 'Se requiere autorización técnica' using errcode='42501'; end if;
 select * into strict r from public.field_rules where id=p_id;
 perform pg_advisory_xact_lock(hashtextextended(r.rule_key,24));
 select * into strict r from public.field_rules where id=p_id for update;
 if r.approved_at is null then
   delete from public.field_rules where id=p_id;
 elsif r.superseded_at is null then
   if exists(select 1 from public.field_rules where requires_rule_key=r.rule_key and approved_at is not null and superseded_at is null)
   then raise exception 'Retira primero las reglas dependientes' using errcode='22023'; end if;
   update public.field_rules set superseded_at=now() where id=p_id;
   update public.tasks set field_obsolete=true where field_rule_id=p_id and status in ('pending','partial');
 end if;
end $$;
revoke all on function public.archive_field_rule(uuid) from public,anon;
grant execute on function public.archive_field_rule(uuid) to authenticated;

create table public.field_followups (
 task_id uuid primary key references public.tasks on delete cascade,
 outcome text not null check(outcome in ('better','same','worse')),
 created_at timestamptz not null default now()
);
alter table public.field_followups enable row level security;
revoke all on public.field_followups from public,anon,authenticated;
grant select,insert(task_id,outcome) on public.field_followups to authenticated;
create policy followup_read on public.field_followups for select to authenticated using (
 exists(select 1 from public.tasks t where t.id=task_id));
create policy followup_create on public.field_followups for insert to authenticated with check (
 exists(select 1 from public.tasks t where t.id=task_id and t.status='completed' and t.field_rule_id is not null and t.owner_id=auth.uid()));
create function private.followup_review() returns trigger language plpgsql security definer set search_path='' as $$
declare job public.tasks;
begin
 if new.outcome='better' then return new; end if;
 select * into strict job from public.tasks where id=new.task_id;
 insert into public.field_review_cases(crop_id,rule_id,event_key,reason)
 values(job.crop_id,job.field_rule_id,'followup:'||job.id, case new.outcome when 'worse' then 'Empeoró' else 'Sigue igual' end||' después de '||job.title)
 on conflict do nothing;
 return new;
end $$;
create trigger field_followup_review after insert on public.field_followups for each row execute function private.followup_review();

-- Observation reminders only. No product, diagnosis or dose is authorized by these rules.
insert into public.field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps,observation_conditions,observation_window_days,approved_at)
select 'seguimiento-'||kind||'-'||phase,1,phase,'observation',0,caption,'observation',reason,steps,conditions,7,now()
from unnest(array['nursery','growing','productive','harvest']) phase cross join (values
('humedad','Comprobar la humedad del suelo','Registraste suelo seco. Confirma si continúa en el mismo sector.',
 array['Vuelve al sector observado y compara la humedad en varios puntos.','Registra en Inicio cómo está el suelo y si llovió.','Comprueba el vigor de las plantas y registra cualquier cambio.'],'{"soil_condition":"dry"}'::jsonb),
('hojas','Revisar el color de las hojas','Reportaste hojas amarillentas. Comprueba la extensión del cambio.',
 array['Compara las plantas afectadas con las cercanas.','Registra en Inicio el color y el vigor de las plantas. Si puedes, añade una foto.'],'{"leaf_color":"yellowish"}'::jsonb),
('vigor','Comprobar el vigor del cafetal','Registraste poco vigor. Revisa si cambió la condición de las plantas.',
 array['Observa las mismas plantas y registra su estado.','Revisa el suelo y registra su humedad en Inicio.'],'{"vigor":"low"}'::jsonb)
) as reminders(kind,caption,reason,steps,conditions);

create table public.parcel_guidance (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  fingerprint text not null,
  evidence jsonb not null, recommendation jsonb not null,
  created_at timestamptz not null default now(), unique(crop_id,fingerprint)
);
alter table public.parcel_guidance enable row level security;
revoke all on public.parcel_guidance from public,anon,authenticated;
grant select on public.parcel_guidance to authenticated;
grant select,insert,update on public.parcel_guidance to service_role;
create policy guidance_read on public.parcel_guidance for select to authenticated using(private.can_read_crop(crop_id));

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
  for rule in select * from public.field_rules r where r.stage=parcel.stage and (r.rule_key not like 'seguimiento-%' or exists(select 1 from public.crop_types where id=parcel.crop_type_id and slug='cafe')) and r.approved_at is not null and r.superseded_at is null loop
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
      if guide_id is null and rule.observation_conditions <> '{}' then
        select * into observation from public.reports r where r.crop_id=p_crop_id and r.kind in ('plot','crop','incident')
          and r.observed_at>=rule.approved_at and r.observed_at<=now()
          and (r.details ?| array(select jsonb_object_keys(rule.observation_conditions)) or (rule.symptom is not null and r.details ? 'symptom'))
          order by r.observed_at desc,r.id limit 1;
        if observation.id is null or observation.observed_at < now()-make_interval(days=>rule.observation_window_days) then continue; end if;
        if exists (
          select 1 from jsonb_each_text(rule.observation_conditions || case when rule.symptom is null then '{}'::jsonb else jsonb_build_object('symptom',rule.symptom) end) cond
          where cond.value is distinct from (
            select r.details->>cond.key from public.reports r where r.crop_id=p_crop_id and r.kind in ('plot','crop','incident')
              and r.observed_at between greatest(rule.approved_at,now()-make_interval(days=>rule.observation_window_days)) and now()
              and r.details ? cond.key order by r.observed_at desc,r.id limit 1)
          or rule.observation_days>1 and (select count(distinct (r.observed_at at time zone 'America/Lima')::date)
            from public.reports r where r.crop_id=p_crop_id and r.kind in ('plot','crop','incident')
            and r.observed_at between greatest(rule.approved_at,now()-make_interval(days=>rule.observation_window_days)) and now()
            and r.details->>cond.key=cond.value)<rule.observation_days
        ) then continue; end if;
      else
      select * into observation from public.reports r where r.crop_id=p_crop_id and (r.kind in ('crop','incident') or (r.kind='plot' and rule.observation_conditions ?| array['rain','soil_condition']))
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.details @> rule.observation_conditions
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      end if;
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
