alter table public.account_modalities
  drop constraint if exists account_modalities_check,
  drop constraint if exists coffee_mvp_parcel_limits,
  add constraint free_plan_parcel_limit_required check (code <> 'free' or parcel_limit is not null);

revoke insert, update on public.account_modalities from authenticated;
grant update (parcel_limit, benefits) on public.account_modalities to authenticated;

-- Public catalog contains only the plan name and its published parcel limit.
create table public.plan_limits (
  code text primary key references public.account_modalities(code),
  parcel_limit integer check (parcel_limit > 0)
);
insert into public.plan_limits (code, parcel_limit)
select code, parcel_limit from public.account_modalities;

alter table public.plan_limits enable row level security;
revoke all on public.plan_limits from public, anon, authenticated;
grant select on public.plan_limits to anon, authenticated;
create policy plan_limits_read on public.plan_limits
  for select to anon, authenticated using (true);

create function private.publish_parcel_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.plan_limits set parcel_limit = new.parcel_limit where code = new.code;
  return new;
end;
$$;
revoke all on function private.publish_parcel_limit() from public, anon, authenticated;
create trigger publish_parcel_limit after update of parcel_limit on public.account_modalities
  for each row when (old.parcel_limit is distinct from new.parcel_limit)
  execute function private.publish_parcel_limit();

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.plan_limits;
  end if;
end;
$$;
