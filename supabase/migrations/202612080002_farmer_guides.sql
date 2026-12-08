alter table public.library_entries drop constraint library_entries_category_check;
alter table public.library_entries
  add constraint library_entries_category_check check (category in ('pest','disease','deficiency','work')),
  add column crop_type_id uuid references public.crop_types(id),
  add column stages text[] not null default '{}',
  add column classification text not null default '',
  add column gallery_paths text[] not null default '{}',
  add constraint library_gallery_size check (cardinality(gallery_paths) <= 5);

alter policy library_storage_read on storage.objects using (
  bucket_id='agrocic-library' and (private.is_admin() or exists (
    select 1 from public.library_entries entry
    where (entry.image_path=name or name=any(entry.gallery_paths))
      and entry.published and entry.reviewed_at is not null
  ))
);

create table public.library_engagement (
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_id uuid not null references public.library_entries(id) on delete cascade,
  favorite boolean not null default false,
  helpful boolean,
  feedback text not null default '' check (length(feedback)<=1000),
  rated_at timestamptz,
  primary key(user_id, entry_id)
);
alter table public.library_engagement enable row level security;
create policy library_engagement_read on public.library_engagement for select to authenticated
using (user_id=auth.uid() or private.is_admin());
grant select on public.library_engagement to authenticated;

create function public.save_library_engagement(p_entry_id uuid,p_favorite boolean,p_helpful boolean,p_feedback text)
returns public.library_engagement language plpgsql security definer set search_path='' as $$
declare saved public.library_engagement;
begin
  if auth.uid() is null or not exists (
    select 1 from public.library_entries where id=p_entry_id and published and reviewed_at is not null
  ) then raise exception 'La guía no está disponible.' using errcode='42501'; end if;
  if p_favorite is null and p_helpful is null then
    raise exception 'Elige un favorito o indica si la guía te ayudó.' using errcode='22023';
  end if;
  insert into public.library_engagement(user_id,entry_id,favorite,helpful,feedback,rated_at)
  values (auth.uid(),p_entry_id,coalesce(p_favorite,false),p_helpful,
    case when p_helpful=false then coalesce(trim(p_feedback),'') else '' end,
    case when p_helpful is not null then now() end)
  on conflict (user_id,entry_id) do update set
    favorite=coalesce(p_favorite,library_engagement.favorite),
    helpful=coalesce(p_helpful,library_engagement.helpful),
    feedback=case when p_helpful is null then library_engagement.feedback else excluded.feedback end,
    rated_at=coalesce(excluded.rated_at,library_engagement.rated_at)
  returning * into saved;
  return saved;
end;
$$;
revoke all on function public.save_library_engagement(uuid,boolean,boolean,text) from public,anon;
grant execute on function public.save_library_engagement(uuid,boolean,boolean,text) to authenticated;
