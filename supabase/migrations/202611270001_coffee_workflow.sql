-- Preserve existing plots and their histories. Restrict new enrollment only.
update public.crop_types set active = (slug = 'cafe');

create function private.is_farmer() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='farmer');
$$;
revoke all on function private.is_farmer() from public,anon;
grant execute on function private.is_farmer() to authenticated;

create or replace function private.can_read_crop(p_crop_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.crops c where c.id=p_crop_id and (
    (c.owner_id=auth.uid() and private.is_farmer())
    or private.is_admin()
    or exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id
      where a.crop_id=c.id and a.agronomist_id=auth.uid() and p.role='agronomist')
  ));
$$;
create or replace function private.owns_crop(p_crop_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_farmer() and exists (
    select 1 from public.crops where id=p_crop_id and owner_id=auth.uid() and archived_at is null
  );
$$;
alter policy crops_read on public.crops using (
  (owner_id=auth.uid() and private.is_farmer()) or private.can_read_crop(id)
);
alter policy crops_insert on public.crops with check (
  owner_id=auth.uid() and private.is_farmer() and exists(select 1 from public.crop_types where id=crop_type_id and active)
);
alter policy crops_update on public.crops using (owner_id=auth.uid() and private.is_farmer())
with check (owner_id=auth.uid() and private.is_farmer());
alter policy catalog_public on public.crop_types using (active and slug='cafe');


create table public.account_modalities (
  code text primary key check (code in ('free','premium')),
  parcel_limit integer check (parcel_limit > 0),
  message_limit integer check (message_limit >= 0),
  benefits text not null default '',
  check (code <> 'free' or parcel_limit is not distinct from 1)
);
insert into public.account_modalities(code, parcel_limit) values ('free',1),('premium',null);
alter table public.profiles add column modality text not null default 'free' references public.account_modalities(code);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  modality text not null references public.account_modalities(code),
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status = 'draft')
);

create function private.check_plot_enrollment() returns trigger
language plpgsql security definer set search_path='' as $$
declare max_plots integer;
begin
  if tg_op = 'UPDATE' then
    if old.archived_at is null or new.archived_at is not null then return new; end if;
  end if;
  if auth.uid() is not null and (new.owner_id <> auth.uid() or not private.is_farmer()) then
    raise exception 'Parcela no autorizada' using errcode='42501';
  end if;
  -- Serialize all quota checks for an account, including concurrent restores.
  perform 1 from public.profiles where id=new.owner_id for update;
  if tg_op = 'INSERT' and not exists (
    select 1 from public.crop_types where id=new.crop_type_id and slug='cafe' and active
  ) then raise exception 'El registro está disponible para café' using errcode='23514'; end if;
  if new.archived_at is not null then return new; end if;
  select m.parcel_limit into max_plots from public.profiles p
    join public.account_modalities m on m.code=p.modality where p.id=new.owner_id;
  if max_plots is null then
    raise exception 'Límite de parcelas pendiente de configuración' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=new.owner_id and archived_at is null) >= max_plots then
    raise exception 'Límite de parcelas alcanzado' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  return new;
end $$;
create trigger check_plot_enrollment before insert or update of archived_at on public.crops
for each row execute function private.check_plot_enrollment();

create table public.soil_analyses (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null,
  owner_id uuid not null,
  original_path text not null unique references public.media_files(path),
  source text check (char_length(source)<=300),
  sampled_on date,
  extraction_status text not null default 'pending' check (extraction_status in ('pending','extracted','unreadable','unavailable')),
  extracted_parameters jsonb check (jsonb_typeof(extracted_parameters)='array'),
  extracted_text text check (char_length(extracted_text)<=100000),
  review_status text not null default 'pending' check (review_status = 'pending'),
  created_at timestamptz not null default now(),
  foreign key (crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);

create table public.soil_references (
  id uuid primary key default gen_random_uuid(),
  source text not null check (char_length(trim(source))>0),
  sampled_on date,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  parameters jsonb not null check (jsonb_typeof(parameters)='array'),
  review_status text not null default 'pending' check (review_status in ('pending','reviewed')),
  created_at timestamptz not null default now()
);
create index soil_reference_location on public.soil_references(latitude,longitude);

create table public.agronomic_formula_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  input_schema jsonb not null default '{}',
  parameters jsonb not null default '{}',
  status text not null default 'draft' check (status = 'draft'),
  created_at timestamptz not null default now()
);
create table public.agronomic_calculations (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  requested_by uuid references public.profiles on delete set null,
  formula_version_id uuid references public.agronomic_formula_versions,
  parent_id uuid references public.agronomic_calculations on delete cascade,
  input_snapshot jsonb not null,
  result jsonb,
  status text not null default 'pending_configuration' check (status = 'pending_configuration'),
  created_at timestamptz not null default now(),
  check (result is null and formula_version_id is null)
);
create table public.stage_questionnaire_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  definition jsonb not null default '{}',
  status text not null default 'draft' check (status='draft')
);
create table public.stage_questionnaire_responses (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  version_id uuid not null references public.stage_questionnaire_versions,
  answers jsonb not null,
  created_at timestamptz not null default now()
);
create table public.laboratory_followups (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  analysis_id uuid references public.soil_analyses on delete set null,
  status text not null default 'draft' check (status='draft'),
  created_at timestamptz not null default now()
);

create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  author_role text check (author_role in ('farmer','agronomist','admin')),
  body text not null check (char_length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  unique (id,crop_id)
);
create index case_message_history on public.case_messages(crop_id,created_at,id);
create table public.case_message_receipts (
  message_id uuid not null,
  crop_id uuid not null,
  reader_id uuid not null default auth.uid() references public.profiles on delete cascade,
  read_at timestamptz not null default now(),
  primary key(message_id,reader_id),
  foreign key(message_id,crop_id) references public.case_messages(id,crop_id) on delete cascade
);
create table public.case_proposals (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  analysis_id uuid references public.soil_analyses on delete cascade,
  kind text not null check (kind in ('observation','correction')),
  justification text not null check (char_length(trim(justification)) between 1 and 10000),
  proposed_values jsonb not null default '{}',
  status text not null default 'pending' check (status='pending'),
  created_at timestamptz not null default now()
);

create table public.production_records (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  harvested_on date not null,
  quantity numeric not null check (quantity>0 and quantity<=1000000000),
  unit text not null check(char_length(trim(unit)) between 1 and 40),
  notes text not null default '' check(char_length(notes)<=10000),
  created_at timestamptz not null default now()
);
create table public.library_entries (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null check (category in ('pest','disease','deficiency')),
  symptoms text not null default '',
  body text not null,
  source text not null check (char_length(trim(source))>0),
  image_path text unique check (image_path ~ '^[a-f0-9-]{36}\.webp$'),
  image text check (image ~ '^[a-z0-9-]+\.webp$'),
  reviewed_at timestamptz,
  published boolean not null default false,
  check (not published or (reviewed_at is not null and char_length(trim(body))>0))
);
create table public.commercial_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 200)
);
create table public.commercial_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.commercial_suppliers,
  name text not null check (char_length(trim(name)) between 1 and 200),
  technical_notes text,
  status text not null default 'draft' check (status='draft')
);
create table public.commercial_agreements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.commercial_products,
  sponsored boolean not null default false,
  starts_on date,
  ends_on date,
  status text not null default 'draft' check (status='draft'),
  check (ends_on >= starts_on)
);

-- Apply explicit grants even on installations with permissive default privileges.
do $$
declare target text;
begin
  foreach target in array array['account_modalities','subscriptions','soil_analyses','soil_references',
    'agronomic_formula_versions','agronomic_calculations','stage_questionnaire_versions',
    'stage_questionnaire_responses','laboratory_followups','case_messages','case_message_receipts',
    'case_proposals','production_records','library_entries','commercial_suppliers',
    'commercial_products','commercial_agreements'] loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated', target);
  end loop;
  foreach target in array array['soil_analyses','agronomic_calculations','stage_questionnaire_responses',
    'laboratory_followups','case_messages','case_message_receipts','case_proposals','production_records'] loop
    execute format('grant select on public.%I to authenticated', target);
    execute format('create policy crop_read on public.%I for select to authenticated using (private.can_read_crop(crop_id))',target);
  end loop;
  foreach target in array array['soil_references','agronomic_formula_versions','stage_questionnaire_versions',
    'commercial_suppliers','commercial_products','commercial_agreements','library_entries','subscriptions','account_modalities'] loop
    execute format('grant select, insert, update on public.%I to authenticated', target);
    execute format('create policy admin_manage on public.%I for all to authenticated using (private.is_admin()) with check (private.is_admin())',target);
  end loop;
end $$;
create policy modality_read on public.account_modalities for select to authenticated using (true);
create policy subscription_read on public.subscriptions for select to authenticated using (user_id=auth.uid());
create policy released_library on public.library_entries for select to authenticated using (published and reviewed_at is not null);

grant insert(crop_id,body) on public.case_messages to authenticated;
create policy write_message on public.case_messages for insert to authenticated with check (
  author_id=auth.uid() and (private.owns_crop(crop_id) or private.can_review_crop(crop_id))
);
grant insert(message_id,crop_id) on public.case_message_receipts to authenticated;
create policy read_message on public.case_message_receipts for insert to authenticated with check (
  reader_id=auth.uid() and private.can_read_crop(crop_id)
);
grant insert(crop_id,analysis_id,kind,justification,proposed_values) on public.case_proposals to authenticated;
create policy propose_case_change on public.case_proposals for insert to authenticated with check (
  (private.can_review_crop(crop_id) or (private.owns_crop(crop_id) and analysis_id is not null))
  and (analysis_id is null or exists (select 1 from public.soil_analyses a where a.id=analysis_id and a.crop_id=case_proposals.crop_id))
);
grant insert(crop_id,harvested_on,quantity,unit,notes) on public.production_records to authenticated;
create policy production_insert on public.production_records for insert to authenticated with check (private.owns_crop(crop_id));

-- Keep application history immutable, and validate new application details.
create function private.validate_new_activity() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.task_id is not null and not exists (
    select 1 from public.tasks where id=new.task_id and category=new.category
  ) then raise exception 'La categoría debe coincidir con la tarea' using errcode='23514'; end if;
  if new.category='fertilization' and new.status<>'skipped' and (
    jsonb_typeof(new.details->'product') is distinct from 'string' or
    nullif(btrim(new.details->>'product'),'') is null or
    jsonb_typeof(new.details->'quantity') is distinct from 'number' or
    coalesce(new.details->>'unit','') not in ('kg','g','L','mL')
  ) then raise exception 'Registra producto, cantidad y unidad' using errcode='23514'; end if;
  if new.category='fertilization' and new.status<>'skipped' and (new.details->>'quantity')::numeric<=0 then
    raise exception 'Cantidad inválida' using errcode='23514';
  end if;
  if new.details ? 'expense' then
    if jsonb_typeof(new.details->'expense') is distinct from 'number'
      or coalesce(new.details->>'currency','') !~ '^[A-Z]{3}$' then
      raise exception 'Registra gasto y moneda válidos' using errcode='23514';
    end if;
    if (new.details->>'expense')::numeric < 0 then
      raise exception 'Gasto inválido' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger validate_activity before insert on public.activities for each row execute function private.validate_new_activity();

create function public.request_agronomic_calculation(p_crop_id uuid, p_analysis_id uuid default null, p_parent_id uuid default null)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare plot public.crops; analysis public.soil_analyses; calculation public.agronomic_calculations;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into strict plot from public.crops where id=p_crop_id;
  if not exists (select 1 from public.crop_types where id=plot.crop_type_id and slug='cafe') then
    raise exception 'Cálculo disponible para café' using errcode='23514';
  end if;
  if p_analysis_id is not null then
    select * into strict analysis from public.soil_analyses where id=p_analysis_id and crop_id=p_crop_id;
  end if;
  if p_parent_id is not null and not exists (select 1 from public.agronomic_calculations where id=p_parent_id and crop_id=p_crop_id) then
    raise exception 'Versión anterior no válida' using errcode='23514';
  end if;
  insert into public.agronomic_calculations(crop_id,requested_by,parent_id,input_snapshot)
  values (p_crop_id,auth.uid(),p_parent_id,jsonb_build_object(
    'parcel',to_jsonb(plot),
    'soil_analysis',case when p_analysis_id is not null then to_jsonb(analysis) end,
    'activities',coalesce((select jsonb_agg(to_jsonb(a) order by performed_at,id)
      from public.activities a where crop_id=p_crop_id and category='fertilization'),'[]'::jsonb)
  )) returning * into calculation;
  return calculation;
end $$;
revoke all on function public.request_agronomic_calculation(uuid,uuid,uuid) from public,anon;
grant execute on function public.request_agronomic_calculation(uuid,uuid,uuid) to authenticated;

-- Keep legacy plans readable. New case corrections are proposals rather than edits to approved plans.
revoke execute on function public.review_plan(uuid,text,text,jsonb) from authenticated;


insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('agrocic-library','agrocic-library',false,1048576,array['image/webp']);
create policy library_storage_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-library' and (private.is_admin() or exists (
    select 1 from public.library_entries entry where entry.image_path=name and entry.published and entry.reviewed_at is not null
  ))
);
create policy library_storage_manage on storage.objects for all to authenticated
using (bucket_id='agrocic-library' and private.is_admin())
with check (bucket_id='agrocic-library' and private.is_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('agrocic-soil','agrocic-soil',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']);
alter table public.soil_analyses drop constraint soil_analyses_original_path_fkey;
create policy soil_storage_insert on storage.objects for insert to authenticated
with check (bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text);
create policy soil_storage_read on storage.objects for select to authenticated
using (bucket_id='agrocic-soil' and (
  (storage.foldername(name))[1]=auth.uid()::text or
  exists (select 1 from public.soil_analyses a where a.original_path=name and private.can_read_crop(a.crop_id))
));
create policy soil_storage_cleanup on storage.objects for delete to authenticated
using (bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text
  and not exists (select 1 from public.soil_analyses a where a.original_path=name));

create function public.link_soil_analysis(p_crop_id uuid,p_path text,p_source text default null,p_sampled_on date default null)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare analysis public.soil_analyses;
begin
  if not private.owns_crop(p_crop_id) or split_part(p_path,'/',1) is distinct from auth.uid()::text or not exists (
    select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path
  ) then raise exception 'Archivo o parcela no autorizados' using errcode='42501'; end if;
  insert into public.soil_analyses(crop_id,owner_id,original_path,source,sampled_on)
  values (p_crop_id,auth.uid(),p_path,p_source,p_sampled_on) returning * into analysis;
  return analysis;
end $$;
revoke all on function public.link_soil_analysis(uuid,text,text,date) from public,anon;
grant execute on function public.link_soil_analysis(uuid,text,text,date) to authenticated;
grant select, update on public.soil_analyses to service_role;

create function private.check_message_entitlement() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select role into new.author_role from public.profiles where id=new.author_id;
  if new.author_role='farmer' and exists (select 1 from public.profiles where id=new.author_id and modality='premium') then
    raise exception 'Mensajes premium pendientes de configuración' using errcode='P0001', detail='MESSAGE_LIMIT_PENDING';
  end if;
  return new;
end $$;
create trigger check_message_entitlement before insert on public.case_messages for each row
execute function private.check_message_entitlement();


create table public.expense_records (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  incurred_on date not null,
  description text not null check (char_length(trim(description)) between 1 and 200),
  amount numeric not null check (amount>=0 and amount<=1000000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);
alter table public.expense_records enable row level security;
revoke all on public.expense_records from public,anon,authenticated;
grant select, insert(crop_id,incurred_on,description,amount,currency) on public.expense_records to authenticated;
create policy expense_read on public.expense_records for select to authenticated using (private.can_read_crop(crop_id));
create policy expense_insert on public.expense_records for insert to authenticated with check (private.owns_crop(crop_id));
grant insert(crop_id,analysis_id) on public.laboratory_followups to authenticated;
create policy draft_lab_followup on public.laboratory_followups for insert to authenticated with check (
  private.owns_crop(crop_id) and
  (analysis_id is null or exists (select 1 from public.soil_analyses a where a.id=analysis_id and a.crop_id=laboratory_followups.crop_id))
);


create table public.plan_versions (
  revision bigint generated always as identity primary key,
  plan_id uuid not null references public.plans on delete cascade,
  crop_id uuid not null references public.crops on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  snapshot jsonb not null,
  recorded_at timestamptz not null default now()
);
create index plan_version_history on public.plan_versions(plan_id,revision desc);
alter table public.plan_versions enable row level security;
revoke all on public.plan_versions from public,anon,authenticated;
grant select on public.plan_versions to authenticated;
create policy plan_version_read on public.plan_versions for select to authenticated using (private.can_read_crop(crop_id));
insert into public.plan_versions(plan_id,crop_id,actor_id,snapshot)
select id,crop_id,null,to_jsonb(p) from public.plans p;
create function private.snapshot_plan_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.plan_versions(plan_id,crop_id,actor_id,snapshot)
  values (new.id,new.crop_id,auth.uid(),to_jsonb(new));
  return new;
end $$;
create trigger snapshot_plan after insert or update on public.plans for each row
execute function private.snapshot_plan_change();

create function private.audit_workflow_insert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.audit_log(actor_id,action,entity_id,details)
  values (auth.uid(),tg_table_name||'.created',new.id,jsonb_build_object('crop_id',new.crop_id));
  return new;
end $$;
create trigger audit_soil_link after insert on public.soil_analyses for each row execute function private.audit_workflow_insert();
create trigger audit_case_proposal after insert on public.case_proposals for each row execute function private.audit_workflow_insert();
create trigger audit_calculation_request after insert on public.agronomic_calculations for each row execute function private.audit_workflow_insert();
create trigger audit_assignment after insert on public.assignments for each row execute function private.audit_workflow_insert();

create function public.parcel_record_totals(p_crop_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if not private.can_read_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  return jsonb_build_object(
    'expenses', (select coalesce(jsonb_agg(t order by currency),'[]') from (
      select currency,sum(amount) as total,count(*) as records from (
        select details->>'currency' as currency,(details->>'expense')::numeric as amount
        from public.activities where crop_id=p_crop_id and jsonb_typeof(details->'expense')='number'
          and coalesce(details->>'currency','') ~ '^[A-Z]{3}$'
        union all select e.currency,e.amount from public.expense_records e where crop_id=p_crop_id
      ) expenses group by currency
    ) t),
    'production', (select coalesce(jsonb_agg(t order by unit),'[]') from (
      select unit,sum(quantity) as total,count(*) as records
      from public.production_records where crop_id=p_crop_id group by unit
    ) t)
  );
end $$;
revoke all on function public.parcel_record_totals(uuid) from public,anon;
grant execute on function public.parcel_record_totals(uuid) to authenticated;