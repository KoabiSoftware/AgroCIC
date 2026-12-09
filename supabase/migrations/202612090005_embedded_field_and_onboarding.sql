create or replace function private.can_use_own_field() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles
    where id=auth.uid() and account_status='active'
      and role in ('farmer','agronomist','admin'));
$$;

update public.landing_settings
set images='{"auth":"auth-coffee-sunrise.webp","empty_parcel":"first-parcel.webp"}'::jsonb || images
where id;
