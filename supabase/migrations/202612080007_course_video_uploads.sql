insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('agrocic-course-videos','agrocic-course-videos',false,50000000,array['video/mp4']);

alter table public.courses
  add column video_path text check (video_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]mp4$'),
  add constraint course_video_source check (video_path is null or youtube_url is null),
  drop constraint published_course_credentials,
  add constraint published_course_credentials check (
    not published or (teacher is null and institution is null and required_level_id is null)
    or (nullif(btrim(teacher),'') is not null and nullif(btrim(institution),'') is not null and coalesce(video_path,youtube_url) is not null)
  );

create or replace function public.record_course_watch(p_course uuid,p_video text,p_position double precision,p_duration double precision,p_ended boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); current_video text; entry public.course_video_progress;
  ts timestamptz:=clock_timestamp(); elapsed double precision; forward_delta double precision;
begin
  select coalesce(video_path,youtube_url) into current_video from public.courses where id=p_course and published and archived_at is null;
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

create or replace function public.mark_course_seen(p_course uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); entry public.course_video_progress; rule public.reward_rules; awarded integer:=0;
begin
  if actor is null or not private.account_has_access() or not private.can_open_course(p_course) then
    raise exception 'Capacitación no disponible' using errcode='42501';
  end if;
  select v.* into entry from public.course_video_progress v join public.courses c on c.id=v.course_id and coalesce(c.video_path,c.youtube_url)=v.video_url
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
