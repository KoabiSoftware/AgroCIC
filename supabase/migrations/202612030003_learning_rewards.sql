create table public.reward_rules (
  action text primary key check (action in ('crop','report','activity','task','lesson')),
  points integer not null check (points between 0 and 100000),
  repeatable boolean not null default false
);
insert into public.reward_rules(action,points) values ('crop',10),('report',30),('activity',20),('task',20),('lesson',10);
create table public.reward_levels (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (length(btrim(label)) between 1 and 80),
  minimum_points integer not null unique check (minimum_points >= 0)
);
insert into public.reward_levels(label,minimum_points) values ('Inicio',0);
create table public.reward_ledger (
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_key text not null,
  action text not null references public.reward_rules(action),
  points integer not null check (points > 0),
  created_at timestamptz not null default now(),
  primary key(user_id,event_key)
);
alter table public.reward_rules enable row level security;
alter table public.reward_levels enable row level security;
alter table public.reward_ledger enable row level security;
revoke all on public.reward_rules,public.reward_levels,public.reward_ledger from public,anon,authenticated;
grant select on public.reward_ledger,public.reward_levels,public.reward_rules to authenticated;
grant update(points,repeatable) on public.reward_rules to authenticated;
grant insert(label,minimum_points), update(label,minimum_points) on public.reward_levels to authenticated;
create policy reward_ledger_owner on public.reward_ledger for select to authenticated using(user_id=auth.uid());
create policy reward_levels_read on public.reward_levels for select to authenticated using(true);
create policy reward_levels_add on public.reward_levels for insert to authenticated with check(private.is_admin());
create policy reward_levels_edit on public.reward_levels for update to authenticated using(private.is_admin()) with check(private.is_admin());
create policy reward_rules_read on public.reward_rules for select to authenticated using(private.is_admin());
create policy reward_rules_edit on public.reward_rules for update to authenticated using(private.is_admin()) with check(private.is_admin());

-- The previous four milestones continue contributing exactly the balance already earned.
insert into public.reward_ledger(user_id,event_key,action,points)
select distinct on (owner_id) owner_id,'crop:'||id,'crop',10 from public.crops order by owner_id,created_at,id;
insert into public.reward_ledger(user_id,event_key,action,points)
select distinct on (owner_id) owner_id,'report:'||id,'report',30 from public.reports order by owner_id,created_at,id;
insert into public.reward_ledger(user_id,event_key,action,points)
select distinct on (owner_id) owner_id,case when task_id is null then 'activity:'||id else 'task:'||task_id end,
  case when task_id is null then 'activity' else 'task' end,20 from public.activities order by owner_id,created_at,id;
insert into public.reward_ledger(user_id,event_key,action,points)
select distinct on (user_id) user_id,'lesson:'||lesson_id,'lesson',10 from public.lesson_progress order by user_id,completed_at,lesson_id;

create function private.award_field_points() returns trigger language plpgsql security definer set search_path='' as $$
declare award_action text; event_key text; actor uuid; rule public.reward_rules; item jsonb:=to_jsonb(new);
begin
  award_action=case tg_table_name when 'crops' then 'crop' when 'reports' then 'report' when 'lesson_progress' then 'lesson'
    else case when item->>'task_id' is null then 'activity' else 'task' end end;
  actor=coalesce((item->>'owner_id')::uuid,(item->>'user_id')::uuid);
  event_key=award_action||':'||coalesce(item->>'task_id',item->>'lesson_id',item->>'id');
  select * into rule from public.reward_rules where action=award_action;
  if rule.points=0 then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,25));
  if not rule.repeatable and exists(select 1 from public.reward_ledger l where l.user_id=actor
    and (l.action=award_action or (award_action in ('activity','task') and l.action in ('activity','task')))) then return new; end if;
  insert into public.reward_ledger(user_id,event_key,action,points) values(actor,event_key,award_action,rule.points) on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.award_field_points() from public,anon,authenticated;
create trigger award_crop_points after insert on public.crops for each row execute function private.award_field_points();
create trigger award_report_points after insert on public.reports for each row execute function private.award_field_points();
create trigger award_activity_points after insert on public.activities for each row execute function private.award_field_points();
create trigger award_lesson_points after insert on public.lesson_progress for each row execute function private.award_field_points();

alter table public.courses add column teacher text check (length(teacher) <= 160),
  add column institution text check (length(institution) <= 160),
  add column required_level_id uuid references public.reward_levels(id),
  add constraint published_course_credentials check (
    not published or (teacher is null and institution is null and required_level_id is null)
    or (nullif(btrim(teacher),'') is not null and nullif(btrim(institution),'') is not null and youtube_url is not null)
  );

create function private.learning_points() returns bigint language sql stable security definer set search_path='' as $$
  select coalesce(sum(points),0) from public.reward_ledger where user_id=auth.uid();
$$;
create function private.can_open_course(p_course_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.courses c left join public.reward_levels l on l.id=c.required_level_id
    where c.id=p_course_id and auth.uid() is not null and (private.is_admin() or (c.published and coalesce(l.minimum_points,0)<=private.learning_points())));
$$;
revoke all on function private.learning_points(),private.can_open_course(uuid) from public,anon,authenticated;
grant execute on function private.can_open_course(uuid) to authenticated;
alter policy courses_read on public.courses using(private.can_open_course(id));
alter policy lessons_read on public.lessons using(private.can_open_course(course_id));
alter policy progress_insert on public.lesson_progress with check(user_id=auth.uid() and exists(
  select 1 from public.lessons l join public.courses c on c.id=l.course_id where l.id=lesson_id and c.published and private.can_open_course(c.id)
));

create function public.learning_account() returns jsonb language sql stable security definer set search_path='' as $$
  with balance as (select private.learning_points() points)
  select jsonb_build_object('points',balance.points,'level',(select to_jsonb(l) from public.reward_levels l where l.minimum_points<=balance.points order by l.minimum_points desc limit 1),
    'next_level',(select to_jsonb(l) from public.reward_levels l where l.minimum_points>balance.points order by l.minimum_points limit 1)) from balance;
$$;
create function public.learning_catalog() returns table(id uuid,slug text,title text,description text,image text,
  teacher text,institution text,youtube_url text,locked boolean,points_needed bigint,required_level text)
language sql stable security definer set search_path='' as $$
  with balance as (select private.learning_points() points)
  select c.id,c.slug,c.title,c.description,c.image,c.teacher,c.institution,
    case when b.points>=coalesce(l.minimum_points,0) or private.is_admin() then c.youtube_url end,
    b.points<coalesce(l.minimum_points,0) and not private.is_admin(), greatest(coalesce(l.minimum_points,0)-b.points,0),l.label
  from public.courses c left join public.reward_levels l on l.id=c.required_level_id cross join balance b
  where c.published and auth.uid() is not null order by c.created_at;
$$;
revoke all on function public.learning_account(),public.learning_catalog() from public,anon;
grant execute on function public.learning_account(),public.learning_catalog() to authenticated;
