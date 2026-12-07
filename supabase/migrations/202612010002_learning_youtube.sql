alter table public.courses add column youtube_url text
  check (youtube_url ~ '^https://www[.]youtube[.]com/watch[?]v=[A-Za-z0-9_-]{11}$');
alter table public.lessons add column youtube_url text
  check (youtube_url ~ '^https://www[.]youtube[.]com/watch[?]v=[A-Za-z0-9_-]{11}$');

-- Send an invalidation without exposing draft titles, text, links or IDs.
-- This also covers unpublishing, when RLS stops the course from being readable.
create table public.learning_revision (
  id boolean primary key default true check (id),
  revision bigint not null default 0
);
insert into public.learning_revision default values;
alter table public.learning_revision enable row level security;
revoke all on public.learning_revision from public, anon, authenticated;
grant select on public.learning_revision to authenticated;
create policy learning_revision_read on public.learning_revision
  for select to authenticated using (true);

create function private.notify_learning_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.learning_revision set revision = revision + 1 where id;
  return null;
end;
$$;
revoke all on function private.notify_learning_change() from public, anon, authenticated;
create trigger courses_revision after insert or update or delete on public.courses
  for each statement execute function private.notify_learning_change();
create trigger lessons_revision after insert or update or delete on public.lessons
  for each statement execute function private.notify_learning_change();

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.learning_revision;
  end if;
end;
$$;
