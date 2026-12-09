-- Historical calculations remain readable. New agenda tasks require an approved regional reference.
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

alter policy soil_storage_insert on storage.objects with check (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text
    and private.can_manage_soil(null,auth.uid())
);
revoke execute on function public.link_soil_analysis(uuid,text,text,date) from authenticated;

create or replace function public.request_agronomic_calculation(p_crop_id uuid,p_analysis_id uuid default null,p_parent_id uuid default null)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare plot public.crops;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  if p_analysis_id is not null then
    raise exception 'AgroCIC selecciona la referencia según la ubicación de la parcela.' using errcode='22023';
  end if;
  select * into strict plot from public.crops where id=p_crop_id;
  if not exists(select 1 from public.crop_types where id=plot.crop_type_id and slug='cafe') then
    raise exception 'Cálculo disponible para café' using errcode='23514';
  end if;
  if p_parent_id is not null and not exists(select 1 from public.agronomic_calculations where id=p_parent_id and crop_id=p_crop_id) then
    raise exception 'Versión anterior no válida' using errcode='23514';
  end if;
  return public.persist_agronomic_calculation(jsonb_build_object(
    'crop_id',p_crop_id,'requested_by',auth.uid(),'parent_id',p_parent_id,'status','pending_configuration',
    'input_snapshot',jsonb_build_object('parcel',to_jsonb(plot),
    'activities',coalesce((select jsonb_agg(to_jsonb(a) order by performed_at,id)
      from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'),'[]'::jsonb))));
end $$;
