-- Reuse the original level and keep historical course level references valid.
alter table public.reward_levels add column tier smallint unique check (tier between 1 and 3);
insert into public.reward_levels(label,minimum_points,tier) values
  ('Productor inicial',0,1), ('Productor en crecimiento',60,2), ('Productor referente',150,3)
on conflict (minimum_points) do update set label=excluded.label,tier=excluded.tier;

update public.reward_rules set repeatable=true where action in ('report','task') and points>0;

create or replace function private.award_field_points() returns trigger language plpgsql security definer set search_path='' as $$
declare award_action text; event_key text; actor uuid; rule public.reward_rules; item jsonb:=to_jsonb(new);
begin
  award_action=case tg_table_name when 'crops' then 'crop' when 'reports' then 'report' when 'lesson_progress' then 'lesson'
    else case when item->>'task_id' is null then 'activity' else 'task' end end;
  actor=coalesce((item->>'owner_id')::uuid,(item->>'user_id')::uuid);
  event_key=award_action||':'||coalesce(item->>'task_id',item->>'lesson_id',item->>'id');
  select * into rule from public.reward_rules where action=award_action;
  if rule.points=0 or award_action='activity' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,25));
  if exists(select 1 from public.reward_ledger l where l.user_id=actor and l.action=award_action and
    (not rule.repeatable or (award_action='report' and
      (l.created_at at time zone 'America/Lima')::date=(now() at time zone 'America/Lima')::date))) then return new; end if;
  insert into public.reward_ledger(user_id,event_key,action,points) values(actor,event_key,award_action,rule.points) on conflict do nothing;
  return new;
end;
$$;

alter table public.courses add column coin_cost integer not null default 0 check (coin_cost between 0 and 100000);
grant insert(coin_cost), update(coin_cost) on public.courses to authenticated;

create table public.course_redemptions (
  user_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete restrict,
  cost integer not null check (cost > 0),
  redeemed_at timestamptz not null default now(),
  primary key (user_id,course_id)
);
alter table public.course_redemptions enable row level security;
revoke all on public.course_redemptions from public,anon,authenticated;

create function private.coin_balance() returns bigint language sql stable security definer set search_path='' as $$
  select private.learning_points()-coalesce((select sum(cost) from public.course_redemptions where user_id=auth.uid()),0);
$$;
revoke all on function private.coin_balance() from public,anon,authenticated;

create or replace function private.can_open_course(p_course_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.account_has_access() and exists(
    select 1 from public.courses c left join public.reward_levels l on l.id=c.required_level_id
    where c.id=p_course_id and c.published and c.archived_at is null and
      ((c.coin_cost=0 and coalesce(l.minimum_points,0)<=private.learning_points()) or
       exists(select 1 from public.course_redemptions r where r.user_id=auth.uid() and r.course_id=c.id))
  );
$$;
alter policy courses_read on public.courses using(private.can_open_course(id) or (archived_at is null and private.is_admin()));
alter policy lessons_read on public.lessons using(private.can_open_course(course_id) or private.is_admin());

create function public.learning_course_access(p_course uuid) returns boolean
language sql stable security definer set search_path='' as $$ select private.can_open_course(p_course); $$;
revoke all on function public.learning_course_access(uuid) from public,anon;
grant execute on function public.learning_course_access(uuid) to authenticated;

create function public.redeem_course(p_course uuid,p_expected_cost integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); price integer; required integer;
begin
  if actor is null or not private.can_use_own_field() then
    raise exception 'Este canje requiere acceso a Mi campo.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,25));
  select c.coin_cost,coalesce(l.minimum_points,0) into price,required
    from public.courses c left join public.reward_levels l on l.id=c.required_level_id
    where c.id=p_course and c.published and c.archived_at is null for share of c;
  if not found then raise exception 'La capacitación ya no está disponible.' using errcode='P0002'; end if;
  if exists(select 1 from public.course_redemptions r where r.user_id=actor and r.course_id=p_course) then
    return jsonb_build_object('available_coins',private.coin_balance());
  end if;
  if private.learning_points()<required then
    raise exception 'Aún no alcanzas el nivel de esta capacitación.' using detail='REWARD_LEVEL_REQUIRED';
  end if;
  if price=0 or price is distinct from p_expected_cost then
    raise exception 'El costo cambió. Actualiza el catálogo.' using detail='REWARD_PRICE_CHANGED';
  end if;
  if private.coin_balance()<price then
    raise exception 'Aún te faltan monedas para este canje.' using detail='INSUFFICIENT_COINS';
  end if;
  insert into public.course_redemptions(user_id,course_id,cost) values (actor,p_course,price);
  return jsonb_build_object('available_coins',private.coin_balance());
end;
$$;
revoke all on function public.redeem_course(uuid,integer) from public,anon;
grant execute on function public.redeem_course(uuid,integer) to authenticated;

create or replace function public.learning_account() returns jsonb language sql stable security definer set search_path='' as $$
  with balance as (select private.learning_points() points, private.coin_balance() coins),
  bonuses(tier,id,title,description,items) as (values
    (2,'checklist','Lista para recorrer la parcela','Ten a mano qué observar en cada visita.',array[
      'Antes de salir: anota la fecha, la parcela y los sectores que vas a visitar.',
      'Durante el recorrido: observa hojas nuevas, brotes y el estado del suelo en varios sectores.',
      'Si ves un cambio: toma una foto general y otra de cerca. Registra dónde apareció.',
      'Al terminar: guarda una observación y revisa las recomendaciones en Aplicar.']),
    (3,'weekly','Ficha de seguimiento semanal','Compara avances y organiza tu próxima revisión.',array[
      'Semana y parcela: ______', 'Sectores recorridos y fecha de cada visita: ______',
      'Cambios respecto a la semana anterior y fotos de referencia: ______',
      'Tareas sugeridas por AgroCIC y resultado observado: ______', 'Qué revisar en la próxima visita: ______'])
  )
  select jsonb_build_object('points',b.points,'available_coins',b.coins,'spent_coins',b.points-b.coins,
    'level',(select to_jsonb(l) from public.reward_levels l where l.tier is not null and l.minimum_points<=b.points order by l.minimum_points desc limit 1),
    'next_level',(select to_jsonb(l) from public.reward_levels l where l.tier is not null and l.minimum_points>b.points order by l.minimum_points limit 1),
    'levels',(select jsonb_agg(l order by l.tier) from public.reward_levels l where l.tier is not null),
    'bonuses',(select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'description',r.description,'tier',r.tier,
      'items',case when b.points>=l.minimum_points then to_jsonb(r.items) end) order by r.tier)
      from bonuses r join public.reward_levels l on l.tier=r.tier))
  from balance b where private.account_has_access();
$$;

drop function public.learning_catalog();
create function public.learning_catalog() returns table(id uuid,slug text,title text,description text,image text,
  teacher text,institution text,youtube_url text,locked boolean,points_needed bigint,required_level text,
  coin_cost integer,coins_needed bigint,redeemed boolean)
language sql stable security definer set search_path='' as $$
  with balance as (select private.learning_points() points, private.coin_balance() coins)
  select c.id,c.slug,c.title,c.description,coalesce(r.url,c.image),c.teacher,c.institution,
    case when eligibility.unlocked then c.youtube_url end, not eligibility.unlocked,
    case when eligibility.unlocked then 0 else greatest(coalesce(l.minimum_points,0)-b.points,0) end,l.label,
    c.coin_cost,case when eligibility.unlocked then 0 else greatest(c.coin_cost-b.coins,0) end, red.user_id is not null
  from public.courses c left join public.reward_levels l on l.id=c.required_level_id
  left join public.course_resources r on r.id=c.cover_resource_id
  left join public.course_redemptions red on red.course_id=c.id and red.user_id=auth.uid()
  cross join balance b cross join lateral (select red.user_id is not null or (c.coin_cost=0 and b.points>=coalesce(l.minimum_points,0)) as unlocked) eligibility
  where c.published and c.archived_at is null and private.account_has_access() order by c.created_at;
$$;
revoke all on function public.learning_catalog() from public,anon;
grant execute on function public.learning_catalog() to authenticated;

-- Give growers a first redemption while preserving access to previously published courses.
with course as (
  insert into public.courses(slug,title,description,image,published,coin_cost)
  values ('observaciones-utiles-parcela','Cómo registrar una observación útil',
    'Capacitación de lectura. Aprende a ubicar un cambio, documentarlo con fotos y dejar un registro que puedas comparar en la siguiente visita.',
    'leaf-report.webp',true,20)
  on conflict (slug) do nothing returning id
)
insert into public.lessons(course_id,position,title,body)
select course.id,material.position,material.title,material.body from course cross join (values
  (1,'Ubica lo que observaste','Anota la fecha, el sector y cuántas plantas recorriste. Indica si ocurre en una planta, en un grupo o en varios sectores. Si revisas el mismo lugar otra vez, usa el mismo nombre de sector.'),
  (2,'Toma fotos que permitan comparar','Primero toma una foto de la planta completa. Luego fotografía de cerca la hoja, el tallo o el fruto afectado con buena luz y foco. Si puedes, toma también una foto de una planta vecina que se vea distinta.'),
  (3,'Deja un registro que puedas retomar','Escribe qué cambió y cuándo lo notaste. Describe lo que se ve y registra aparte cualquier duda. Guarda el reporte en la parcela correspondiente y revísalo en la siguiente visita para comparar el mismo sector.')
) as material(position,title,body);

-- Keep previous records as historical data and retire the operational feature.
revoke all on public.production_records,public.expense_records,public.coffee_sales from public,anon,authenticated;
drop policy production_insert on public.production_records;
drop policy expense_insert on public.expense_records;
drop policy own_sales_write on public.coffee_sales;
revoke all on function public.parcel_record_totals(uuid) from public,anon,authenticated;
