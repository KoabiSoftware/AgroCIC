create table public.field_rule_illustrations (
  field_rule_id uuid primary key references public.field_rules(id) on delete cascade,
  webp_base64 text not null check (length(webp_base64) between 16 and 262144),
  alt_text text not null check (length(btrim(alt_text)) between 1 and 180)
);

alter table public.field_rule_illustrations enable row level security;
revoke all on public.field_rule_illustrations from public, anon, authenticated;
grant select on public.field_rule_illustrations to authenticated;
create policy field_rule_illustrations_read on public.field_rule_illustrations
  for select to authenticated using (
    exists (select 1 from public.field_rules r where r.id = field_rule_id)
  );

create function public.save_field_rule_illustration(p_rule_id uuid, p_webp_base64 text, p_alt_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare draft public.field_rules; webp bytea;
begin
  if not exists (
    select 1 from public.mvp_staff_permissions p join public.profiles u on u.id = p.user_id
    where u.id = auth.uid() and u.role = 'agronomist' and p.capability = 'principal_agronomist'
  ) then
    raise exception 'Sólo el agrónomo principal puede editar la ilustración' using errcode = '42501';
  end if;

  select * into draft from public.field_rules where id = p_rule_id for update;
  if not found then raise exception 'Regla no encontrada' using errcode = 'P0002'; end if;
  if draft.approved_at is not null then
    raise exception 'Crea una nueva versión para cambiar una ilustración aprobada' using errcode = '23514';
  end if;

  if p_webp_base64 is null or length(p_webp_base64) > 262144 then
    raise exception 'Ilustración WebP inválida' using errcode = '22023';
  end if;
  webp := decode(p_webp_base64, 'base64');
  if octet_length(webp) < 20 or substring(webp from 1 for 4) <> convert_to('RIFF', 'UTF8')
    or substring(webp from 9 for 4) <> convert_to('WEBP', 'UTF8') then
    raise exception 'Ilustración WebP inválida' using errcode = '22023';
  end if;

  insert into public.field_rule_illustrations(field_rule_id, webp_base64, alt_text)
  values (p_rule_id, p_webp_base64, btrim(p_alt_text))
  on conflict (field_rule_id) do update
  set webp_base64 = excluded.webp_base64, alt_text = excluded.alt_text;
end;
$$;

revoke all on function public.save_field_rule_illustration(uuid,text,text) from public, anon;
grant execute on function public.save_field_rule_illustration(uuid,text,text) to authenticated;

alter function public.evaluate_field_agenda(uuid) set schema private;
revoke all on function private.evaluate_field_agenda(uuid) from public, anon, authenticated;

create function public.evaluate_field_agenda(p_crop_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare evaluation jsonb; routine_evaluated boolean;
begin
  evaluation := private.evaluate_field_agenda(p_crop_id);
  select exists (
    select 1 from public.crops c
    join public.field_rules r on r.stage = c.stage and r.approved_at is not null
      and r.superseded_at is null and not r.review_only
    left join lateral (
      select p.details->>'fertilization_mode' as mode from public.plans p
      where p.crop_id = c.id order by p.updated_at desc, p.id limit 1
    ) plan on true
    where c.id = p_crop_id and (r.mode is null or r.mode = plan.mode)
  ) into routine_evaluated;
  return evaluation || jsonb_build_object('routine_evaluated',
    routine_evaluated and jsonb_array_length(evaluation->'missing') = 0);
end;
$$;

revoke all on function public.evaluate_field_agenda(uuid) from public, anon;
grant execute on function public.evaluate_field_agenda(uuid) to authenticated;
