create table public.report_photos (
  report_id uuid not null references public.reports(id) on delete cascade,
  path text not null unique references public.media_files(path) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (report_id, path)
);
alter table public.report_photos enable row level security;
revoke all on public.report_photos from public, anon, authenticated;
grant select on public.report_photos to authenticated;
create policy report_photos_read on public.report_photos for select to authenticated
  using (exists (select 1 from public.reports r where r.id = report_id and private.can_read_crop(r.crop_id)));

create function public.attach_report_photo(p_report_id uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare report public.reports;
begin
  select * into report from public.reports where id = p_report_id and owner_id = auth.uid() for update;
  if not found or not private.owns_crop(report.crop_id) then
    raise exception 'Reporte no autorizado' using errcode = '42501';
  end if;
  if exists (select 1 from public.report_photos where report_id = p_report_id and path = p_path) then return p_path; end if;
  if report.status <> 'saved' then raise exception 'El reporte ya se envió a revisión' using errcode = '23514'; end if;
  if not exists (select 1 from public.media_files m where m.path = p_path and m.owner_id = auth.uid()
      and m.crop_id = report.crop_id and m.mime_type = 'image/webp') then
    raise exception 'Foto no autorizada' using errcode = '42501';
  end if;
  if p_path = any(report.photo_paths) then return p_path; end if;
  if cardinality(report.photo_paths) + (select count(*) from public.report_photos where report_id = p_report_id) >= 6 then
    raise exception 'El reporte admite hasta seis fotos' using errcode = '23514';
  end if;
  insert into public.report_photos(report_id, path) values (p_report_id, p_path);
  return p_path;
end;
$$;
revoke all on function public.attach_report_photo(uuid,text) from public, anon;
grant execute on function public.attach_report_photo(uuid,text) to authenticated;

create function private.check_report_followup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.details->'parent_report_id' is distinct from new.details->'parent_report_id') then
    raise exception 'El antecedente del seguimiento no se puede cambiar' using errcode = '23514';
  end if;
  if new.details->>'parent_report_id' is not null then
    if not exists (select 1 from public.reports parent where parent.id = (new.details->>'parent_report_id')::uuid
        and parent.id <> new.id and parent.crop_id = new.crop_id and parent.owner_id = new.owner_id
        and parent.observed_at <= new.observed_at) then
      raise exception 'Antecedente no autorizado para esta parcela' using errcode = '42501';
    end if;
    if coalesce(new.details->>'location_match','unknown') not in ('same_sector','same_plant','different','unknown') then
      raise exception 'Relación de ubicación no válida' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.check_report_followup() from public, anon, authenticated;
create trigger report_followup before insert or update of details on public.reports
  for each row execute function private.check_report_followup();
create index reports_followup_idx on public.reports(crop_id, (details->>'parent_report_id'))
  where details ? 'parent_report_id';

create function private.check_report_photo_parcel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.media_files m where m.path = any(new.photo_paths)
      and m.crop_id is not null and m.crop_id <> new.crop_id) then
    raise exception 'El adjunto pertenece a otra parcela' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.check_report_photo_parcel() from public, anon, authenticated;
create trigger report_photo_parcel before insert or update of photo_paths on public.reports
  for each row execute function private.check_report_photo_parcel();
