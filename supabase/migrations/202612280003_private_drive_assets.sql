-- Original agronomic assets stay private in the AgroCIC Supabase project.
insert into storage.buckets(id,name,public,file_size_limit)
 values('agrocic-drive-originals','agrocic-drive-originals',false,52428800)
 on conflict(id) do nothing;
do $$ begin
 if not exists(select 1 from storage.buckets where id='agrocic-drive-originals' and public=false)
 then raise exception 'The official Drive bucket must remain private'; end if;
end $$;
create table public.official_drive_assets (
 relative_path text primary key check(length(relative_path) between 1 and 500 and relative_path !~ '(^|/)\.\.(/|$)'),
 package_id uuid not null references public.knowledge_import_packages(id),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 filename text not null,
 folder text not null,
 size bigint not null check(size between 1 and 52428800),
 mime_type text not null,
 eligible_soil boolean not null default false,
 source_file_id text,
 guide_key text check(guide_key is null or guide_key ~ '^drive-cafe-[a-z0-9_-]{1,100}$'),
 phenological_stage text,
 created_at timestamptz not null default now(),
 unique(guide_key,source_file_id)
);
alter table public.official_drive_assets enable row level security;
revoke all on public.official_drive_assets from public,anon,authenticated;
grant select on public.official_drive_assets to authenticated,service_role;
create policy admin_read_official_drive_assets on public.official_drive_assets
 for select to authenticated using(private.is_admin());
create policy admin_read_official_drive_objects on storage.objects
 for select to authenticated using(bucket_id='agrocic-drive-originals' and private.is_admin()
   and exists(select 1 from public.official_drive_assets a where 'official-drive-objects/'||a.sha256=name));
