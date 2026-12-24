-- Originals are staged by the API only. Link them under the grower's session.
update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'application/geo+json')
where id='agrocic-soil' and not ('application/geo+json'=any(allowed_mime_types));

-- The submission channel accepts all growers, without changing laboratory entitlements.
create or replace function private.check_soil_upload() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and private.is_farmer() and not private.is_premium_farmer()
    and not coalesce(new.owner_id=auth.uid() and new.created_by=auth.uid() and new.origin='upload'
      and new.review_status='pending' and new.sample_type='own'
      and new.original_path like ('farmer/'||auth.uid()::text||'/'||new.crop_id::text||'/%'),false) then
    raise exception 'Los análisis propios requieren Premium' using errcode='42501';
  end if;
  return new;
end $$;

create function public.submit_parcel_analysis(p_crop uuid,p_path text,p_date date,p_source text,p_fields jsonb)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  if not private.owns_crop(p_crop) or not exists(select 1 from public.crops where id=p_crop and archived_at is null)
    or p_path not like ('farmer/'||auth.uid()::text||'/'||p_crop::text||'/%')
    or not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path)
    or private.soil_file_in_use(p_path) then
    raise exception 'Archivo o parcela no autorizados' using errcode='42501';
  end if;
  if p_date>(now() at time zone 'America/Lima')::date or length(p_source)>180
    or jsonb_typeof(p_fields)<>'array' or jsonb_array_length(p_fields)>200 then
    raise exception 'Revisa la fecha, fuente y mediciones' using errcode='22023';
  end if;
  insert into public.soil_analyses(crop_id,owner_id,created_by,original_path,source,sampled_on,sample_code,
    origin,sample_type,review_status,proposed_parameters)
  values(p_crop,auth.uid(),auth.uid(),p_path,p_source,p_date,'AG-'||left(gen_random_uuid()::text,8),
    'upload','own','pending',p_fields) returning * into saved;
  return saved;
end $$;
revoke all on function public.submit_parcel_analysis(uuid,text,date,text,jsonb) from public,anon;
grant execute on function public.submit_parcel_analysis(uuid,text,date,text,jsonb) to authenticated;

-- A new revision supersedes the recommendation. Only the server writes calculated results.
create table public.coffee_programs (
  analysis_id uuid primary key references public.soil_analyses on delete cascade,
  revision integer not null,
  crop_id uuid not null references public.crops on delete cascade,
  approved_by uuid not null references public.profiles,
  approved_at timestamptz not null default now(),
  settings jsonb not null, program jsonb not null
);
alter table public.coffee_programs enable row level security;
revoke all on public.coffee_programs from public,anon,authenticated;
grant select,insert,update,delete on public.coffee_programs to service_role;
create function private.notify_coffee_program() returns trigger language plpgsql security definer set search_path='' as $program$
begin
  perform private.notify_soil_workspace(coalesce(new.crop_id,old.crop_id),auth.uid(),false);
  return null;
end $program$;
create trigger coffee_program_notice after insert or update or delete on public.coffee_programs
  for each row execute function private.notify_coffee_program();

-- Never schedule an old regional dose over a current validated parcel report.
create or replace function private.current_own_field_plan(p_crop_id uuid,p_method_id uuid)
returns public.agronomic_calculations language sql stable security definer set search_path='' as $$
  select run.* from public.agronomic_calculations run
  join public.crops crop on crop.id=run.crop_id
  join public.agronomic_formula_versions method on method.id=run.formula_version_id
  join public.soil_analyses sample on sample.id::text=run.input_snapshot->'source'->>'id'
  where run.crop_id=p_crop_id and run.formula_version_id=p_method_id and run.status='calculated'
    and run.id=(select latest.id from public.agronomic_calculations latest where latest.crop_id=p_crop_id
      and latest.status='calculated' order by latest.created_at desc,latest.id desc limit 1)
    and crop.archived_at is null and method.crop_type_id=crop.crop_type_id
    and method.status='approved' and method.superseded_at is null
    and method.managed_definition->>'references' is not null
    and (coalesce(jsonb_array_length(method.managed_definition->'stages'),0)=0
      or method.managed_definition->'stages' ? crop.stage)
    and not exists(select 1 from public.soil_analyses own where own.crop_id=p_crop_id
      and own.review_status='validated' and own.sample_type='own' and own.retired_at is null
      and own.sampled_on<=(now() at time zone 'America/Lima')::date
      and own.sampled_on+interval '24 months'>=(now() at time zone 'America/Lima')::date)
    and sample.sampled_on+interval '12 months'>=(now() at time zone 'America/Lima')::date
    and (run.input_snapshot#>>'{source,distance_km}')::numeric between 0 and 10
    and (run.input_snapshot#>>'{source,difference_m}')::numeric between 0 and 100
    and sample.sample_type='reference' and sample.owner_id is null
    and sample.review_status='validated' and sample.reference_authorized_at is not null and sample.retired_at is null
    and sample.revision::text=run.input_snapshot->'source'->>'revision'
    and ((run.input_snapshot->'source'->>'type'='reference')
      or (run.input_snapshot->'source'->>'type'='weak_reference' and
        method.managed_definition#>>'{references,weak_behavior}'='warn_and_calculate'))
    and (current_timestamp at time zone 'America/Lima')::date - sample.sampled_on
      between 0 and (method.managed_definition#>>'{references,max_age_days}')::integer
    and run.input_snapshot->'parcel'=jsonb_build_object('latitude',crop.latitude,'longitude',crop.longitude,
      'altitude_m',crop.soil_altitude_m,'stage',crop.stage)
    and run.plan_revision=(select v.revision from public.plans p
      join lateral (select pv.revision from public.plan_versions pv where pv.plan_id=p.id order by pv.revision desc limit 1) v on true
      where p.crop_id=p_crop_id order by p.updated_at desc,p.id limit 1)
    and not exists(select 1 from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'
      and a.status in ('completed','partial','skipped') and a.created_at>run.created_at)
  order by run.created_at desc,run.id desc limit 1;
$$;
