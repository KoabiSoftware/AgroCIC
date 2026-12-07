create function public.account_dashboard() returns jsonb language sql stable set search_path='' as $$
  with professional as materialized (select public.professional_dashboard() as metrics),
  owned_plots as materialized (
    select id from public.crops where owner_id=auth.uid() and archived_at is null
  )
  select metrics || jsonb_build_object('field',jsonb_build_object(
    'plots',(select count(*) from owned_plots),
    'reports',(select count(*) from public.reports r join owned_plots p on p.id=r.crop_id where r.owner_id=auth.uid()),
    'activities',(select count(*) from public.activities a join owned_plots p on p.id=a.crop_id where a.owner_id=auth.uid()),
    'pending_tasks',(select count(*) from public.tasks t join owned_plots p on p.id=t.crop_id
      where t.owner_id=auth.uid() and t.status in ('pending','partial'))
  )) from professional where metrics is not null;
$$;
revoke all on function public.account_dashboard() from public,anon;
grant execute on function public.account_dashboard() to authenticated;

create or replace function private.notify_dashboard_change() returns trigger language plpgsql security definer set search_path='' as $$
declare before_row jsonb; after_row jsonb; affected uuid[]; staff uuid[]; owners uuid[];
begin
  if tg_op<>'INSERT' then before_row:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then after_row:=to_jsonb(new); end if;
  if tg_table_name='crops' then
    affected:=array[(before_row->>'id')::uuid,(after_row->>'id')::uuid];
  else
    affected:=array[(before_row->>'crop_id')::uuid,(after_row->>'crop_id')::uuid];
  end if;
  staff:=array[(before_row->>'agronomist_id')::uuid,(after_row->>'agronomist_id')::uuid];
  owners:=array[(before_row->>'owner_id')::uuid,(after_row->>'owner_id')::uuid];
  insert into public.professional_dashboard_revision(user_id)
    select p.id from public.profiles p where p.account_status='active' and p.role in ('admin','agronomist') and (
      p.id=any(owners) or (tg_table_name not in ('activities','tasks') and (p.role='admin' or p.id=any(staff) or
        exists(select 1 from public.assignments a where a.agronomist_id=p.id and a.crop_id=any(affected)))))
      order by p.id
    on conflict(user_id) do update set revision=professional_dashboard_revision.revision+1;
  return null;
end;
$$;
create trigger notify_dashboard_activities after insert or delete or update of crop_id on public.activities
  for each row execute function private.notify_dashboard_change();
create trigger notify_dashboard_tasks after insert or delete or update of status,crop_id on public.tasks
  for each row execute function private.notify_dashboard_change();

create function public.switch_to_free_plan() returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); previous text; max_plots integer;
begin
  -- Share the account lock used by enrollment and parcel restoration.
  select modality into previous from public.profiles where id=actor and account_status='active' for update;
  if not found then raise exception 'Cuenta no autorizada' using errcode='42501'; end if;
  if previous='free' then return previous; end if;
  select parcel_limit into max_plots from public.account_modalities where code='free' for share;
  if max_plots is null then
    raise exception 'El cupo del plan Gratuito está pendiente de configuración.' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=actor and archived_at is null)>max_plots then
    raise exception 'Archiva las parcelas que exceden el cupo del plan Gratuito antes de cambiar.' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  update public.profiles set modality='free' where id=actor;
  insert into public.audit_log(actor_id,action,entity_id,details)
    values(actor,'account_plan_changed',actor,jsonb_build_object('from',previous,'to','free'));
  return 'free';
end;
$$;
revoke all on function public.switch_to_free_plan() from public,anon;
grant execute on function public.switch_to_free_plan() to authenticated;

create function private.can_use_own_field() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and account_status='active');
$$;
revoke all on function private.can_use_own_field() from public,anon;
grant execute on function private.can_use_own_field() to authenticated;

create or replace function private.can_read_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.crops c where c.id=p_crop_id and (
    (c.owner_id=auth.uid() and private.can_use_own_field()) or private.is_admin()
    or exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id
      where a.crop_id=c.id and a.agronomist_id=auth.uid() and p.role='agronomist')
  ));
$$;
create or replace function private.owns_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select private.can_use_own_field() and exists(select 1 from public.crops
    where id=p_crop_id and owner_id=auth.uid() and archived_at is null);
$$;
alter policy crops_read on public.crops using (
  (owner_id=auth.uid() and private.can_use_own_field()) or private.can_read_crop(id)
);
alter policy crops_insert on public.crops with check (
  owner_id=auth.uid() and private.can_use_own_field() and exists(select 1 from public.crop_types where id=crop_type_id and active)
);
alter policy crops_update on public.crops using (owner_id=auth.uid() and private.can_use_own_field())
  with check (owner_id=auth.uid() and private.can_use_own_field());

create or replace function private.check_plot_enrollment() returns trigger
language plpgsql security definer set search_path='' as $$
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
  select m.parcel_limit into max_plots from public.profiles p join public.account_modalities m on m.code=p.modality where p.id=new.owner_id;
  if max_plots is null then
    raise exception 'Límite de parcelas pendiente de configuración' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=new.owner_id and archived_at is null)>=max_plots then
    raise exception 'Límite de parcelas alcanzado' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  return new;
end;
$$;
