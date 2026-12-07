create table public.course_resources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  url text not null check (char_length(url)<=2048 and (url~'^[a-z0-9-]+\.webp$' or url~'^https://[^[:space:]]+$'))
);
alter table public.course_resources enable row level security;
revoke all on public.course_resources from public,anon,authenticated;
grant select,insert,update,delete on public.course_resources to authenticated;
create policy course_resources_read on public.course_resources for select to authenticated using(true);
create policy course_resources_manage on public.course_resources for all to authenticated using((select private.is_admin())) with check((select private.is_admin()));
insert into public.course_resources(name,url) values
 ('Paisaje agrícola','hero-farm.webp'),('Cacao','cacao.webp'),('Café','cafe.webp'),('Maíz','maiz.webp'),
 ('Agricultor en el campo','farmer.webp'),('Suelo','soil.webp'),('Observación de hojas','leaf-report.webp'),('Herramientas','tools.webp');

alter table public.courses add column archived_at timestamptz,
  add column cover_resource_id uuid references public.course_resources on delete set null;
grant update(archived_at,cover_resource_id),insert(cover_resource_id) on public.courses to authenticated;
update public.courses c set cover_resource_id=r.id from public.course_resources r where c.image=r.url;
create trigger course_resources_learning_revision after insert or update or delete on public.course_resources
  for each statement execute function private.notify_learning_change();

create or replace function private.can_open_course(p_course_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.courses c left join public.reward_levels l on l.id=c.required_level_id
    where c.id=p_course_id and c.archived_at is null and auth.uid() is not null
      and (private.is_admin() or (c.published and coalesce(l.minimum_points,0)<=private.learning_points())));
$$;

create or replace function public.learning_catalog() returns table(id uuid,slug text,title text,description text,image text,
  teacher text,institution text,youtube_url text,locked boolean,points_needed bigint,required_level text)
language sql stable security definer set search_path='' as $$
  with balance as (select private.learning_points() points)
  select c.id,c.slug,c.title,c.description,coalesce(r.url,c.image),c.teacher,c.institution,
    case when b.points>=coalesce(l.minimum_points,0) or private.is_admin() then c.youtube_url end,
    b.points<coalesce(l.minimum_points,0) and not private.is_admin(),greatest(coalesce(l.minimum_points,0)-b.points,0),l.label
  from public.courses c left join public.reward_levels l on l.id=c.required_level_id
  left join public.course_resources r on r.id=c.cover_resource_id cross join balance b
  where c.published and c.archived_at is null and auth.uid() is not null order by c.created_at;
$$;

-- Preserve old completions and ledger entries. Award new points only for watched videos.
drop trigger award_lesson_points on public.lesson_progress;
revoke insert,update,delete on public.lesson_progress from authenticated;
alter table public.reward_rules drop constraint reward_rules_action_check;
alter table public.reward_rules add constraint reward_rules_action_check check(action in ('crop','report','activity','task','lesson','training_video'));
insert into public.reward_rules(action,points,repeatable)
  select 'training_video',points,true from public.reward_rules where action='lesson';

create table public.course_video_progress (
  user_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  video_url text not null,
  duration double precision not null check (duration>0 and duration<=43200),
  position double precision not null,
  watched double precision not null default 0,
  server_at timestamptz not null,
  finished_at timestamptz,
  marked_at timestamptz,
  primary key(user_id,course_id)
);
alter table public.course_video_progress enable row level security;
revoke all on public.course_video_progress from public,anon,authenticated;
grant select(user_id,course_id,video_url,finished_at,marked_at) on public.course_video_progress to authenticated;
create policy course_video_progress_read on public.course_video_progress for select to authenticated using(user_id=auth.uid());

create function public.record_course_watch(p_course uuid,p_video text,p_position double precision,p_duration double precision,p_ended boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); current_video text; entry public.course_video_progress;
  ts timestamptz:=clock_timestamp(); elapsed double precision; forward_delta double precision;
begin
  select youtube_url into current_video from public.courses where id=p_course and published and archived_at is null;
  if actor is null or not private.account_has_access() or current_video is null or current_video<>p_video or not private.can_open_course(p_course) then
    raise exception 'Capacitación no disponible' using errcode='42501';
  end if;
  if p_duration is null or not (p_duration > 0 and p_duration<=43200)
    or p_position is null or not (p_position>=0 and p_position<=p_duration+0.25) then
    raise exception 'Posición de video no válida' using errcode='22023';
  end if;
  insert into public.course_video_progress(user_id,course_id,video_url,duration,position,server_at)
    values(actor,p_course,current_video,p_duration,p_position,ts) on conflict do nothing;
  select * into entry from public.course_video_progress where user_id=actor and course_id=p_course for update;
  ts:=clock_timestamp();
  if entry.video_url<>current_video then
    update public.course_video_progress set video_url=current_video,duration=p_duration,position=p_position,watched=0,server_at=ts,
      finished_at=null,marked_at=null where user_id=actor and course_id=p_course;
    return jsonb_build_object('finished',false,'marked',false,'watched',0);
  end if;
  if entry.finished_at is not null then
    return jsonb_build_object('finished',true,'marked',entry.marked_at is not null,'watched',entry.watched);
  end if;
  elapsed:=extract(epoch from(ts-entry.server_at));
  forward_delta:=p_position-entry.position;
  if abs(p_duration-entry.duration)<=1 and elapsed between 0.4 and 12 and forward_delta>0
    and forward_delta<=elapsed*2+0.4 and entry.position<=entry.watched+least(0.9,entry.duration/10) then
    entry.watched:=greatest(entry.watched,least(entry.duration,p_position));
    if p_ended and entry.watched>=entry.duration-least(0.9,entry.duration/10) then entry.finished_at:=ts; end if;
  elsif p_ended and abs(p_duration-entry.duration)<=1 and entry.position>=entry.duration-least(0.9,entry.duration/10)
    and p_position>=entry.duration-least(0.9,entry.duration/10) and entry.watched>=entry.duration-least(0.9,entry.duration/10) then
    entry.finished_at:=ts;
  end if;
  update public.course_video_progress set position=p_position,watched=entry.watched,server_at=ts,finished_at=entry.finished_at
    where user_id=actor and course_id=p_course;
  return jsonb_build_object('finished',entry.finished_at is not null,'marked',false,'watched',entry.watched);
end;
$$;

create function public.mark_course_seen(p_course uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); entry public.course_video_progress; rule public.reward_rules; awarded integer:=0;
begin
  if actor is null or not private.account_has_access() or not private.can_open_course(p_course) then
    raise exception 'Capacitación no disponible' using errcode='42501';
  end if;
  select v.* into entry from public.course_video_progress v join public.courses c on c.id=v.course_id and c.youtube_url=v.video_url
    where v.user_id=actor and v.course_id=p_course and c.published for update of v;
  if entry.finished_at is null then raise exception 'Termina de ver el video en AgroCIC.' using errcode='22023'; end if;
  if entry.marked_at is null then
    update public.course_video_progress set marked_at=now() where user_id=actor and course_id=p_course;
    perform pg_advisory_xact_lock(hashtextextended(actor::text,25));
    select * into rule from public.reward_rules where action='training_video';
    if rule.points>0 and (rule.repeatable or not exists(select 1 from public.reward_ledger where user_id=actor and action='training_video')) then
      insert into public.reward_ledger(user_id,event_key,action,points) values(actor,'training_video:'||p_course,'training_video',rule.points)
        on conflict do nothing returning points into awarded;
    end if;
  end if;
  return jsonb_build_object('marked',true,'points',coalesce(awarded,0));
end;
$$;
revoke all on function public.record_course_watch(uuid,text,double precision,double precision,boolean),public.mark_course_seen(uuid) from public,anon;
grant execute on function public.record_course_watch(uuid,text,double precision,double precision,boolean),public.mark_course_seen(uuid) to authenticated;

create or replace function public.admin_accounts() returns table(id uuid,full_name text,phone text,role text,email text,account_status text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  return query select p.id,p.full_name,p.phone,p.role,coalesce(nullif(btrim(u.email::text),''),identity.email),p.account_status,p.created_at
  from public.profiles p join auth.users u on p.id=u.id left join lateral (
    select nullif(btrim(i.identity_data->>'email'),'') as email from auth.identities i
    where i.user_id=p.id and nullif(btrim(i.identity_data->>'email'),'') is not null
    order by (i.provider='email') desc,i.created_at limit 1
  ) identity on true
  where p.account_status<>'removed' order by p.created_at desc,p.id limit 1000;
end;
$$;
