alter table public.profiles add column account_status text not null default 'active'
  check (account_status in ('active','paused','removed'));

create or replace function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and account_status='active');
$$;

create function private.account_has_access() returns boolean language sql stable security definer set search_path='' as $$
  select not exists(select 1 from public.profiles where id=auth.uid() and account_status<>'active');
$$;
revoke all on function private.account_has_access() from public;
grant execute on function private.account_has_access() to authenticated;

-- Old access tokens must not keep the Data API or private Storage available after suspension.
create function public.require_active_account() returns void language plpgsql security definer set search_path='' as $$
begin
  if current_setting('role',true)='authenticated' and not private.account_has_access() then
    raise exception 'La cuenta no tiene acceso a AgroCIC. Contacta a administración.' using errcode='42501',detail='ACCOUNT_INACTIVE';
  end if;
end;
$$;
do $$
begin
  if exists(select 1 from pg_db_role_setting s cross join lateral unnest(s.setconfig) c
    where s.setrole='authenticator'::regrole and (s.setdatabase=0 or s.setdatabase=(select oid from pg_database where datname=current_database()))
      and c like 'pgrst.db_pre_request=%' and c<>'pgrst.db_pre_request=public.require_active_account') then
    raise exception 'Hay un filtro PostgREST existente; integra la comprobación de cuentas antes de aplicar esta migración.';
  end if;
end;
$$;
alter role authenticator set pgrst.db_pre_request='public.require_active_account';
notify pgrst, 'reload config';

create policy account_access_private_storage on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('agrocic-media','agrocic-soil') or (select private.account_has_access()))
  with check (bucket_id not in ('agrocic-media','agrocic-soil') or (select private.account_has_access()));

create or replace function private.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare assigned_role text := new.raw_app_meta_data->>'agrocic_initial_role';
begin
  insert into public.profiles(id,full_name,phone,role) values(new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name',''),120),
    case when assigned_role in ('farmer','agronomist','admin') then left(new.raw_user_meta_data->>'phone',32) end,
    case when assigned_role in ('farmer','agronomist','admin') then assigned_role else 'farmer' end);
  return new;
end;
$$;

create function private.apply_managed_account_role() returns trigger language plpgsql security definer set search_path='' as $$
declare assigned_role text := new.raw_app_meta_data->>'agrocic_initial_role';
begin
  -- Supabase Auth can persist app_metadata after creating the base auth row.
  if old.raw_app_meta_data->>'agrocic_initial_role' is distinct from assigned_role
    and assigned_role in ('farmer','agronomist','admin') then
    update public.profiles set role=assigned_role,
      phone=left(new.raw_user_meta_data->>'phone',32) where id=new.id and account_status='active';
  end if;
  return new;
end;
$$;
create trigger apply_managed_account_role after update of raw_app_meta_data on auth.users
  for each row execute function private.apply_managed_account_role();

create or replace function private.protect_last_admin() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.role='admin' and old.account_status='active' then
    if tg_op='UPDATE' and new.role='admin' and new.account_status='active' then return new; end if;
    perform pg_advisory_xact_lock(746299,1);
    if not exists(select 1 from public.profiles where role='admin' and account_status='active' and id<>old.id) then
      raise exception 'Debe quedar al menos un administrador activo.' using errcode='23514';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger keep_last_active_admin before update of role,account_status on public.profiles
  for each row execute function private.protect_last_admin();

create function public.admin_accounts() returns table(id uuid,full_name text,phone text,role text,email text,account_status text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  return query select p.id,p.full_name,p.phone,p.role,u.email::text,p.account_status,p.created_at
    from public.profiles p join auth.users u on p.id=u.id where p.account_status<>'removed' order by p.created_at desc,p.id limit 1000;
end;
$$;

create function public.admin_update_account(p_user_id uuid,p_name text default null,p_phone text default null,p_role text default null,p_status text default null)
returns public.profiles language plpgsql security definer set search_path='' as $$
declare account public.profiles;
begin
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(746299,1);
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  select * into account from public.profiles where id=p_user_id and account_status<>'removed' for update;
  if not found then raise exception 'Cuenta no encontrada' using errcode='P0002'; end if;
  if p_status is not null then
    if p_status not in ('active','paused','removed') or p_user_id=auth.uid() then
      raise exception 'Gestiona el estado desde otra cuenta de administración.' using errcode='23514';
    end if;
    if account.account_status=p_status then return account; end if;
    update public.profiles set account_status=p_status where id=p_user_id returning * into account;
    update auth.users set banned_until=case when p_status='active' then null else now()+interval '100 years' end where id=p_user_id;
    if p_status<>'active' then delete from auth.sessions where user_id=p_user_id; end if;
  else
    if p_name is null or btrim(p_name)='' or p_role is null or p_role not in ('admin','agronomist','farmer') then
      raise exception 'Indica un nombre y un rol válidos.' using errcode='23514';
    end if;
    if account.role<>p_role then perform public.set_user_role(p_user_id,p_role); end if;
    update public.profiles set full_name=btrim(p_name),phone=nullif(btrim(p_phone),'') where id=p_user_id returning * into account;
  end if;
  insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),
    case when p_status is null then 'profile.updated' else 'profile.access_changed' end,p_user_id,
    jsonb_build_object('role',account.role,'account_status',account.account_status));
  return account;
end;
$$;
revoke all on function public.admin_accounts(),public.admin_update_account(uuid,text,text,text,text) from public,anon;
grant execute on function public.admin_accounts(),public.admin_update_account(uuid,text,text,text,text) to authenticated;

create table public.admin_accounts_revision (id boolean primary key default true check(id), revision bigint not null default 0);
insert into public.admin_accounts_revision default values;
alter table public.admin_accounts_revision enable row level security;
revoke all on public.admin_accounts_revision from public,anon,authenticated;
grant select on public.admin_accounts_revision to authenticated;
create policy admin_accounts_revision_read on public.admin_accounts_revision for select to authenticated using ((select private.is_admin()));
create function private.bump_admin_accounts() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.admin_accounts_revision set revision=revision+1 where id;
  return null;
end;
$$;
create trigger admin_accounts_changed after insert or update of full_name,phone,role,account_status or delete on public.profiles
  for each statement execute function private.bump_admin_accounts();
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.admin_accounts_revision;
  end if;
end;
$$;
