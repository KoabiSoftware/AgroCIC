-- Existing media remains in Storage. The catalog determines the visible parcel image.
create function private.require_catalog_parcel_image() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.photo_path is not null then
    raise exception 'La foto de la parcela se configura en el catálogo de cultivos.' using errcode='23514';
  end if;
  return new;
end;
$$;

create trigger crops_catalog_image before insert or update of photo_path on public.crops
  for each row execute function private.require_catalog_parcel_image();
