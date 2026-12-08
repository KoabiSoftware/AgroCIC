create or replace function private.can_use_own_field() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid()
    and account_status='active' and role in ('farmer','admin'));
$$;

create function private.check_account_parcel_order() returns trigger
language plpgsql security definer set search_path='' as $$
declare other_limit integer;
begin
  select parcel_limit into other_limit
    from public.account_modalities
    where code=case new.code when 'free' then 'premium' else 'free' end
    for no key update;
  if (new.code='free' and new.parcel_limit>other_limit)
    or (new.code='premium' and new.parcel_limit<other_limit) then
    raise exception 'El cupo Gratuito no puede superar el cupo Premium.' using errcode='22023';
  end if;
  return new;
end $$;
create trigger check_account_parcel_order before update of parcel_limit on public.account_modalities
  for each row execute function private.check_account_parcel_order();

create function public.persist_agronomic_calculation(p_value jsonb)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare candidate public.agronomic_calculations;
declare saved public.agronomic_calculations;
begin
  candidate:=jsonb_populate_record(null::public.agronomic_calculations,p_value);
  perform pg_advisory_xact_lock(hashtextextended(candidate.crop_id::text,0));
  select * into saved from public.agronomic_calculations
    where crop_id=candidate.crop_id and requested_by=candidate.requested_by
      and status=candidate.status
      and parent_id is not distinct from candidate.parent_id
      and formula_version_id is not distinct from candidate.formula_version_id
      and plan_revision is not distinct from candidate.plan_revision
      and result is not distinct from candidate.result
      and input_snapshot=candidate.input_snapshot
    order by created_at desc,id limit 1;
  if found then return saved; end if;
  insert into public.agronomic_calculations(crop_id,requested_by,formula_version_id,plan_revision,parent_id,status,input_snapshot,result)
    values(candidate.crop_id,candidate.requested_by,candidate.formula_version_id,candidate.plan_revision,candidate.parent_id,
      candidate.status,candidate.input_snapshot,candidate.result) returning * into saved;
  return saved;
end $$;
revoke all on function public.persist_agronomic_calculation(jsonb) from public,anon,authenticated;
grant execute on function public.persist_agronomic_calculation(jsonb) to service_role;

create or replace function public.request_agronomic_calculation(p_crop_id uuid,p_analysis_id uuid default null,p_parent_id uuid default null)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare plot public.crops;
declare analysis public.soil_analyses;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into strict plot from public.crops where id=p_crop_id;
  if not exists(select 1 from public.crop_types where id=plot.crop_type_id and slug='cafe') then
    raise exception 'Cálculo disponible para café' using errcode='23514';
  end if;
  if p_analysis_id is not null then
    select * into strict analysis from public.soil_analyses where id=p_analysis_id and crop_id=p_crop_id;
  end if;
  if p_parent_id is not null and not exists(select 1 from public.agronomic_calculations where id=p_parent_id and crop_id=p_crop_id) then
    raise exception 'Versión anterior no válida' using errcode='23514';
  end if;
  return public.persist_agronomic_calculation(jsonb_build_object(
    'crop_id',p_crop_id,'requested_by',auth.uid(),'parent_id',p_parent_id,'status','pending_configuration',
    'input_snapshot',jsonb_build_object('parcel',to_jsonb(plot),'soil_analysis',case when p_analysis_id is not null then to_jsonb(analysis) end,
    'activities',coalesce((select jsonb_agg(to_jsonb(a) order by performed_at,id)
      from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'),'[]'::jsonb))));
end $$;

create table public.account_plan_offers (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check(slug~'^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=60),
  name text not null check(length(btrim(name)) between 2 and 100),
  price numeric(10,2) check(price>=0),
  periodicity text check(periodicity in ('monthly','yearly','one_time')),
  benefits text[] not null check(cardinality(benefits) between 0 and 20),
  parcel_limit integer not null check(parcel_limit>0),
  message_limit integer not null check(message_limit>=0),
  analysis_limit integer not null check(analysis_limit>=0),
  revision bigint not null default 1,
  published_snapshot jsonb,
  published_at timestamptz,
  archived_at timestamptz,
  edited_at timestamptz not null default now(),
  check((published_snapshot is null)=(published_at is null))
);
alter table public.account_plan_offers enable row level security;
revoke all on public.account_plan_offers from public,anon,authenticated;
grant select on public.account_plan_offers to authenticated;
create policy account_plan_offers_admin_read on public.account_plan_offers
  for select to authenticated using(private.is_admin());

create function public.list_published_account_offers() returns setof jsonb
language sql stable security definer set search_path='' as $$
  select case when archived_at is null then published_snapshot
    else jsonb_build_object('slug',slug,'archived',true) end
    from public.account_plan_offers where
      (archived_at is null and published_snapshot is not null) or
      (archived_at is not null and slug in ('free','premium')) order by published_at,slug;
$$;
revoke all on function public.list_published_account_offers() from public;
grant execute on function public.list_published_account_offers() to anon,authenticated;

create function public.save_account_plan_offer(p_id uuid,p_revision bigint,p_action text,p_values jsonb,p_reason text)
returns public.account_plan_offers language plpgsql security definer set search_path='' as $$
declare change public.account_plan_offers;
declare saved public.account_plan_offers;
begin
  if not private.is_admin() then raise exception 'Operación reservada a administración.' using errcode='42501'; end if;
  if p_action is null or p_action not in ('save','publish','archive') then
    raise exception 'Operación de oferta inválida.' using errcode='22023';
  end if;
  if p_id is not null then
    select * into strict saved from public.account_plan_offers where id=p_id for update;
    if saved.revision is distinct from p_revision or saved.archived_at is not null then
      raise exception 'La oferta cambió o fue archivada. Actualiza la pantalla.' using errcode='22023';
    end if;
  end if;
  if p_action='save' then
    change:=jsonb_populate_record(null::public.account_plan_offers,p_values);
    if exists(select 1 from unnest(change.benefits) item where item is null or length(btrim(item)) not between 1 and 220) then
      raise exception 'Cada beneficio necesita entre 1 y 220 caracteres.' using errcode='22023';
    end if;
    if p_id is null then
      insert into public.account_plan_offers(slug,name,price,periodicity,benefits,parcel_limit,message_limit,analysis_limit)
        values(change.slug,btrim(change.name),change.price,change.periodicity,change.benefits,change.parcel_limit,
          change.message_limit,change.analysis_limit) returning * into saved;
    else
      update public.account_plan_offers set name=btrim(change.name),price=change.price,periodicity=change.periodicity,
        benefits=change.benefits,parcel_limit=change.parcel_limit,message_limit=change.message_limit,
        analysis_limit=change.analysis_limit,revision=revision+1,edited_at=now()
        where id=p_id returning * into saved;
    end if;
  else
    if p_id is null or coalesce(length(btrim(p_reason)),0)<5 then
      raise exception 'Selecciona una oferta e indica el motivo de la decisión.' using errcode='22023';
    end if;
    if p_action='publish' then
      if saved.price is null or (saved.price>0 and saved.periodicity is null) or cardinality(saved.benefits)=0 then
        raise exception 'Completa el precio confirmado, la periodicidad si corresponde y los beneficios.' using errcode='22023';
      end if;
      if saved.slug in ('free','premium') and not exists(select 1 from public.account_modalities
        where code=saved.slug and parcel_limit=saved.parcel_limit) then
        raise exception 'El cupo de la oferta debe coincidir con el cupo vigente de esta modalidad.' using errcode='22023';
      end if;
      update public.account_plan_offers set
        published_snapshot=jsonb_build_object('slug',slug,'name',name,'price',price,'periodicity',periodicity,'benefits',benefits,
          'parcel_limit',parcel_limit,'message_limit',message_limit,'analysis_limit',analysis_limit),
        published_at=now(),revision=revision+1 where id=p_id returning * into saved;
    else
      update public.account_plan_offers set archived_at=now(),revision=revision+1 where id=p_id returning * into saved;
    end if;
    insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'account_offer_'||p_action,saved.id,
      jsonb_build_object('revision',saved.revision,'reason',btrim(p_reason)));
  end if;
  return saved;
end $$;
revoke all on function public.save_account_plan_offer(uuid,bigint,text,jsonb,text) from public,anon;
grant execute on function public.save_account_plan_offer(uuid,bigint,text,jsonb,text) to authenticated;
