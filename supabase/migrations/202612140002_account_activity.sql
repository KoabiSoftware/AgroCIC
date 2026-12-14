-- At most one visit row per account and Lima calendar day. No device or route tracking.
create table private.account_visits (
 user_id uuid not null references public.profiles(id) on delete cascade,
 day date not null, last_seen timestamptz not null, primary key(user_id,day)
);
alter table private.account_visits enable row level security;
revoke all on private.account_visits from public,anon,authenticated;

create function public.record_account_visit() returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); stamp timestamptz:=now();
begin
 if not exists(select 1 from public.profiles where id=actor and account_status='active') then
   raise exception 'Cuenta no habilitada' using errcode='42501';
 end if;
 insert into private.account_visits as v(user_id,day,last_seen)
 values(actor,(stamp at time zone 'America/Lima')::date,stamp)
 on conflict (user_id,day) do update set last_seen=excluded.last_seen
 where v.last_seen<excluded.last_seen-interval '60 seconds';
end;
$$;

create function private.notify_usage_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.professional_dashboard_revision(user_id)
 select id from public.profiles where role='admin' and account_status='active'
 on conflict(user_id) do update set revision=professional_dashboard_revision.revision+1;
 return null;
end;
$$;
revoke all on function private.notify_usage_change() from public,anon,authenticated;
create trigger usage_visit after insert or update on private.account_visits for each row execute function private.notify_usage_change();
create trigger usage_lesson after insert or delete on public.lesson_progress for each statement execute function private.notify_usage_change();
create trigger usage_points after insert or delete on public.reward_ledger for each statement execute function private.notify_usage_change();

create function public.admin_usage(p_target uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/Lima')::date;
 start_at timestamptz:=(today-13)::timestamp at time zone 'America/Lima';
begin
 if not private.is_admin() then raise exception 'Solo administración' using errcode='42501'; end if;
 if p_target is not null then
  return (
   select jsonb_build_object(
    'sign_in',u.last_sign_in_at,
    'visit',(select max(last_seen) from private.account_visits where user_id=p.id),
    'last_action',greatest(
       (select max(created_at) from public.reports where owner_id=p.id),
       (select max(created_at) from public.activities where owner_id=p.id),
       (select max(created_at) from public.crops where owner_id=p.id),
       (select max(completed_at) from public.lesson_progress where user_id=p.id),
       (select max(created_at) from public.reward_ledger where user_id=p.id)),
    'points',(select coalesce(sum(points),0) from public.reward_ledger where user_id=p.id),
    'lessons',(select count(*) from public.lesson_progress where user_id=p.id),
    'reports',(select count(*) from public.reports where owner_id=p.id),
    'activities',(select count(*) from public.activities where owner_id=p.id),
    'plots',coalesce((select jsonb_agg(jsonb_build_object(
       'id',c.id,'name',c.name,'type',t.name,'stage',c.stage,'location',c.location_label,
       'latitude',c.latitude,'longitude',c.longitude,'area',c.area_ha,
       'reports',(select count(*) from public.reports r where r.crop_id=c.id)
       ) order by c.created_at desc)
       from public.crops c join public.crop_types t on t.id=c.crop_type_id
       where c.owner_id=p.id and c.archived_at is null),'[]'::jsonb))
   from public.profiles p join auth.users u on u.id=p.id
   where p.id=p_target and p.account_status<>'removed'
  );
 end if;
 return (
   with events as (
    select user_id,day,'visit' as kind from private.account_visits where day>=today-13
    union all select owner_id,(created_at at time zone 'America/Lima')::date,'report' from public.reports where created_at>=start_at
    union all select owner_id,(created_at at time zone 'America/Lima')::date,'work' from public.activities where created_at>=start_at
    union all select user_id,(completed_at at time zone 'America/Lima')::date,'lesson' from public.lesson_progress where completed_at>=start_at
    union all select owner_id,(created_at at time zone 'America/Lima')::date,'plot' from public.crops where created_at>=start_at
   ), usage as materialized (
    select e.*,p.role from events e join public.profiles p on p.id=e.user_id where p.account_status<>'removed' and e.day<=today
   ), daily as (
    select today-n as day,count(distinct user_id) as people,count(kind) filter(where kind<>'visit') as actions
    from generate_series(0,13) n left join usage on day=today-n group by n
   )
   select jsonb_build_object('people',count(distinct user_id),'farmers',count(distinct user_id) filter(where role='farmer'),
     'actions',count(*) filter(where kind<>'visit'),'work',count(*) filter(where kind='work'),
     'lessons',count(*) filter(where kind='lesson'),'reports',count(*) filter(where kind='report'),
     'plots',count(*) filter(where kind='plot'),
     'tracking_since',(select min(day) from private.account_visits),
     'days',(select jsonb_agg(daily order by day) from daily)) from usage
 );
end;
$$;
revoke all on function public.record_account_visit(),public.admin_usage(uuid) from public,anon;
grant execute on function public.record_account_visit(),public.admin_usage(uuid) to authenticated;
