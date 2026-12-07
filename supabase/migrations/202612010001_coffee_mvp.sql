-- Confirmed MVP limits apply through the existing serialized enrollment trigger.
-- The hosted database may receive the independent plan editor before this MVP.
-- Preserve any configured limits and its grants if that editor is already installed.
do $$
begin
  if to_regclass('public.plan_limits') is null then
    update public.account_modalities set parcel_limit=5 where code='premium';
    alter table public.account_modalities add constraint coffee_mvp_parcel_limits
      check (parcel_limit is not distinct from (case code when 'free' then 1 else 5 end));
    revoke update on public.account_modalities from authenticated;
    grant update(benefits) on public.account_modalities to authenticated;
  end if;
end;
$$;

create function private.is_premium_farmer() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='farmer' and modality='premium');
$$;
revoke all on function private.is_premium_farmer() from public,anon;
grant execute on function private.is_premium_farmer() to authenticated;

create table public.mvp_staff_permissions (
  user_id uuid not null references public.profiles on delete cascade,
  capability text not null check (capability in ('laboratory','principal_agronomist','commercial_approval')),
  primary key(user_id,capability)
);
alter table public.mvp_staff_permissions enable row level security;
revoke all on public.mvp_staff_permissions from public,anon,authenticated;
grant select on public.mvp_staff_permissions to authenticated;
create policy read_staff_permission on public.mvp_staff_permissions for select to authenticated
  using (user_id=auth.uid() or private.is_admin());

create function private.has_mvp_permission(p_capability text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.mvp_staff_permissions m join public.profiles p on p.id=m.user_id
    where m.user_id=auth.uid() and m.capability=p_capability
      and case when p_capability='principal_agronomist' then p.role='agronomist' else p.role<>'farmer' end);
$$;
revoke all on function private.has_mvp_permission(text) from public,anon;
grant execute on function private.has_mvp_permission(text) to authenticated;

drop policy rules_admin on public.agronomic_rules;
create policy rules_principal on public.agronomic_rules for all to authenticated
  using(private.has_mvp_permission('principal_agronomist'))
  with check(private.has_mvp_permission('principal_agronomist'));

create or replace function private.check_message_entitlement() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select role into new.author_role from public.profiles where id=new.author_id;
  if new.author_role='farmer' and not private.is_premium_farmer() then
    raise exception 'El envío de mensajes de soporte requiere Premium' using errcode='42501';
  end if;
  return new;
end $$;

alter policy soil_storage_insert on storage.objects with check (
  bucket_id='agrocic-soil' and private.is_premium_farmer() and (storage.foldername(name))[1]=auth.uid()::text
);
alter table public.soil_analyses drop constraint soil_analyses_review_status_check;
alter table public.soil_analyses add constraint soil_analyses_review_status_check
  check (review_status in ('pending','validated'));
alter table public.soil_analyses
  add column validated_parameters jsonb,
  add column validated_at timestamptz,
  add column validated_by uuid references public.profiles on delete set null,
  add column reference_consent_at timestamptz;

create function private.check_soil_upload() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and private.is_farmer() and not private.is_premium_farmer() then
    raise exception 'Los análisis propios requieren Premium' using errcode='42501';
  end if;
  return new;
end $$;
create trigger check_soil_upload before insert on public.soil_analyses
  for each row execute function private.check_soil_upload();

create function private.valid_soil_fields(p_fields jsonb) returns boolean
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(p_fields)='array' then
    jsonb_array_length(p_fields) between 1 and 200 and not exists (
      select 1 from jsonb_array_elements(p_fields) f
      where coalesce(jsonb_typeof(f->'value'),'') <> 'number'
        or nullif(trim(f->>'label'),'') is null or nullif(trim(f->>'unit'),'') is null
        or nullif(trim(f->>'table'),'') is null
    )
  else false end;
$$;

create function public.validate_soil_transcription(p_id uuid,p_crop_id uuid,p_fields jsonb)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  if not private.is_admin() then raise exception 'Validación reservada a administración' using errcode='42501'; end if;
  if not private.valid_soil_fields(p_fields) then raise exception 'Registra valor, unidad y tabla de origen' using errcode='22023'; end if;
  update public.soil_analyses set review_status='validated',validated_parameters=p_fields,
    validated_by=auth.uid(),validated_at=now()
    where id=p_id and crop_id=p_crop_id and review_status='pending'
    returning * into saved;
  if not found then raise exception 'Documento o parcela no coinciden, o revisión cerrada' using errcode='P0002'; end if;
  return saved;
end $$;

create function public.consent_soil_reference(p_id uuid,p_crop_id uuid,p_consent boolean)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  update public.soil_analyses set reference_consent_at=case when p_consent then coalesce(reference_consent_at,now()) end
    where id=p_id and crop_id=p_crop_id and owner_id=auth.uid() and review_status='validated'
    returning * into saved;
  if not found then raise exception 'Análisis validado propio requerido' using errcode='42501'; end if;
  return saved;
end $$;
revoke all on function public.validate_soil_transcription(uuid,uuid,jsonb),public.consent_soil_reference(uuid,uuid,boolean) from public,anon;
grant execute on function public.validate_soil_transcription(uuid,uuid,jsonb),public.consent_soil_reference(uuid,uuid,boolean) to authenticated;

alter table public.agronomic_formula_versions drop constraint agronomic_formula_versions_status_check;
alter table public.agronomic_formula_versions add constraint agronomic_formula_versions_status_check
  check (status in ('draft','approved'));
alter table public.agronomic_formula_versions
  add column authored_by uuid default auth.uid() references public.profiles on delete set null,
  add column approved_by uuid references public.profiles on delete set null,
  add column approved_at timestamptz;
drop policy admin_manage on public.agronomic_formula_versions;
drop policy admin_manage on public.stage_questionnaire_versions;
revoke insert,update on public.agronomic_formula_versions,public.stage_questionnaire_versions from authenticated;
grant insert(version,input_schema,parameters) on public.agronomic_formula_versions to authenticated;
grant insert(version,definition) on public.stage_questionnaire_versions to authenticated;
create policy principal_read_formulas on public.agronomic_formula_versions for select to authenticated
  using(private.has_mvp_permission('principal_agronomist'));
create policy principal_write_formulas on public.agronomic_formula_versions for insert to authenticated
  with check(private.has_mvp_permission('principal_agronomist') and authored_by=auth.uid() and status='draft');
create policy principal_read_questionnaires on public.stage_questionnaire_versions for select to authenticated
  using(private.has_mvp_permission('principal_agronomist'));
create policy principal_write_questionnaires on public.stage_questionnaire_versions for insert to authenticated
  with check(private.has_mvp_permission('principal_agronomist') and status='draft');

create function public.approve_agronomic_version(p_id uuid) returns public.agronomic_formula_versions
language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions;
begin
  if not private.has_mvp_permission('principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  update public.agronomic_formula_versions set status='approved',approved_by=auth.uid(),approved_at=now()
    where id=p_id and status='draft' returning * into saved;
  if not found then raise exception 'Versión pendiente no encontrada' using errcode='P0002'; end if;
  return saved;
end $$;
revoke all on function public.approve_agronomic_version(uuid) from public,anon;
grant execute on function public.approve_agronomic_version(uuid) to authenticated;

create table public.lab_samples (
  id uuid primary key,
  crop_id uuid not null,
  owner_id uuid not null,
  technician_id uuid references public.profiles on delete set null,
  analysis_id uuid unique references public.soil_analyses on delete set null,
  created_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);
alter table public.lab_samples enable row level security;
revoke all on public.lab_samples from public,anon,authenticated;
grant select on public.lab_samples to authenticated;
grant select on public.lab_samples to service_role;
create policy read_lab_sample on public.lab_samples for select to authenticated using (
  owner_id=auth.uid() or private.is_admin()
  or (technician_id=auth.uid() and private.has_mvp_permission('laboratory'))
);

create function public.register_lab_sample(p_id uuid,p_crop_id uuid) returns public.lab_samples
language plpgsql security definer set search_path='' as $$
declare saved public.lab_samples;
begin
  if not private.owns_crop(p_crop_id) or not private.is_premium_farmer() then
    raise exception 'Muestras disponibles para la parcela propia con Premium' using errcode='42501';
  end if;
  insert into public.lab_samples(id,crop_id,owner_id) values(p_id,p_crop_id,auth.uid()) on conflict(id) do nothing;
  select * into saved from public.lab_samples where id=p_id and crop_id=p_crop_id and owner_id=auth.uid();
  if not found then raise exception 'Código de muestra en uso' using errcode='23505'; end if;
  return saved;
end $$;

create function public.assign_lab_sample(p_id uuid,p_technician uuid) returns public.lab_samples
language plpgsql security definer set search_path='' as $$
declare saved public.lab_samples;
begin
  if not private.is_admin() then raise exception 'Asignación reservada a administración' using errcode='42501'; end if;
  if not exists (select 1 from public.mvp_staff_permissions m join public.profiles p on p.id=m.user_id
    where m.user_id=p_technician and m.capability='laboratory' and p.role<>'farmer')
    then raise exception 'Personal de laboratorio no autorizado' using errcode='42501'; end if;
  update public.lab_samples set technician_id=p_technician where id=p_id and analysis_id is null returning * into saved;
  if not found then raise exception 'Muestra pendiente no encontrada' using errcode='P0002'; end if;
  return saved;
end $$;

create function private.can_upload_lab_result(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select private.has_mvp_permission('laboratory') and exists(
    select 1 from public.lab_samples where id::text=split_part(p_name,'/',2)
      and technician_id=auth.uid() and analysis_id is null and split_part(p_name,'/',1)='laboratory'
  );
$$;
revoke all on function private.can_upload_lab_result(text) from public,anon;
grant execute on function private.can_upload_lab_result(text) to authenticated;
create policy lab_storage_insert on storage.objects for insert to authenticated
  with check(bucket_id='agrocic-soil' and private.can_upload_lab_result(name));
create function private.can_remove_lab_staging(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select split_part(p_name,'/',1)='laboratory' and private.has_mvp_permission('laboratory')
    and exists(select 1 from public.lab_samples s where s.id::text=split_part(p_name,'/',2)
      and s.technician_id=auth.uid())
    and not exists(select 1 from public.soil_analyses a where a.original_path=p_name);
$$;
revoke all on function private.can_remove_lab_staging(text) from public,anon;
grant execute on function private.can_remove_lab_staging(text) to authenticated;
create policy lab_storage_cleanup on storage.objects for delete to authenticated
  using(bucket_id='agrocic-soil' and private.can_remove_lab_staging(name));
create policy lab_storage_staged_read on storage.objects for select to authenticated
  using(bucket_id='agrocic-soil' and private.can_remove_lab_staging(name));

create function public.link_lab_analysis(p_id uuid,p_path text) returns public.soil_analyses
language plpgsql security definer set search_path='' as $$
declare sample public.lab_samples;
declare saved public.soil_analyses;
begin
  select * into sample from public.lab_samples where id=p_id and technician_id=auth.uid() for update;
  if not found or not private.has_mvp_permission('laboratory') then
    raise exception 'Muestra no asignada' using errcode='42501';
  end if;
  if sample.analysis_id is not null then raise exception 'Muestra ya procesada' using errcode='23505'; end if;
  if split_part(p_path,'/',2)<>p_id::text or not private.can_upload_lab_result(p_path)
    or not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path) then
    raise exception 'Archivo de muestra no autorizado' using errcode='42501';
  end if;
  insert into public.soil_analyses(crop_id,owner_id,original_path,source)
    values(sample.crop_id,sample.owner_id,p_path,'Resultado de laboratorio') returning * into saved;
  update public.lab_samples set analysis_id=saved.id where id=p_id;
  return saved;
end $$;
revoke all on function public.register_lab_sample(uuid,uuid),public.assign_lab_sample(uuid,uuid),
  public.link_lab_analysis(uuid,text) from public,anon;
grant execute on function public.register_lab_sample(uuid,uuid),public.assign_lab_sample(uuid,uuid),
  public.link_lab_analysis(uuid,text) to authenticated;

create table public.activity_corrections (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  activity_id uuid references public.activities on delete cascade,
  plan_version_id bigint references public.plan_versions(revision) on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  before_values jsonb not null,
  proposed_values jsonb not null,
  justification text not null check(length(btrim(justification)) between 1 and 10000),
  technical_basis text not null check(length(btrim(technical_basis)) between 1 and 10000),
  status text not null default 'pending' check(status='pending'),
  created_at timestamptz not null default now(),
  check(num_nonnulls(activity_id,plan_version_id)=1)
);
alter table public.activity_corrections enable row level security;
revoke all on public.activity_corrections from public,anon,authenticated;
grant select on public.activity_corrections to authenticated;
create policy read_activity_correction on public.activity_corrections for select to authenticated
  using(private.can_read_crop(crop_id));

create function public.propose_activity_correction(p_crop uuid,p_activity uuid,p_version bigint,
  p_values jsonb,p_justification text,p_basis text) returns public.activity_corrections
language plpgsql security definer set search_path='' as $$
declare previous jsonb;
declare saved public.activity_corrections;
begin
  if not exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id
      where a.crop_id=p_crop and a.agronomist_id=auth.uid() and p.role='agronomist') then
    raise exception 'Parcela no asignada' using errcode='42501';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' or p_values='{}' or num_nonnulls(p_activity,p_version)<>1 then
    raise exception 'Selecciona un registro y aporta cambios' using errcode='22023';
  end if;
  if p_activity is not null then
    select to_jsonb(a) into previous from public.activities a where id=p_activity and crop_id=p_crop;
  else
    select snapshot into previous from public.plan_versions where revision=p_version and crop_id=p_crop;
  end if;
  if previous is null then raise exception 'Registro de parcela no encontrado' using errcode='P0002'; end if;
  insert into public.activity_corrections(crop_id,activity_id,plan_version_id,before_values,
    proposed_values,justification,technical_basis) values(p_crop,p_activity,p_version,previous,p_values,p_justification,p_basis)
    returning * into saved;
  return saved;
end $$;
revoke all on function public.propose_activity_correction(uuid,uuid,bigint,jsonb,text,text) from public,anon;
grant execute on function public.propose_activity_correction(uuid,uuid,bigint,jsonb,text,text) to authenticated;

create function private.check_application_plan_version() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.details ? 'plan_version_id' and not exists (
    select 1 from public.plan_versions where crop_id=new.crop_id and revision::text=new.details->>'plan_version_id'
  ) then raise exception 'Versión del plan ajena a la parcela' using errcode='23503'; end if;
  return new;
end $$;
create trigger check_application_plan_version before insert on public.activities
  for each row execute function private.check_application_plan_version();

alter table public.production_records add column crop_form text not null default 'coffee_cherry';
-- NOT VALID preserves historical units while checking every new write.
alter table public.production_records add constraint coffee_cherry_units
  check(crop_form='coffee_cherry' and unit in ('kg','quintal')) not valid;

create table public.coffee_sales (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  sold_on date not null,
  quantity numeric not null check(quantity>0 and quantity<=1000000000),
  unit text not null check(unit in ('kg','quintal')),
  unit_price numeric not null check(unit_price>=0 and unit_price<=1000000000),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);
alter table public.coffee_sales enable row level security;
revoke all on public.coffee_sales from public,anon,authenticated;
grant select,insert(crop_id,sold_on,quantity,unit,unit_price,currency) on public.coffee_sales to authenticated;
create policy own_sales_read on public.coffee_sales for select to authenticated
  using(private.owns_crop(crop_id) and private.is_premium_farmer());
create policy own_sales_write on public.coffee_sales for insert to authenticated
  with check(private.owns_crop(crop_id) and private.is_premium_farmer());

alter table public.expense_records add column campaign text check(length(btrim(campaign)) between 1 and 120);
grant insert(campaign) on public.expense_records to authenticated;

create or replace function public.parcel_record_totals(p_crop_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if not private.can_read_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  return jsonb_build_object(
    'expenses', case when private.is_premium_farmer() and private.owns_crop(p_crop_id) then (
      select coalesce(jsonb_agg(t order by currency,origin,campaign),'[]') from (
        select currency,origin,campaign,sum(amount) as total,count(*) as records from (
          select details->>'currency' as currency,
            case when category='fertilization' then 'fertilization' else 'other_activity' end as origin,
            details->>'campaign' as campaign,(details->>'expense')::numeric as amount
          from public.activities where crop_id=p_crop_id
            and jsonb_typeof(details->'expense')='number' and coalesce(details->>'currency','') ~ '^[A-Z]{3}$'
          union all select e.currency,'independent',e.campaign,e.amount from public.expense_records e where crop_id=p_crop_id
        ) expenses group by currency,origin,campaign
      ) t
    ) else '[]'::jsonb end,
    'production', (select coalesce(jsonb_agg(t order by unit),'[]') from (
      select unit,sum(quantity) as total,count(*) as records from public.production_records
      where crop_id=p_crop_id group by unit
    ) t)
  );
end $$;

alter table public.soil_references
  add column external_id text unique,
  add column document_sha256 text unique check(document_sha256 ~ '^[0-9a-f]{64}$'),
  add column region text check(region='San Martín'),
  add column altitude_m numeric check(altitude_m between -500 and 9000);
alter table public.soil_references add constraint territorial_reference_fields check(
  external_id is not null and length(trim(external_id)) between 1 and 160
  and document_sha256 is not null and region is not null and altitude_m is not null
  and private.valid_soil_fields(parameters)
) not valid;
grant execute on function private.valid_soil_fields(jsonb) to authenticated;

alter table public.commercial_products
  add column composition text,
  add column technical_sheet_url text check(technical_sheet_url ~ '^https://'),
  add column photo_url text check(photo_url ~ '^https://'),
  add column price numeric check(price>=0),
  add column currency text check(currency ~ '^[A-Z]{3}$'),
  add column contact_url text check(contact_url ~ '^https://'),
  add column approval_basis text,
  add column approved_at timestamptz,
  add column approved_by uuid references public.profiles on delete set null;
alter table public.commercial_products drop constraint commercial_products_status_check;
alter table public.commercial_products add constraint commercial_products_status_check check(status in ('draft','approved'));
revoke insert,update on public.commercial_products from authenticated;
grant insert(supplier_id,name,technical_notes,composition,technical_sheet_url,photo_url,price,currency,contact_url)
  on public.commercial_products to authenticated;
alter table public.commercial_agreements add constraint annual_sponsorship check (
  not sponsored or (starts_on is not null and ends_on=(starts_on + interval '1 year')::date - 1)
) not valid;

create function public.approve_commercial_product(p_id uuid,p_basis text)
returns public.commercial_products language plpgsql security definer set search_path='' as $$
declare saved public.commercial_products;
begin
  if not private.has_mvp_permission('commercial_approval') then
    raise exception 'Autorización reservada a la directiva' using errcode='42501';
  end if;
  if length(trim(coalesce(p_basis,''))) not between 1 and 10000 then
    raise exception 'Indica el respaldo técnico de la aprobación' using errcode='22023';
  end if;
  update public.commercial_products set status='approved',approval_basis=p_basis,approved_at=now(),approved_by=auth.uid()
    where id=p_id and status='draft' and length(trim(coalesce(composition,'')))>0 returning * into saved;
  if not found then raise exception 'Producto pendiente con composición requerido' using errcode='P0002'; end if;
  return saved;
end $$;
create policy approver_read_products on public.commercial_products for select to authenticated
  using(private.has_mvp_permission('commercial_approval'));

create function public.coffee_commercial_catalog()
returns table(id uuid, composition text, sponsored boolean, name text, photo_url text,
  technical_sheet_url text, price numeric, currency text, contact_url text)
language sql stable security definer set search_path='' as $$
  select p.id,p.composition,a.sponsored,
    case when a.sponsored then p.name end,
    case when a.sponsored then p.photo_url end,
    case when a.sponsored then p.technical_sheet_url end,
    case when a.sponsored then p.price end,
    case when a.sponsored then p.currency end,
    case when a.sponsored then p.contact_url end
  from public.commercial_products p cross join lateral (
    select exists(select 1 from public.commercial_agreements l where l.product_id=p.id
      and l.sponsored and current_date between l.starts_on and l.ends_on
      and l.ends_on=(l.starts_on+interval '1 year')::date-1) as sponsored
  ) a
  where p.status='approved' and auth.uid() is not null;
$$;
revoke all on function public.approve_commercial_product(uuid,text),public.coffee_commercial_catalog() from public,anon;
grant execute on function public.approve_commercial_product(uuid,text),public.coffee_commercial_catalog() to authenticated;
