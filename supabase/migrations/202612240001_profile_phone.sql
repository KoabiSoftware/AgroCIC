alter table public.profiles add constraint profiles_phone_format
  check (phone is null or phone = '' or (
    phone ~ '^[+]?[0-9 ()-]+$'
    and length(regexp_replace(phone, '[^0-9]', '', 'g')) between 7 and 15
  ));
