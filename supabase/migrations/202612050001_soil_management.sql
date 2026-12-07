-- Extend the existing parcel analyses without changing existing sample IDs.
alter table public.soil_analyses alter column crop_id drop not null,
  alter column owner_id drop not null, alter column original_path drop not null,
  add column created_by uuid references public.profiles on delete set null,
  add column updated_at timestamptz not null default now(),
  add column revision integer not null default 1,
  add column sample_code text,
  add column report_code text,
  add column origin text not null default 'upload' check(origin in ('upload','manual','excel','legacy')),
  add column sample_type text not null default 'own' check(sample_type in ('own','reference')),
  add column report_date date,
  add column depth_cm numeric check(depth_cm > 0),
  add column location_id uuid,
  add column latitude double precision check(latitude between -90 and 90),
  add column longitude double precision check(longitude between -180 and 180),
  add column altitude_m double precision check(altitude_m between -500 and 9000),
  add column coordinates_origin jsonb,
  add column proposed_parameters jsonb not null default '[]',
  add column observations text,
  add column review_notes text,
  add column evidence_path text,
  add column source_sha256 text,
  add column source_row text,
  add column legacy_reference_id uuid unique references public.soil_references,
  add column reference_authorized_at timestamptz,
  add column reference_authorized_by uuid references public.profiles on delete set null,
  add column retired_at timestamptz,
  add constraint soil_crop_owner_pair check ((crop_id is null) = (owner_id is null)),
  add constraint soil_location_pair check ((latitude is null) = (longitude is null));
alter table public.soil_analyses drop constraint soil_analyses_review_status_check;
alter table public.soil_analyses add constraint soil_analyses_review_status_check
  check(review_status in ('draft','pending','validated'));
create unique index soil_import_retry on public.soil_analyses(created_by,source_sha256,source_row)
  where source_sha256 is not null and source_row is not null;
create index soil_sample_queries on public.soil_analyses(crop_id,sampled_on desc);

create table public.soil_localities (
  id uuid primary key default gen_random_uuid(),
  normalized_key text not null unique,
  department text not null, province text, district text, locality text
);
alter table public.soil_analyses add foreign key(location_id) references public.soil_localities;
create table public.soil_analysis_revisions (
  analysis_id uuid not null references public.soil_analyses on delete cascade,
  revision integer not null, actor_id uuid references public.profiles on delete set null,
  changed_at timestamptz not null default now(), reason text,
  snapshot jsonb not null, primary key(analysis_id,revision)
);
create table public.soil_workspace_revision (
  user_id uuid primary key references public.profiles on delete cascade,
  updated_at timestamptz not null default now()
);

create function private.can_manage_soil(p_crop uuid,p_creator uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_admin() or (exists(select 1 from public.profiles where id=auth.uid() and role='agronomist')
    and (case when p_crop is null then p_creator=auth.uid() else private.can_review_crop(p_crop) end));
$$;
revoke all on function private.can_manage_soil(uuid,uuid) from public,anon;
grant execute on function private.can_manage_soil(uuid,uuid) to authenticated;

alter table public.soil_localities enable row level security;
alter table public.soil_analysis_revisions enable row level security;
alter table public.soil_workspace_revision enable row level security;
revoke all on public.soil_localities,public.soil_analysis_revisions,public.soil_workspace_revision from public,anon,authenticated;
grant select on public.soil_localities,public.soil_analysis_revisions,public.soil_workspace_revision to authenticated;
grant select on public.soil_localities to service_role;
drop policy crop_read on public.soil_analyses;
create policy soil_record_read on public.soil_analyses for select to authenticated using (
  private.can_manage_soil(crop_id,created_by) or (owner_id=auth.uid() and (origin='upload' or review_status='validated'))
);
create policy soil_locality_read on public.soil_localities for select to authenticated using (
  private.is_admin() or exists(select 1 from public.soil_analyses a where a.location_id=soil_localities.id)
);
create policy soil_history_read on public.soil_analysis_revisions for select to authenticated using (
  exists(select 1 from public.soil_analyses a where a.id=analysis_id and private.can_manage_soil(a.crop_id,a.created_by))
);
create policy soil_revision_read on public.soil_workspace_revision for select to authenticated using(user_id=auth.uid());

drop policy soil_storage_read on storage.objects;
drop policy soil_storage_insert on storage.objects;
create policy soil_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text and
  (private.is_premium_farmer() or private.can_manage_soil(null,auth.uid()))
);
create policy soil_storage_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-soil' and exists(select 1 from public.soil_analyses a
    where (a.original_path=name or (a.evidence_path=name and (private.is_admin() or a.created_by=auth.uid()))))
);
drop policy soil_storage_cleanup on storage.objects;
create function private.soil_file_in_use(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.soil_analyses a where a.original_path=p_path or a.evidence_path=p_path);
$$;
revoke all on function private.soil_file_in_use(text) from public,anon;
grant execute on function private.soil_file_in_use(text) to authenticated;
create policy soil_storage_staging_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text and not private.soil_file_in_use(name)
);
create policy soil_storage_cleanup on storage.objects for delete to authenticated using (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text and not private.soil_file_in_use(name)
);
update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
where id='agrocic-soil' and not ('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'=any(allowed_mime_types));

create function private.notify_soil_workspace(p_crop uuid,p_creator uuid,p_all boolean default false) returns void
language sql security definer set search_path='' as $$
  insert into public.soil_workspace_revision(user_id,updated_at)
  select p.id,clock_timestamp() from public.profiles p
  where p_all or p.role='admin' or p.id=p_creator or exists(
    select 1 from public.crops c where c.id=p_crop and (c.owner_id=p.id or (p.role='agronomist' and exists(
      select 1 from public.assignments a where a.crop_id=c.id and a.agronomist_id=p.id))))
  order by p.id on conflict(user_id) do update set updated_at=excluded.updated_at;
$$;
revoke all on function private.notify_soil_workspace(uuid,uuid,boolean) from public,anon,authenticated;
create function private.track_soil_analysis() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    new.revision=old.revision+1;
    new.updated_at=clock_timestamp();
    insert into public.soil_analysis_revisions(analysis_id,revision,actor_id,reason,snapshot)
      values(old.id,old.revision,auth.uid(),new.review_notes,to_jsonb(old));
  end if;
  return new;
end $$;
create trigger soil_analysis_history before update on public.soil_analyses for each row execute function private.track_soil_analysis();
create function private.notify_soil_analysis() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.notify_soil_workspace(case when new.review_status='draft' and new.origin<>'upload' then null else new.crop_id end,new.created_by,new.reference_authorized_at is not null
    or (tg_op='UPDATE' and old.reference_authorized_at is not null));
  return new;
end $$;
create trigger soil_analysis_notice after insert or update on public.soil_analyses for each row execute function private.notify_soil_analysis();

create function private.soil_location_key(p_value text) returns text language sql immutable set search_path='' as $$
  select regexp_replace(translate(lower(trim(coalesce(p_value,''))),'áéíóúü','aeiouu'),'\s+',' ','g');
$$;

-- Carry pre-existing reference candidates into the shared workspace without authorizing use.
insert into public.soil_localities(normalized_key,department)
select distinct private.soil_location_key(region)||'|||',region from public.soil_references where region is not null
on conflict(normalized_key) do nothing;
insert into public.soil_analyses(id,legacy_reference_id,sample_code,source,sampled_on,created_at,updated_at,origin,sample_type,
  location_id,latitude,longitude,altitude_m,proposed_parameters,source_sha256,review_status,observations)
select case when a.id is null then r.id else gen_random_uuid() end,r.id,coalesce(r.external_id,r.id::text),r.source,r.sampled_on,r.created_at,r.created_at,
  'legacy','reference',l.id,r.latitude,r.longitude,r.altitude_m,r.parameters,r.document_sha256,'pending',
  'Referencia histórica. Verifica procedencia y unidades antes de habilitarla.'
from public.soil_references r left join public.soil_analyses a on a.id=r.id
left join public.soil_localities l on l.normalized_key=private.soil_location_key(r.region)||'|||';

create function public.save_soil_samples(p_samples jsonb) returns setof public.soil_analyses
language plpgsql security definer set search_path='' as $$
declare item jsonb; saved public.soil_analyses; previous public.soil_analyses; loc uuid; plot uuid;
  owner uuid; sample_id uuid; actor uuid:=auth.uid(); dept text; prov text; dist text; locality_name text; path text;
begin
  if not exists(select 1 from public.profiles where id=actor and role in ('admin','agronomist')) then
    raise exception 'Solo el personal autorizado puede registrar análisis' using errcode='42501';
  end if;
  if jsonb_typeof(p_samples)<>'array' or jsonb_array_length(p_samples) not between 1 and 250 then
    raise exception 'Envía entre 1 y 250 muestras' using errcode='22023';
  end if;
  -- One transaction serializes source retries and commits the full batch or none of it.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 614));
  for item in select value from jsonb_array_elements(p_samples) loop
    sample_id=(item->>'id')::uuid;
    plot=(item->>'crop_id')::uuid;
    if sample_id is not null then
      select * into previous from public.soil_analyses where id=sample_id for update;
      if not found or not private.can_manage_soil(previous.crop_id,previous.created_by) then
        raise exception 'Muestra fuera de tu ámbito autorizado' using errcode='42501';
      end if;
      if previous.revision is distinct from (item->>'revision')::integer then
        raise exception 'La muestra cambió. Vuelve a abrirla antes de guardar.' using errcode='40001';
      end if;
      if previous.crop_id is distinct from plot and previous.crop_id is not null then
        raise exception 'La parcela comprobada de una muestra existente se conserva.' using errcode='22023';
      end if;
    end if;
    if plot is not null then
      select owner_id into strict owner from public.crops where id=plot;
      if not private.can_review_crop(plot) then raise exception 'Parcela fuera de tu ámbito autorizado' using errcode='42501'; end if;
    else owner=null;
    end if;
    if coalesce(item->>'sample_type','own')='own' and plot is null then
      raise exception 'Un análisis propio requiere comprobar la parcela' using errcode='22023';
    end if;
    if item->'coordinates_origin'->>'system'='UTM' and item->>'latitude' is not null and (
      item->'coordinates_origin'->>'zone' is null or item->'coordinates_origin'->>'hemisphere' is null
      or nullif(trim(item->'coordinates_origin'->>'datum'),'') is null) then
      raise exception 'Confirma zona, hemisferio y datum del punto UTM' using errcode='22023';
    end if;
    if nullif(trim(item->>'sample_code'),'') is null then raise exception 'Indica el código de muestra' using errcode='22023'; end if;
    if sample_id is null and item->>'source_sha256' is not null then
      select * into saved from public.soil_analyses where created_by=actor
        and source_sha256=item->>'source_sha256' and source_row=item->>'source_row';
      if found then
        if not private.can_manage_soil(saved.crop_id,saved.created_by) then
          raise exception 'Muestra fuera de tu ámbito autorizado' using errcode='42501';
        end if;
        return next saved;
        continue;
      end if;
    end if;
    foreach path in array array[item->>'original_path',item->>'evidence_path'] loop
      if path is not null and not (split_part(path,'/',1)=actor::text and exists(
        select 1 from storage.objects where bucket_id='agrocic-soil' and name=path)) then
        raise exception 'Original no autorizado' using errcode='42501';
      end if;
    end loop;
    dept=nullif(trim(item->>'department'),''); prov=nullif(trim(item->>'province'),'');
    dist=nullif(trim(item->>'district'),''); locality_name=nullif(trim(item->>'locality'),''); loc=null;
    if dept is not null then
      insert into public.soil_localities(normalized_key,department,province,district,locality)
      values(concat_ws('|',private.soil_location_key(dept),private.soil_location_key(prov),
        private.soil_location_key(dist),private.soil_location_key(locality_name)),dept,prov,dist,locality_name)
      on conflict(normalized_key) do update set normalized_key=excluded.normalized_key returning id into loc;
    end if;
    if sample_id is null then
      insert into public.soil_analyses(crop_id,owner_id,created_by,original_path,evidence_path,source_sha256,source_row,origin,
        sample_code,report_code,source,sampled_on,report_date,depth_cm,location_id,latitude,longitude,altitude_m,
        coordinates_origin,sample_type,proposed_parameters,observations,review_status)
      values(plot,owner,actor,item->>'original_path',item->>'evidence_path',item->>'source_sha256',item->>'source_row',coalesce(item->>'origin','manual'),
        item->>'sample_code',item->>'report_code',item->>'source',(item->>'sampled_on')::date,(item->>'report_date')::date,
        (item->>'depth_cm')::numeric,loc,(item->>'latitude')::float8,(item->>'longitude')::float8,(item->>'altitude_m')::float8,
        item->'coordinates_origin',coalesce(item->>'sample_type','own'),coalesce(item->'fields','[]'),item->>'observations','draft') returning * into saved;
    else
      if nullif(trim(item->>'reason'),'') is null then raise exception 'Indica el motivo del cambio' using errcode='22023'; end if;
      update public.soil_analyses set crop_id=plot,owner_id=owner,sample_code=item->>'sample_code',report_code=item->>'report_code',
        source=item->>'source',sampled_on=(item->>'sampled_on')::date,report_date=(item->>'report_date')::date,
        depth_cm=(item->>'depth_cm')::numeric,location_id=loc,latitude=(item->>'latitude')::float8,longitude=(item->>'longitude')::float8,
        altitude_m=(item->>'altitude_m')::float8,coordinates_origin=item->'coordinates_origin',sample_type=item->>'sample_type',
        proposed_parameters=coalesce(item->'fields','[]'),observations=item->>'observations',review_status='pending',review_notes=item->>'reason',
        original_path=coalesce(original_path,item->>'original_path'),reference_authorized_at=null,reference_authorized_by=null,reference_consent_at=null
        where id=sample_id returning * into saved;
    end if;
    return next saved;
  end loop;
end $$;

create function public.review_soil_sample(p_id uuid,p_revision int,p_fields jsonb,p_notes text,p_action text)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  select * into saved from public.soil_analyses where id=p_id for update;
  if not found or not private.can_manage_soil(saved.crop_id,saved.created_by) then raise exception 'Muestra no autorizada' using errcode='42501'; end if;
  if saved.revision<>p_revision then raise exception 'La muestra cambió. Vuelve a consultarla.' using errcode='40001'; end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Indica la justificación' using errcode='22023'; end if;
  if p_action='validate' then
    if not exists(select 1 from jsonb_array_elements(p_fields) f where jsonb_typeof(f->'value')='number'
      and coalesce(f->>'kind','reported')<>'interpretation') or exists(select 1 from jsonb_array_elements(p_fields) f
      where nullif(trim(f->>'label'),'') is null or nullif(trim(f->>'unit'),'') is null or nullif(trim(f->>'table'),'') is null
      or coalesce(jsonb_typeof(f->'value'),'null') not in ('number','string','null')) then
      raise exception 'Registra resultados numéricos con unidad y origen de la tabla' using errcode='22023';
    end if;
    update public.soil_analyses set review_status='validated',validated_parameters=p_fields,validated_by=auth.uid(),validated_at=now(),
      review_notes=p_notes,reference_authorized_at=null,reference_authorized_by=null where id=p_id returning * into saved;
  elsif p_action='enable' then
    if saved.sample_type<>'reference' or saved.review_status<>'validated' or saved.latitude is null or saved.altitude_m is null
      or saved.sampled_on is null or (saved.owner_id is not null and saved.reference_consent_at is null) then
      raise exception 'Para habilitar la referencia faltan revisión, fecha, coordenadas, altitud o consentimiento del propietario' using errcode='22023';
    end if;
    update public.soil_analyses set reference_authorized_at=now(),reference_authorized_by=auth.uid(),retired_at=null,
      review_notes=p_notes where id=p_id returning * into saved;
  elsif p_action='retire' then
    update public.soil_analyses set retired_at=now(),review_notes=p_notes where id=p_id returning * into saved;
  else raise exception 'Acción de revisión inválida' using errcode='22023';
  end if;
  return saved;
end $$;
revoke all on function public.save_soil_samples(jsonb),public.review_soil_sample(uuid,int,jsonb,text,text) from public,anon;
grant execute on function public.save_soil_samples(jsonb),public.review_soil_sample(uuid,int,jsonb,text,text) to authenticated;

-- Reuse historical QR registrations; assignment to the parcel is the professional authorization.
drop policy read_lab_sample on public.lab_samples;
create policy read_lab_sample on public.lab_samples for select to authenticated using(private.can_read_crop(crop_id));
create or replace function private.can_upload_lab_result(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.lab_samples s where s.id::text=split_part(p_name,'/',2)
    and s.analysis_id is null and split_part(p_name,'/',1)='laboratory' and private.can_review_crop(s.crop_id));
$$;
create or replace function private.can_remove_lab_staging(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select split_part(p_name,'/',1)='laboratory' and exists(select 1 from public.lab_samples s
    where s.id::text=split_part(p_name,'/',2) and private.can_review_crop(s.crop_id)) and not private.soil_file_in_use(p_name);
$$;
create or replace function public.link_lab_analysis(p_id uuid,p_path text) returns public.soil_analyses
language plpgsql security definer set search_path='' as $$
declare sample public.lab_samples; saved public.soil_analyses;
begin
  select * into sample from public.lab_samples where id=p_id for update;
  if not found or not private.can_review_crop(sample.crop_id) then raise exception 'Muestra no autorizada' using errcode='42501'; end if;
  if sample.analysis_id is not null then raise exception 'Muestra ya procesada' using errcode='23505'; end if;
  if split_part(p_path,'/',2)<>p_id::text or not private.can_upload_lab_result(p_path)
    or not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path) then
    raise exception 'Archivo de muestra no autorizado' using errcode='42501';
  end if;
  insert into public.soil_analyses(crop_id,owner_id,created_by,original_path,sample_code)
    values(sample.crop_id,sample.owner_id,auth.uid(),p_path,sample.id::text) returning * into saved;
  update public.lab_samples set analysis_id=saved.id where id=p_id;
  return saved;
end $$;
revoke execute on function public.assign_lab_sample(uuid,uuid) from authenticated;
do $$ begin
  if exists(select 1 from pg_catalog.pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.soil_workspace_revision;
  end if;
end $$;
