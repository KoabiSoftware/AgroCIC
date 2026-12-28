-- Private provenance for the AgroCIC knowledge bundle; only authorized staff may import.
alter table public.library_entries add column knowledge_import_key text unique
  check (knowledge_import_key is null or knowledge_import_key ~ '^drive-cafe-[a-z0-9_-]{1,100}$');

create table public.knowledge_import_packages (
 id uuid primary key default gen_random_uuid(),
 package_id text not null check (char_length(package_id) between 1 and 100),
 sha256 text not null unique check (sha256 ~ '^[a-f0-9]{64}$'),
 manifest jsonb not null check (jsonb_typeof(manifest)='object' and octet_length(manifest::text)<=1048576),
 counts jsonb not null check (jsonb_typeof(counts)='object'),
 imported_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
alter table public.knowledge_import_packages enable row level security;
revoke all on public.knowledge_import_packages from public,anon,authenticated;
grant select on public.knowledge_import_packages to authenticated;
create policy admin_read_knowledge_imports on public.knowledge_import_packages for select to authenticated using(private.is_admin());

create function public.import_agrocic_knowledge(p_package_id text,p_sha256 text,p_manifest jsonb,p_counts jsonb,p_guides jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  crop_uuid uuid; package_uuid uuid; added integer; total integer;
begin
  if not private.is_admin() then raise exception 'Solo administración puede importar conocimiento.' using errcode='42501'; end if;
  if p_package_id !~ '^[a-z0-9_-]{1,100}$' or p_sha256 !~ '^[a-f0-9]{64}$'
      or jsonb_typeof(p_manifest) is distinct from 'object' or octet_length(p_manifest::text)>1048576
      or jsonb_typeof(p_guides) is distinct from 'array' then
    raise exception 'Paquete inválido.' using errcode='22023';
  end if;
  total:=jsonb_array_length(p_guides);
  if total<1 or total>100 then raise exception 'Cantidad de guías inválida.' using errcode='22023'; end if;
  select id into crop_uuid from public.crop_types where slug='cafe';
  if crop_uuid is null then raise exception 'No existe el cultivo café.' using errcode='22023'; end if;
  insert into public.knowledge_import_packages(package_id,sha256,manifest,counts,imported_by)
    values(p_package_id,p_sha256,p_manifest,p_counts,auth.uid())
    on conflict(sha256) do nothing returning id into package_uuid;
  if package_uuid is null then
    select id into package_uuid from public.knowledge_import_packages where sha256=p_sha256;
    return jsonb_build_object('id',package_uuid,'added',0,'reused',total);
  end if;
  insert into public.library_entries(knowledge_import_key,title,category,crop_type_id,stages,classification,symptoms,sections,body,source,published,reviewed_at)
  select g.import_key,g.title,g.category,crop_uuid,coalesce(g.stages,'{}'),coalesce(g.classification,''),coalesce(g.symptoms,''),coalesce(g.sections,'[]'::jsonb),g.body,g.source,false,null
  from jsonb_to_recordset(p_guides) as g(import_key text,title text,category text,stages text[],classification text,symptoms text,sections jsonb,body text,source text)
  where g.import_key ~ '^drive-cafe-[a-z0-9_-]{1,100}$'
  on conflict(knowledge_import_key) do nothing;
  get diagnostics added=row_count;
  return jsonb_build_object('id',package_uuid,'added',added,'reused',total-added);
end;
$$;
revoke all on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) to authenticated;
