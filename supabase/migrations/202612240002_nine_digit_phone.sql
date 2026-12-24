alter table public.profiles
  drop constraint profiles_phone_format,
  add constraint profiles_phone_format check (phone is null or phone = '' or phone ~ '^[0-9]{9}$');
