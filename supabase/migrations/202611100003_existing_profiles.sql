-- Accounts registered before the AgroCIC schema also need an application profile.
-- User metadata never chooses a role. Existing profiles and roles are preserved.
insert into public.profiles(id, full_name)
select id, left(coalesce(raw_user_meta_data->>'full_name', ''), 120)
from auth.users
on conflict(id) do nothing;

create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare result public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para preparar tu perfil' using errcode='42501';
  end if;
  insert into public.profiles(id, full_name)
  select id, left(coalesce(raw_user_meta_data->>'full_name', ''), 120)
  from auth.users where id=auth.uid()
  on conflict(id) do nothing;
  select * into result from public.profiles where id=auth.uid();
  if not found then
    raise exception 'La cuenta de autenticación no existe' using errcode='42501';
  end if;
  return result;
end;
$$;
revoke all on function public.ensure_my_profile() from public, anon;
grant execute on function public.ensure_my_profile() to authenticated;
