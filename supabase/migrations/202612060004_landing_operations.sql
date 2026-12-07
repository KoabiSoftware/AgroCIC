insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('agrocic-landing','agrocic-landing',true,8388608,array['image/webp']),
  ('agrocic-apk','agrocic-apk',false,50000000,array['application/vnd.android.package-archive'])
on conflict(id) do nothing;

create table public.android_releases (
  id uuid primary key default gen_random_uuid(),
  version_code bigint not null unique check(version_code>0),
  version_name text not null check(char_length(version_name) between 1 and 80),
  signer_sha256 text not null check(signer_sha256 ~ '^[0-9a-f]{64}$'),
  sha256 text not null unique check(sha256 ~ '^[0-9a-f]{64}$'),
  object_path text not null unique,
  byte_size integer not null check(byte_size between 1 and 50000000),
  uploaded_at timestamptz not null default now(),
  push_claimed_at timestamptz,
  pushed_at timestamptz
);
alter table public.android_releases enable row level security;
revoke all on public.android_releases from public,anon,authenticated;
grant select on public.android_releases to authenticated;
create policy android_releases_admin on public.android_releases for select to authenticated using ((select private.is_admin()));

create table public.landing_settings (
  id boolean primary key default true check(id),
  images jsonb not null default '{}' check(jsonb_typeof(images)='object'),
  maintenance boolean not null default false,
  maintenance_message text not null default 'AgroCIC está en mantenimiento. Por favor, vuelve más tarde.' check(char_length(btrim(maintenance_message)) between 1 and 300),
  download_enabled boolean not null default false,
  release_id uuid references public.android_releases,
  android_version_code bigint,
  android_version_name text,
  landing_url text check(landing_url is null or landing_url ~ '^https://[^[:space:]]+$'),
  updated_at timestamptz not null default now(),
  check (not download_enabled or (release_id is not null and landing_url is not null))
);
insert into public.landing_settings default values;
alter table public.landing_settings enable row level security;
revoke all on public.landing_settings from public,anon,authenticated;
grant select on public.landing_settings to anon,authenticated;
create policy landing_settings_read on public.landing_settings for select to anon,authenticated using(true);
create trigger landing_settings_updated before update on public.landing_settings for each row execute function private.touch_updated();
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.landing_settings;
  end if;
end;
$$;

-- Keep the release identity and public version in sync and prevent downgrades under concurrent saves.
create function private.validate_landing_release() returns trigger
language plpgsql security definer set search_path='' as $$
declare candidate public.android_releases;
begin
  if old.release_id is not null and new.release_id is null then
    raise exception 'Conserva la versión seleccionada y deshabilita la descarga si deseas retirarla.' using errcode='23514';
  end if;
  if new.release_id is not null then
    select * into strict candidate from public.android_releases where id=new.release_id;
    if old.android_version_code is not null and candidate.version_code<old.android_version_code then
      raise exception 'La portada requiere un APK con un código de versión mayor o igual al vigente.' using errcode='23514';
    end if;
    new.android_version_code:=candidate.version_code;
    new.android_version_name:=candidate.version_name;
  else
    new.android_version_code:=null;
    new.android_version_name:=null;
  end if;
  return new;
end;
$$;
create trigger landing_release_consistency before update on public.landing_settings for each row execute function private.validate_landing_release();

create function public.set_landing_image(p_slot text,p_url text) returns public.landing_settings
language sql security definer set search_path='' as $$
  update public.landing_settings set images=case when p_url is null then images-p_slot
    else jsonb_set(images,array[p_slot],to_jsonb(p_url),true) end where id returning *;
$$;
revoke all on function public.set_landing_image(text,text) from public,anon,authenticated;
grant execute on function public.set_landing_image(text,text) to service_role;
