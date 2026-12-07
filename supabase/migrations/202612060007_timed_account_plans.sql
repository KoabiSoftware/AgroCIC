alter table public.profiles add column premium_from date, add column premium_until date,
  add column premium_assignment_id uuid,
  add constraint paired_premium_dates check (
    (premium_from is null and premium_until is null and premium_assignment_id is null) or
    (premium_from is not null and premium_until is not null and premium_assignment_id is not null and premium_from<=premium_until)
  );

create function private.effective_account_plan(base text, starts date, ends date) returns text
language sql stable set search_path='' as $$
  select case when (now() at time zone 'America/Lima')::date between starts and ends then 'premium' else base end;
$$;
revoke all on function private.effective_account_plan(text,date,date) from public,anon;
grant execute on function private.effective_account_plan(text,date,date) to authenticated;

create function public.my_account_profile() returns jsonb language sql stable set search_path='' as $$
  select to_jsonb(p)||jsonb_build_object('modality',private.effective_account_plan(p.modality,p.premium_from,p.premium_until))
  from public.profiles p where p.id=auth.uid() and p.account_status='active';
$$;
revoke all on function public.my_account_profile() from public,anon;
grant execute on function public.my_account_profile() to authenticated;

create function public.admin_account_plans() returns table(id uuid,modality text,premium_from date,premium_until date)
language sql stable security definer set search_path='' as $$
  select p.id,private.effective_account_plan(p.modality,p.premium_from,p.premium_until),p.premium_from,p.premium_until
  from public.profiles p where p.account_status<>'removed' and private.is_admin()
  order by p.created_at desc,p.id limit 1000;
$$;
revoke all on function public.admin_account_plans() from public,anon;
grant execute on function public.admin_account_plans() to authenticated;

create function public.admin_assign_account_plan(target uuid, plan text, starts date default null, ends date default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare account public.profiles; assignment uuid; today date:=(now() at time zone 'America/Lima')::date;
begin
  if not private.is_admin() then raise exception 'Operación no autorizada' using errcode='42501'; end if;
  if plan is null or plan not in ('premium','free') or
    (plan='premium' and (starts is null or ends is null or starts>ends or ends<today)) or
    (plan='free' and (starts is not null or ends is not null)) then
    raise exception 'Revisa las fechas de vigencia del plan.' using errcode='22023';
  end if;
  select * into account from public.profiles p where id=target and account_status<>'removed' for update;
  if not found then raise exception 'Cuenta no encontrada.' using errcode='P0002'; end if;
  if plan='premium' and account.premium_from=starts and account.premium_until=ends then return account.premium_assignment_id; end if;
  if plan='free' and account.modality='free' and account.premium_assignment_id is null then return null; end if;
  if plan='premium' then assignment:=gen_random_uuid(); end if;
  update public.profiles set modality='free',premium_from=starts,premium_until=ends,premium_assignment_id=assignment where id=target;
  insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'admin_account_plan_assigned',target,
    jsonb_build_object('plan',plan,'from',starts,'until',ends,'assignment',assignment,'previous',account.premium_assignment_id));
  insert into public.notifications(user_id,title,body,target_type,target_id) values(target,
    case when plan='premium' then 'Acceso a Premium' else 'Tu plan cambió a Gratuito' end,
    case when plan='premium' then format('El administrador te dio acceso a Premium desde el %s hasta el %s.',to_char(starts,'DD/MM/YYYY'),to_char(ends,'DD/MM/YYYY'))
      else 'El administrador actualizó tu cuenta al plan Gratuito.' end,'account_plan',assignment);
  return assignment;
end;
$$;
revoke all on function public.admin_assign_account_plan(uuid,text,date,date) from public,anon;
grant execute on function public.admin_assign_account_plan(uuid,text,date,date) to authenticated;

create or replace function public.switch_to_free_plan() returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account public.profiles; max_plots integer;
begin
  select * into account from public.profiles where id=actor and account_status='active' for update;
  if not found then raise exception 'Cuenta no autorizada' using errcode='42501'; end if;
  if account.modality='free' and account.premium_assignment_id is null then return 'free'; end if;
  select parcel_limit into max_plots from public.account_modalities where code='free' for share;
  if max_plots is null then
    raise exception 'El cupo del plan Gratuito está pendiente de configuración.' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=actor and archived_at is null)>max_plots then
    raise exception 'Archiva las parcelas que exceden el cupo del plan Gratuito antes de cambiar.' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  update public.profiles set modality='free',premium_from=null,premium_until=null,premium_assignment_id=null where id=actor;
  insert into public.audit_log(actor_id,action,entity_id,details) values(actor,'account_plan_changed',actor,
    jsonb_build_object('from',private.effective_account_plan(account.modality,account.premium_from,account.premium_until),'to','free','previous',account.premium_assignment_id));
  return 'free';
end;
$$;

create or replace function private.is_premium_farmer() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_status='active'
    and private.effective_account_plan(p.modality,p.premium_from,p.premium_until)='premium');
$$;

create or replace function private.check_plot_enrollment() returns trigger language plpgsql security definer set search_path='' as $$
declare max_plots integer;
begin
  if tg_op='UPDATE' and (old.archived_at is null or new.archived_at is not null) then return new; end if;
  if auth.uid() is not null and (new.owner_id<>auth.uid() or not private.can_use_own_field()) then
    raise exception 'Parcela no autorizada' using errcode='42501';
  end if;
  perform 1 from public.profiles where id=new.owner_id for update;
  if tg_op='INSERT' and not exists(select 1 from public.crop_types where id=new.crop_type_id and slug='cafe' and active) then
    raise exception 'El registro está disponible para café' using errcode='23514';
  end if;
  if new.archived_at is not null then return new; end if;
  select m.parcel_limit into max_plots from public.profiles p join public.account_modalities m
    on m.code=private.effective_account_plan(p.modality,p.premium_from,p.premium_until) where p.id=new.owner_id;
  if max_plots is null then
    raise exception 'Límite de parcelas pendiente de configuración' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=new.owner_id and archived_at is null)>=max_plots then
    raise exception 'Límite de parcelas alcanzado' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  return new;
end;
$$;

create trigger admin_account_plan_changed after update of modality,premium_from,premium_until on public.profiles
  for each statement execute function private.bump_admin_accounts();
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) and not exists (
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications'
  ) then alter publication supabase_realtime add table public.notifications; end if;
end;
$$;
