-- A private preference per reader, and a separate inbox without reader IDs or favorites.
alter table public.library_engagement add column emotion text check (emotion in ('happy','angry','sad'));
create table public.guide_feedback (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.library_entries(id) on delete cascade,
  emotion text check(emotion in ('happy','angry','sad')),
  helpful boolean not null,
  feedback text not null check (length(feedback)<=1000),
  rated_at timestamptz not null
);
create index guide_feedback_recent on public.guide_feedback(rated_at desc);
alter table public.guide_feedback enable row level security;
revoke all on public.guide_feedback from public,anon,authenticated;
grant select on public.guide_feedback to authenticated;
create policy staff_feedback on public.guide_feedback for select to authenticated using(private.can_manage_field_guides());
insert into public.guide_feedback(entry_id,helpful,feedback,rated_at)
  select entry_id,helpful,feedback,rated_at from public.library_engagement where rated_at is not null and helpful is not null;

create function public.save_guide_reaction(p_entry_id uuid,p_favorite boolean,p_helpful boolean,p_feedback text,p_emotion text)
returns public.library_engagement language plpgsql security definer set search_path='' as $$
declare saved public.library_engagement;
begin
  if auth.uid() is null or not exists(select 1 from public.library_entries where id=p_entry_id and published and reviewed_at is not null)
    then raise exception 'La guía no está disponible.' using errcode='42501'; end if;
  if p_emotion is not null then
    if p_emotion not in ('happy','angry','sad') then raise exception 'Reacción desconocida' using errcode='22023'; end if;
    p_helpful:=p_emotion='happy';
  end if;
  if p_helpful is null and p_favorite is null then raise exception 'Selecciona una opción.' using errcode='22023'; end if;
  insert into public.library_engagement(user_id,entry_id,favorite,helpful,feedback,rated_at,emotion)
  values(auth.uid(),p_entry_id,coalesce(p_favorite,false),p_helpful,
    case when p_helpful=false then coalesce(trim(p_feedback),'') else '' end,
    case when p_helpful is not null then clock_timestamp() end,p_emotion)
  on conflict(user_id,entry_id) do update set
    favorite=coalesce(p_favorite,library_engagement.favorite),
    helpful=coalesce(p_helpful,library_engagement.helpful),
    feedback=case when p_helpful is null then library_engagement.feedback else excluded.feedback end,
    emotion=case when p_helpful is null then library_engagement.emotion else excluded.emotion end,
    rated_at=coalesce(excluded.rated_at,library_engagement.rated_at)
  returning * into saved;
  if p_helpful is not null then
    insert into public.guide_feedback(entry_id,helpful,feedback,rated_at,emotion)
      values(p_entry_id,saved.helpful,saved.feedback,saved.rated_at,saved.emotion);
    insert into public.professional_dashboard_revision(user_id)
      select id from public.profiles where account_status='active' and role in ('admin','agronomist')
      on conflict(user_id) do update set revision=professional_dashboard_revision.revision+1;
  end if;
  return saved;
end;
$$;
revoke all on function public.save_guide_reaction(uuid,boolean,boolean,text,text) from public,anon;
grant execute on function public.save_guide_reaction(uuid,boolean,boolean,text,text) to authenticated;
create or replace function public.save_library_engagement(p_entry_id uuid,p_favorite boolean,p_helpful boolean,p_feedback text)
returns public.library_engagement language sql security invoker set search_path='' as $$
  select public.save_guide_reaction(p_entry_id,p_favorite,p_helpful,p_feedback,null)
$$;
