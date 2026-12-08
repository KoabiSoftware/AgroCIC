alter table public.landing_settings
  add column windows_version_code bigint,
  add column windows_version_name text,
  add constraint landing_windows_version_complete check (
    (windows_version_code is null and windows_version_name is null)
    or (windows_version_code is not null and windows_version_code > 0
        and windows_version_name is not null and windows_version_name ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
  );

create function private.validate_landing_windows_release() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.windows_version_code is not null
     and (new.windows_version_code is null or new.windows_version_code < old.windows_version_code
          or (new.windows_version_code = old.windows_version_code
              and new.windows_version_name is distinct from old.windows_version_name)) then
    raise exception 'La versión de Windows necesita un código mayor al publicado.' using errcode='23514';
  end if;
  return new;
end;
$$;

create trigger landing_windows_release_consistency
before update of windows_version_code, windows_version_name on public.landing_settings
for each row execute function private.validate_landing_windows_release();
