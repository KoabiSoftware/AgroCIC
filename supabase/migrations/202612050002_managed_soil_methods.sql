alter table public.agronomic_formula_versions drop constraint agronomic_formula_versions_status_check;
alter table public.agronomic_formula_versions add constraint agronomic_formula_versions_status_check
  check(status in ('draft','review','approved'));
alter table public.agronomic_formula_versions
  add column managed_definition jsonb,
  add column crop_type_id uuid references public.crop_types,
  add column modality text check(modality in ('organic','chemical')),
  add column previous_version_id uuid references public.agronomic_formula_versions,
  add column justification text,
  add column checks jsonb,
  add column source_path text,
  add column source_sha256 text,
  add column superseded_at timestamptz;
create unique index current_soil_method on public.agronomic_formula_versions(crop_type_id,modality)
  where status='approved' and managed_definition is not null and superseded_at is null;
create policy soil_method_workspace_read on public.agronomic_formula_versions for select to authenticated
  using(managed_definition is not null and (private.is_admin() or (status='approved' and exists(
    select 1 from public.profiles where id=auth.uid() and role='agronomist'))));

create table public.soil_parcel_assessments (
  crop_id uuid primary key references public.crops on delete cascade,
  status text not null check(status in ('own','reference','weak_reference','no_reference','pending_criteria','missing_data')),
  evaluated_at timestamptz not null default now(),
  public_source jsonb
);
alter table public.soil_parcel_assessments enable row level security;
revoke all on public.soil_parcel_assessments from public,anon,authenticated;
grant select on public.soil_parcel_assessments to authenticated;
create policy soil_assessment_read on public.soil_parcel_assessments for select to authenticated using(private.can_read_crop(crop_id));
grant select,insert,update on public.soil_parcel_assessments to service_role;
create function private.notify_soil_assessment() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or (new.status,new.public_source) is distinct from (old.status,old.public_source) then
    perform private.notify_soil_workspace(new.crop_id,null);
  end if;
  return new;
end $$;
create trigger soil_assessment_notice after insert or update on public.soil_parcel_assessments for each row execute function private.notify_soil_assessment();
alter table public.crops add column soil_altitude_m double precision check(soil_altitude_m between -500 and 9000);
grant update(soil_altitude_m) on public.crops to authenticated;
alter table public.agronomic_calculations add column plan_revision bigint references public.plan_versions(revision) on delete set null;
alter table public.agronomic_calculations drop constraint agronomic_calculations_status_check;
alter table public.agronomic_calculations drop constraint agronomic_calculations_check;
alter table public.agronomic_calculations add constraint calculation_result_consistency check(
  (status='pending_configuration' and result is null) or
  (status='calculated' and result is not null and formula_version_id is not null)
);
grant select on public.agronomic_formula_versions,public.agronomic_calculations,public.plan_versions,public.crops,public.crop_types to service_role;
grant insert on public.agronomic_calculations to service_role;

create function public.update_soil_parcel_altitude(p_crop uuid,p_altitude double precision) returns double precision
language plpgsql security definer set search_path='' as $$
begin
  if not (private.can_review_crop(p_crop) or private.owns_crop(p_crop)) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  update public.crops set soil_altitude_m=p_altitude where id=p_crop;
  if not found then raise exception 'Parcela no encontrada' using errcode='P0002'; end if;
  delete from public.soil_parcel_assessments where crop_id=p_crop;
  perform private.notify_soil_workspace(p_crop,auth.uid());
  return p_altitude;
end $$;
revoke all on function public.update_soil_parcel_altitude(uuid,double precision) from public,anon;
grant execute on function public.update_soil_parcel_altitude(uuid,double precision) to authenticated;

-- The validated draft and test results come from the backend. The database checks the actor again.
create function public.save_managed_soil_method(p_actor uuid,p_payload jsonb) returns public.agronomic_formula_versions
language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions; previous public.agronomic_formula_versions;
begin
  if not exists(select 1 from public.profiles p join public.mvp_staff_permissions m on m.user_id=p.id
    where p.id=p_actor and p.role='agronomist' and m.capability='principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  if p_payload->>'previous_version_id' is not null then
    select * into strict previous from public.agronomic_formula_versions where id=(p_payload->>'previous_version_id')::uuid;
    if previous.crop_type_id is distinct from (p_payload->>'crop_type_id')::uuid or previous.modality is distinct from p_payload->>'modality' then
      raise exception 'La versión anterior debe pertenecer al mismo cultivo y modalidad' using errcode='22023';
    end if;
  end if;
  if p_payload->>'source_path' is not null and (split_part(p_payload->>'source_path','/',1)<>p_actor::text or
    not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_payload->>'source_path')) then
    raise exception 'Archivo de método no autorizado' using errcode='42501';
  end if;
  insert into public.agronomic_formula_versions(version,authored_by,managed_definition,crop_type_id,modality,
    previous_version_id,justification,checks,source_path,source_sha256)
  values(p_payload->>'version',p_actor,p_payload->'definition',(p_payload->>'crop_type_id')::uuid,p_payload->>'modality',
    (p_payload->>'previous_version_id')::uuid,p_payload->>'justification',p_payload->'checks',p_payload->>'source_path',p_payload->>'source_sha256')
  returning * into saved;
  return saved;
end $$;

create function public.advance_soil_method(p_actor uuid,p_id uuid,p_action text,p_checks jsonb,p_reason text)
returns public.agronomic_formula_versions language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions; active_id uuid;
begin
  if not exists(select 1 from public.profiles p join public.mvp_staff_permissions m on m.user_id=p.id
    where p.id=p_actor and p.role='agronomist' and m.capability='principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  if nullif(trim(p_reason),'') is null then raise exception 'Indica una justificación' using errcode='22023'; end if;
  select * into saved from public.agronomic_formula_versions where id=p_id and managed_definition is not null;
  if not found then raise exception 'Versión no encontrada' using errcode='P0002'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(saved.crop_type_id::text||saved.modality, 615));
  select * into saved from public.agronomic_formula_versions where id=p_id for update;
  if p_action='review' and saved.status='draft' then
    update public.agronomic_formula_versions set status='review',checks=p_checks || jsonb_build_object('reviewed_by',p_actor,'reviewed_at',now(),'review_reason',p_reason) where id=p_id returning * into saved;
  elsif p_action='publish' and saved.status='review' and p_checks->>'passed'='true' then
    select id into active_id from public.agronomic_formula_versions where crop_type_id=saved.crop_type_id and modality=saved.modality
      and status='approved' and managed_definition is not null and superseded_at is null;
    if active_id is not null and saved.previous_version_id is distinct from active_id then
      raise exception 'Compara con la versión publicada vigente antes de publicar' using errcode='22023';
    end if;
    update public.agronomic_formula_versions set superseded_at=now() where id=active_id;
    update public.agronomic_formula_versions set status='approved',approved_by=p_actor,approved_at=now(),
      checks=checks || p_checks || jsonb_build_object('publication_reason',p_reason) where id=p_id returning * into saved;
    perform private.notify_soil_workspace(null,p_actor,true);
  else raise exception 'La versión necesita revisión y comprobaciones aprobadas' using errcode='22023'; end if;
  if p_action='review' then perform private.notify_soil_workspace(null,p_actor); end if;
  return saved;
end $$;
revoke all on function public.save_managed_soil_method(uuid,jsonb),public.advance_soil_method(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_managed_soil_method(uuid,jsonb),public.advance_soil_method(uuid,uuid,text,jsonb,text) to service_role;

-- The old approval endpoint remains for historical, unmanaged drafts only.
create or replace function public.approve_agronomic_version(p_id uuid) returns public.agronomic_formula_versions
language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions;
begin
  if not private.has_mvp_permission('principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  update public.agronomic_formula_versions set status='approved',approved_by=auth.uid(),approved_at=now()
    where id=p_id and status='draft' and managed_definition is null returning * into saved;
  if not found then raise exception 'Versión pendiente no encontrada' using errcode='P0002'; end if;
  return saved;
end $$;
create policy managed_method_storage_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-soil' and exists(select 1 from public.agronomic_formula_versions v
    where v.source_path=name and (private.is_admin() or private.has_mvp_permission('principal_agronomist')))
);
create or replace function private.soil_file_in_use(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.soil_analyses a where a.original_path=p_path or a.evidence_path=p_path)
    or exists(select 1 from public.agronomic_formula_versions v where v.source_path=p_path);
$$;

create function public.set_soil_authorizer(p_user uuid,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Solo administración gestiona estos permisos' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles where id=p_user and role='agronomist') then
    raise exception 'El permiso técnico corresponde a una cuenta de agronomía' using errcode='22023';
  end if;
  if p_enabled then
    insert into public.mvp_staff_permissions(user_id,capability) values(p_user,'principal_agronomist') on conflict do nothing;
  else
    delete from public.mvp_staff_permissions where user_id=p_user and capability='principal_agronomist';
  end if;
  perform private.notify_soil_workspace(null,p_user);
  return p_enabled;
end $$;
revoke all on function public.set_soil_authorizer(uuid,boolean) from public,anon;
grant execute on function public.set_soil_authorizer(uuid,boolean) to authenticated;
