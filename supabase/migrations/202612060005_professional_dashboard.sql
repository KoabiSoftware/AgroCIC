create function public.admin_account_avatars()
returns table(id uuid,avatar_path text) language sql stable security definer set search_path='' as $$
  select p.id,p.avatar_path from public.profiles p
  where private.is_admin() and p.account_status<>'removed' and p.avatar_path is not null
    and exists(select 1 from public.media_files m where m.path=p.avatar_path and m.owner_id=p.id
      and m.mime_type='image/webp' and m.crop_id is null)
  order by p.created_at desc,p.id limit 1000;
$$;
revoke all on function public.admin_account_avatars() from public,anon;
grant execute on function public.admin_account_avatars() to authenticated;
drop trigger admin_accounts_changed on public.profiles;
create trigger admin_accounts_changed after insert or update of full_name,phone,role,account_status,avatar_path or delete on public.profiles
  for each statement execute function private.bump_admin_accounts();

create function public.professional_dashboard() returns jsonb language sql stable set search_path='' as $$
  with actor as (select id,role from public.profiles where id=auth.uid() and account_status='active' and role in ('admin','agronomist')),
  plots as materialized (
    select c.id from public.crops c cross join actor a where c.archived_at is null and
      (a.role='admin' or exists(select 1 from public.assignments s where s.crop_id=c.id and s.agronomist_id=a.id))
  ), reports as materialized (
    select r.status,r.created_at from public.reports r join plots p on p.id=r.crop_id
  ), samples as materialized (
    select s.review_status,s.created_at from public.soil_analyses s cross join actor a
      where a.role='admin' or exists(select 1 from plots p where p.id=s.crop_id)
  ), months as (
    select date_trunc('month',now() at time zone 'America/Lima')-n*interval '1 month' as month_start from generate_series(0,5) n
  ), report_months as (
    select date_trunc('month',created_at at time zone 'America/Lima') as month_start,count(*) total from reports
    where created_at>now()-interval '7 months' group by 1
  ), soil_months as (
    select date_trunc('month',created_at at time zone 'America/Lima') as month_start,count(*) total from samples
    where created_at>now()-interval '7 months' group by 1
  )
  select jsonb_build_object(
    'role',a.role,
    'plots',(select count(*) from plots),
    'reports',(select count(*) from reports),
    'open_reviews',(select count(*) from reports where status in ('review_requested','in_review')),
    'users',case when a.role='admin' then (select count(*) from public.profiles where account_status='active') end,
    'soil',(select jsonb_build_object('validated',count(*) filter(where review_status='validated'),
      'pending',count(*) filter(where review_status='pending'),'draft',count(*) filter(where review_status='draft')) from samples),
    'months',(select jsonb_agg(jsonb_build_object('month',to_char(m.month_start,'YYYY-MM'),'reports',coalesce(r.total,0),
      'samples',coalesce(s.total,0)) order by m.month_start) from months m left join report_months r using(month_start) left join soil_months s using(month_start))
  ) from actor a;
$$;
revoke all on function public.professional_dashboard() from public,anon;
grant execute on function public.professional_dashboard() to authenticated;

create table public.professional_dashboard_revision (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  revision bigint not null default 1
);
alter table public.professional_dashboard_revision enable row level security;
revoke all on public.professional_dashboard_revision from public,anon,authenticated;
grant select on public.professional_dashboard_revision to authenticated;
create policy own_professional_dashboard_revision on public.professional_dashboard_revision for select to authenticated using(user_id=(select auth.uid()));
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.professional_dashboard_revision;
  end if;
end;
$$;
create function private.notify_dashboard_change() returns trigger language plpgsql security definer set search_path='' as $$
declare before_row jsonb; after_row jsonb; affected uuid[]; staff uuid[];
begin
  if tg_op<>'INSERT' then before_row:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then after_row:=to_jsonb(new); end if;
  if tg_table_name='crops' then
    affected:=array[(before_row->>'id')::uuid,(after_row->>'id')::uuid];
  else
    affected:=array[(before_row->>'crop_id')::uuid,(after_row->>'crop_id')::uuid];
  end if;
  staff:=array[(before_row->>'agronomist_id')::uuid,(after_row->>'agronomist_id')::uuid];
  insert into public.professional_dashboard_revision(user_id)
    select p.id from public.profiles p where p.account_status='active' and (p.role='admin' or
      (p.role='agronomist' and (p.id=any(staff) or exists(select 1 from public.assignments a where a.agronomist_id=p.id and a.crop_id=any(affected)))))
      order by p.id
    on conflict(user_id) do update set revision=professional_dashboard_revision.revision+1;
  return null;
end;
$$;
revoke all on function private.notify_dashboard_change() from public,anon,authenticated;
create trigger notify_dashboard_reports after insert or delete or update of status,crop_id on public.reports for each row execute function private.notify_dashboard_change();
create trigger notify_dashboard_soil after insert or delete or update of review_status,crop_id on public.soil_analyses for each row execute function private.notify_dashboard_change();
create trigger notify_dashboard_crops after insert or delete or update of archived_at on public.crops for each row execute function private.notify_dashboard_change();
create trigger notify_dashboard_assignments after insert or delete or update on public.assignments for each row execute function private.notify_dashboard_change();
create trigger notify_dashboard_profiles after insert or delete or update of account_status,role on public.profiles for each row execute function private.notify_dashboard_change();

-- Aggregate on the database side so the overview does not download and count three full tables.
create function public.soil_overview(filters jsonb default '{}'::jsonb) returns jsonb
language sql stable set search_path='' as $$
  with actor as (
    select id from public.profiles where id=auth.uid() and account_status='active' and role in ('admin','agronomist')
  ), rows as materialized (
    select a.id,a.crop_id,a.review_status,a.created_at,a.validated_at,a.latitude,a.longitude,
      coalesce(a.sample_code,a.source,a.id::text) as label,
      coalesce(l.id::text,'unlocated') as locality_key,
      coalesce(nullif(concat_ws(', ',l.locality,l.district,l.province,l.department),''),'Localidad pendiente') as locality_label
    from public.soil_analyses a
    left join public.soil_localities l on l.id=a.location_id
    where (filters->>'location' is null or a.location_id=(filters->>'location')::uuid)
      and (filters->>'status' is null or a.review_status=filters->>'status')
      and (filters->>'type' is null or a.sample_type=filters->>'type')
      and (filters->>'from' is null or a.sampled_on>=(filters->>'from')::date)
      and (filters->>'to' is null or a.sampled_on<=(filters->>'to')::date)
      and (filters->>'department' is null or l.department=filters->>'department')
      and (filters->>'province' is null or l.province=filters->>'province')
      and (filters->>'district' is null or l.district=filters->>'district')
      and (filters->>'locality' is null or l.locality=filters->>'locality')
      and (filters->>'q' is null or a.sample_code ilike '%'||(filters->>'q')||'%'
        or a.report_code ilike '%'||(filters->>'q')||'%' or a.source ilike '%'||(filters->>'q')||'%')
  ), plots as materialized (
    select c.id,c.name,c.latitude,c.longitude,c.location_label,c.soil_altitude_m,coalesce(a.status,'pending') soil_status
    from public.crops c left join public.soil_parcel_assessments a on a.crop_id=c.id
    where c.archived_at is null and (filters='{}'::jsonb or exists(select 1 from rows r where r.crop_id=c.id))
  ), by_locality as (
    select locality_key,min(locality_label) label,count(*) total from rows group by locality_key
  ), events as (
    select (created_at at time zone 'America/Lima')::date as event_day,1 registered,0 reviewed from rows union all
    select (validated_at at time zone 'America/Lima')::date,0,1 from rows where validated_at is not null
  ), by_day as (
    select event_day,sum(registered) registered,sum(reviewed) reviewed from events group by event_day
  )
  select jsonb_build_object(
    'counts',(select jsonb_build_object('validated',count(*) filter(where review_status='validated'),
      'pending',count(*) filter(where review_status='pending'),'draft',count(*) filter(where review_status='draft'),
      'parcels',(select count(*) from plots)) from rows),
    'availability',(select jsonb_build_object('own',count(*) filter(where soil_status='own'),
      'reference',count(*) filter(where soil_status='reference'),'weak_reference',count(*) filter(where soil_status='weak_reference'),
      'no_reference',count(*) filter(where soil_status='no_reference'),'pending',count(*) filter(where soil_status not in ('own','reference','weak_reference','no_reference'))) from plots),
    'localities',coalesce((select jsonb_object_agg(locality_key,jsonb_build_object('label',label,'count',total)) from by_locality),'{}'::jsonb),
    'timeline',coalesce((select jsonb_object_agg(event_day,jsonb_build_object('registered',registered,'reviewed',reviewed)) from by_day),'{}'::jsonb),
    'samples',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'latitude',latitude,'longitude',longitude))
      from rows where latitude is not null),'[]'::jsonb),
    'plots',coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.id) from plots p),'[]'::jsonb)
  ) from actor;
$$;
revoke all on function public.soil_overview(jsonb) from public,anon;
grant execute on function public.soil_overview(jsonb) to authenticated;

alter table public.course_resources drop constraint course_resources_url_check,
  add constraint course_resources_url_check check (char_length(url)<=2048 and (
    url~'^[a-z0-9-]+\.webp$' or url~'^https://[^[:space:]]+$' or
    url~'^http://(localhost|127\.0\.0\.1):[0-9]+/storage/v1/object/public/agrocic-landing/resources/[0-9a-f-]+\.webp$'));
