alter table public.landing_settings
  add column windows_download_format text not null default 'zip'
  check (windows_download_format in ('zip', 'installer'));
