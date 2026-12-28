-- The dated Drive snapshot is the sole agronomic knowledge authority.
-- Retire unsupported legacy knowledge without deleting crops, reports, completed tasks,
-- soil analyses, plans, historical calculations, course progress, or source files.
create table private.drive_legacy_activation_history (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  snapshot jsonb not null
);
revoke all on private.drive_legacy_activation_history from public,anon,authenticated;
insert into private.drive_legacy_activation_history(snapshot) select jsonb_build_object(
 'library_entries',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.library_entries t where published),
 'rules',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.agronomic_rules t where active),
 'field_rules',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.field_rules t where approved_at is not null and superseded_at is null),
 'pending_tasks',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.tasks t where field_rule_id is not null and status in ('pending','partial') and not field_obsolete),
 'formulas',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.agronomic_formula_versions t where status='approved' and superseded_at is null),
 'courses',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.courses t where published)
);

alter table public.library_entries add column official_drive_package_id uuid references public.knowledge_import_packages(id);
update public.library_entries set published=false where published;
alter table public.library_entries add constraint only_official_drive_guides check (not published or official_drive_package_id is not null);

update public.agronomic_rules set active=false where active;
alter table public.agronomic_rules add constraint legacy_agronomic_rules_disabled check (not active);
update public.field_rules set superseded_at=now() where approved_at is not null and superseded_at is null;
alter table public.field_rules add constraint legacy_field_rules_disabled check (approved_at is null or superseded_at is not null);
update public.tasks set field_obsolete=true where field_rule_id is not null and status in ('pending','partial') and not field_obsolete;
update public.agronomic_formula_versions set superseded_at=now() where status='approved' and superseded_at is null;
alter table public.agronomic_formula_versions add constraint legacy_formulas_disabled check (status<>'approved' or superseded_at is not null);
alter table public.coffee_programs add column retired_at timestamptz not null default now();
-- Previous educational catalog was not sourced from Drive. Keep progress and content private.
update public.courses set published=false where published;
alter table public.courses add constraint legacy_courses_disabled check (not published);

-- Keep text and images separate: approved text may be published by the official import;
-- images retain the separate rights-confirmation flow. New versions require a new verified snapshot.
create function private.protect_official_guide() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.official_drive_package_id is not null and
   (new.official_drive_package_id,new.knowledge_import_key,new.title,new.category,new.classification,new.crop_type_id,new.stages,new.symptoms,new.sections,new.body,new.source)
   is distinct from
   (old.official_drive_package_id,old.knowledge_import_key,old.title,old.category,old.classification,old.crop_type_id,old.stages,old.symptoms,old.sections,old.body,old.source)
 then raise exception 'La ficha oficial se cambia únicamente desde una nueva versión verificada de Drive.' using errcode='22023'; end if;
 if new.official_drive_package_id is not null and not exists(
   select 1 from public.knowledge_import_packages where id=new.official_drive_package_id and sha256='808554b83977e9373670366c39452530a2ceb08bc747986285d06f9f95851dcf')
 then raise exception 'Paquete oficial de Drive requerido.' using errcode='22023'; end if;
 return new;
end $$;
create trigger protect_official_guide before insert or update on public.library_entries for each row execute function private.protect_official_guide();

create or replace function public.import_agrocic_knowledge(p_package_id text,p_sha256 text,p_manifest jsonb,p_counts jsonb,p_guides jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  crop_uuid uuid; package_uuid uuid; added integer; total integer;
begin
  if not private.is_admin() then raise exception 'Solo administración puede importar conocimiento.' using errcode='42501'; end if;
  if p_package_id <> 'agrocic-cafe-knowledge-draft' or p_sha256 <> '808554b83977e9373670366c39452530a2ceb08bc747986285d06f9f95851dcf'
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
  end if;
  insert into public.library_entries(knowledge_import_key,title,category,crop_type_id,stages,classification,symptoms,sections,body,source,published,reviewed_at,official_drive_package_id)
  select g.import_key,g.title,g.category,crop_uuid,coalesce(g.stages,'{}'),coalesce(g.classification,''),coalesce(g.symptoms,''),coalesce(g.sections,'[]'::jsonb),g.body,g.source,coalesce(g.published,false),case when g.published then now() else null end,package_uuid
  from jsonb_to_recordset(p_guides) as g(import_key text,title text,category text,stages text[],classification text,symptoms text,sections jsonb,body text,source text,published boolean)
  where g.import_key in ('drive-cafe-mal_rosado','drive-cafe-ojo_de_gallo','drive-cafe-antracnosis','drive-cafe-muerte_descendente','drive-cafe-roya_amarilla','drive-cafe-aranero','drive-cafe-cercospora','drive-cafe-minador_hoja','drive-cafe-pie_negro','drive-cafe-mal_hilachas','drive-cafe-fumagina','drive-cafe-queresas')
  on conflict(knowledge_import_key) do update set
    title=excluded.title,category=excluded.category,crop_type_id=excluded.crop_type_id,stages=excluded.stages,classification=excluded.classification,
    symptoms=excluded.symptoms,sections=excluded.sections,body=excluded.body,source=excluded.source,published=excluded.published,
    reviewed_at=excluded.reviewed_at,official_drive_package_id=excluded.official_drive_package_id,image_path=null,image=null,gallery_paths='{}'
    where public.library_entries.official_drive_package_id is null;
  get diagnostics added=row_count;
  return jsonb_build_object('id',package_uuid,'added',added,'reused',total-added);
end;
$$;
revoke all on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) to authenticated;
