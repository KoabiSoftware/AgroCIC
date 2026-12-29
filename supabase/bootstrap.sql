-- AgroCIC — instalación inicial. Ejecutar una sola vez en un proyecto nuevo.
-- Alternativa a supabase db push. No ejecutar ambas rutas sobre la misma base.
begin;

-- 202611100001_initial.sql
-- AgroCIC. One auth account, independent crop/parcel management units.
-- No service-role bypass is required by the normal API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (char_length(phone) <= 32),
  avatar_path text,
  role text not null default 'farmer' check (role in ('farmer','agronomist','admin')),
  notification_preferences jsonb not null default '{"tasks":true,"reviews":true,"learning":false}'::jsonb
   check(jsonb_typeof(notification_preferences)='object'
    and notification_preferences - array['tasks','reviews','learning']::text[] = '{}'::jsonb
    and (not notification_preferences ? 'tasks' or jsonb_typeof(notification_preferences->'tasks')='boolean')
    and (not notification_preferences ? 'reviews' or jsonb_typeof(notification_preferences->'reviews')='boolean')
    and (not notification_preferences ? 'learning' or jsonb_typeof(notification_preferences->'learning')='boolean')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.crop_types (
  id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(name) between 1 and 80), image text not null default 'hero-farm.webp',
  active boolean not null default true, created_at timestamptz not null default now()
);
create table public.crops (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
  crop_type_id uuid not null references public.crop_types(id), name text not null check(char_length(name) between 1 and 120),
  location_label text check(char_length(location_label) <= 180), area_ha numeric(14,4) check(area_ha > 0 and area_ha <= 10000000),
  latitude double precision check(latitude between -90 and 90), longitude double precision check(longitude between -180 and 180),
  stage text not null default 'unknown' check(stage in ('unknown','nursery','growing','productive','harvest')),
  variety text check(char_length(variety) <= 120), planted_at date, photo_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  unique(id,owner_id), check((latitude is null) = (longitude is null))
);
create index crops_owner on public.crops(owner_id,created_at desc);
create table public.assignments (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null references public.crops(id) on delete cascade,
  agronomist_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(), unique(crop_id,agronomist_id)
);
create index assignments_agronomist on public.assignments(agronomist_id,crop_id);
create table public.media_files (
  path text primary key, owner_id uuid not null references public.profiles(id) on delete cascade,
  crop_id uuid, mime_type text not null check(mime_type in ('image/webp','application/pdf')),
  size_bytes bigint not null check(size_bytes between 1 and 10485760), created_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade,
  check(path like owner_id::text || '/%')
);
create table public.reports (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null, owner_id uuid not null,
  kind text not null check(kind in ('plot','crop','incident','visit')),
  title text not null check(char_length(title) between 1 and 160), notes text not null default '' check(char_length(notes) <= 10000),
  observed_at timestamptz not null default now(), severity text not null default 'unknown' check(severity in ('unknown','low','medium','high')),
  status text not null default 'saved' check(status in ('saved','review_requested','in_review','reviewed','closed')),
  details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'), photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);
create index reports_crop on public.reports(crop_id,observed_at desc);
create index reports_owner on public.reports(owner_id);
create table public.tasks (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null, owner_id uuid not null,
  title text not null check(char_length(title) between 1 and 160), category text not null default 'other' check(category in ('observation','fertilization','maintenance','harvest','other')),
  due_at timestamptz, status text not null default 'pending' check(status in ('pending','partial','completed','skipped')),
  notes text not null default '' check(char_length(notes)<=10000), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade,
  unique(id,crop_id,owner_id)
);
create index tasks_crop on public.tasks(crop_id,due_at);
create table public.activities (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null, owner_id uuid not null, task_id uuid,
  title text not null check(char_length(title) between 1 and 160), category text not null default 'other' check(category in ('observation','fertilization','maintenance','harvest','other')),
  performed_at timestamptz not null default now(), status text not null check(status in ('partial','completed','skipped')),
  notes text not null default '' check(char_length(notes)<=10000), details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'),
  created_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade,
  foreign key(task_id,crop_id,owner_id) references public.tasks(id,crop_id,owner_id)
);
create index activities_crop on public.activities(crop_id,performed_at desc);
create table public.plans (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null, owner_id uuid not null,
  status text not null default 'draft' check(status in ('draft','review_requested','approved','changes_requested')),
  notes text not null default '' check(char_length(notes)<=10000), soil_analysis_path text,
  details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'),
  reviewed_by uuid references public.profiles(id) on delete set null, reviewed_at timestamptz, review_notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);
create index plans_crop on public.plans(crop_id,created_at desc);
create table public.reviews (
  id uuid primary key default gen_random_uuid(), report_id uuid not null references public.reports(id) on delete cascade,
  agronomist_id uuid references public.profiles(id) on delete set null,
  summary text not null check(char_length(summary) between 5 and 10000), recommendations text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index reviews_report on public.reviews(report_id);
create table public.courses (
  id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9-]{2,80}$'),
  title text not null check(char_length(title) between 1 and 160), description text not null default '',
  image text not null default 'farmer.webp', published boolean not null default false, created_at timestamptz not null default now()
);
create table public.lessons (
  id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check(char_length(title) between 1 and 160), body text not null,
  position integer not null check(position>0), unique(course_id,position)
);
create table public.lesson_progress (
  user_id uuid not null references public.profiles(id) on delete cascade, lesson_id uuid not null references public.lessons(id) on delete cascade,
  completed_at timestamptz not null default now(), primary key(user_id,lesson_id)
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null, body text not null, target_type text, target_id uuid,
  read_at timestamptz, created_at timestamptz not null default now()
);
create index notifications_user on public.notifications(user_id,created_at desc);
create table public.agronomic_rules (
  id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9-]{2,80}$'),
  title text not null, crop_type_id uuid references public.crop_types(id),
  body text not null, active boolean not null default false,
  version integer not null default 1 check(version>0), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.audit_log (
  id uuid primary key default gen_random_uuid(), actor_id uuid,
  action text not null, entity_id uuid, details jsonb not null default '{}', created_at timestamptz not null default now()
);

create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
create function private.can_read_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crops c where c.id=p_crop_id and (
 c.owner_id=auth.uid() or private.is_admin() or exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id where a.crop_id=c.id and a.agronomist_id=auth.uid() and p.role='agronomist')));
$$;
create function private.owns_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crops where id=p_crop_id and owner_id=auth.uid() and archived_at is null);
$$;
create function private.can_review_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.is_admin() or exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and a.agronomist_id=auth.uid() and p.role='agronomist');
$$;
create function private.can_read_media(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.media_files m where m.path=p_path and (m.owner_id=auth.uid() or (m.crop_id is not null and private.can_read_crop(m.crop_id)) or exists(select 1 from public.reports r where m.path=any(r.photo_paths) and private.can_read_crop(r.crop_id)) or exists(select 1 from public.plans p where p.soil_analysis_path=m.path and private.can_read_crop(p.crop_id))));
$$;
revoke all on function private.is_admin(),private.can_read_crop(uuid),private.owns_crop(uuid),private.can_review_crop(uuid),private.can_read_media(text) from public;
grant execute on function private.is_admin(),private.can_read_crop(uuid),private.owns_crop(uuid),private.can_review_crop(uuid),private.can_read_media(text) to authenticated;

create function private.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,full_name) values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',''),120));
 return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();
create function private.touch_updated() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end; $$;
create trigger profiles_updated before update on public.profiles for each row execute function private.touch_updated();
create trigger crops_updated before update on public.crops for each row execute function private.touch_updated();
create trigger reports_updated before update on public.reports for each row execute function private.touch_updated();
create trigger tasks_updated before update on public.tasks for each row execute function private.touch_updated();
create trigger plans_updated before update on public.plans for each row execute function private.touch_updated();
create trigger rules_updated before update on public.agronomic_rules for each row execute function private.touch_updated();

-- Reject metadata pointers that could expose another farmer's file through an assigned crop.
create function private.check_media_references() returns trigger language plpgsql security definer set search_path='' as $$
declare p text; paths text[];
begin
 if TG_TABLE_NAME='reports' then paths=new.photo_paths;
 elsif TG_TABLE_NAME='plans' then paths=array[new.soil_analysis_path];
 elsif TG_TABLE_NAME='crops' then paths=array[new.photo_path];
 else paths=array[new.avatar_path]; end if;
 foreach p in array paths loop
  if p is not null and not exists(select 1 from public.media_files m where m.path=p and m.owner_id=coalesce((to_jsonb(new)->>'owner_id')::uuid,(to_jsonb(new)->>'id')::uuid)) then
   raise exception 'Archivo no autorizado' using errcode='42501';
  end if;
 end loop;
 return new;
end; $$;
create trigger reports_media before insert or update of photo_paths on public.reports for each row execute function private.check_media_references();
create trigger plans_media before insert or update of soil_analysis_path on public.plans for each row execute function private.check_media_references();
create trigger crops_media before insert or update of photo_path on public.crops for each row execute function private.check_media_references();
create trigger profiles_media before update of avatar_path on public.profiles for each row execute function private.check_media_references();
create function private.check_assignment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=new.agronomist_id and role='agronomist') then raise exception 'El usuario debe tener rol agrónomo' using errcode='23514'; end if;
 return new;
end; $$;
create trigger assignment_role before insert or update on public.assignments for each row execute function private.check_assignment();

-- All exposed tables use row-level security and explicit grants.
alter table public.profiles enable row level security;
alter table public.crop_types enable row level security;
alter table public.crops enable row level security;
alter table public.assignments enable row level security;
alter table public.media_files enable row level security;
alter table public.reports enable row level security;
alter table public.tasks enable row level security;
alter table public.activities enable row level security;
alter table public.plans enable row level security;
alter table public.reviews enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.notifications enable row level security;
alter table public.agronomic_rules enable row level security;
alter table public.audit_log enable row level security;
revoke all on public.profiles,public.crop_types,public.crops,public.assignments,public.media_files,public.reports,public.tasks,public.activities,public.plans,public.reviews,public.courses,public.lessons,public.lesson_progress,public.notifications,public.agronomic_rules,public.audit_log from anon, authenticated;
grant select on public.crop_types to anon;
grant select on public.profiles,public.crop_types,public.crops,public.assignments,public.media_files,public.reports,public.tasks,public.activities,public.plans,public.reviews,public.courses,public.lessons,public.lesson_progress,public.notifications,public.agronomic_rules,public.audit_log to authenticated;
grant update(full_name,phone,avatar_path,notification_preferences) on public.profiles to authenticated;
grant insert on public.crops to authenticated;
grant update(name,location_label,area_ha,latitude,longitude,stage,variety,planted_at,photo_path,archived_at) on public.crops to authenticated;
grant insert on public.media_files to authenticated;
grant insert on public.reports to authenticated;
grant update(title,notes,severity,details,photo_paths) on public.reports to authenticated;
grant insert on public.tasks to authenticated;
grant update(title,category,due_at,notes) on public.tasks to authenticated;
-- Activity insertion and task status changes are atomic through record_activity only.
grant insert on public.plans to authenticated;
grant update(notes,soil_analysis_path,details) on public.plans to authenticated;
grant insert on public.lesson_progress to authenticated;
grant update(read_at) on public.notifications to authenticated;
grant insert,update,delete on public.crop_types,public.assignments,public.courses,public.lessons,public.agronomic_rules to authenticated;

create policy profiles_read on public.profiles for select to authenticated using(id=auth.uid() or private.is_admin());
create policy profiles_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy catalog_public on public.crop_types for select to anon using(active);
create policy catalog_read on public.crop_types for select to authenticated using(active or private.is_admin() or exists(select 1 from public.crops c where c.crop_type_id=crop_types.id and private.can_read_crop(c.id)));
create policy catalog_admin on public.crop_types for all to authenticated using(private.is_admin()) with check(private.is_admin());
create policy crops_read on public.crops for select to authenticated using(private.can_read_crop(id));
create policy crops_insert on public.crops for insert to authenticated with check(owner_id=auth.uid() and exists(select 1 from public.crop_types where id=crop_type_id and active));
create policy crops_update on public.crops for update to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy assignments_read on public.assignments for select to authenticated using(agronomist_id=auth.uid() or private.is_admin());
create policy assignments_admin on public.assignments for all to authenticated using(private.is_admin()) with check(private.is_admin());
create policy media_read on public.media_files for select to authenticated using(private.can_read_media(path));
create policy media_insert on public.media_files for insert to authenticated with check(owner_id=auth.uid() and (crop_id is null or private.owns_crop(crop_id)));
create policy reports_read on public.reports for select to authenticated using(private.can_read_crop(crop_id));
create policy reports_insert on public.reports for insert to authenticated with check(owner_id=auth.uid() and private.owns_crop(crop_id) and status='saved');
create policy reports_update on public.reports for update to authenticated using(owner_id=auth.uid() and status='saved' and private.owns_crop(crop_id)) with check(owner_id=auth.uid() and status='saved');
create policy tasks_read on public.tasks for select to authenticated using(private.can_read_crop(crop_id));
create policy tasks_insert on public.tasks for insert to authenticated with check(owner_id=auth.uid() and private.owns_crop(crop_id) and status='pending');
create policy tasks_update on public.tasks for update to authenticated using(owner_id=auth.uid() and private.owns_crop(crop_id)) with check(owner_id=auth.uid());
create policy activities_read on public.activities for select to authenticated using(private.can_read_crop(crop_id));
create policy plans_read on public.plans for select to authenticated using(private.can_read_crop(crop_id));
create policy plans_insert on public.plans for insert to authenticated with check(owner_id=auth.uid() and private.owns_crop(crop_id) and status='draft' and reviewed_by is null and reviewed_at is null and review_notes is null);
create policy plans_update on public.plans for update to authenticated using(owner_id=auth.uid() and status in ('draft','changes_requested') and private.owns_crop(crop_id)) with check(owner_id=auth.uid() and status in ('draft','changes_requested'));
create policy reviews_read on public.reviews for select to authenticated using(exists(select 1 from public.reports r where r.id=report_id and private.can_read_crop(r.crop_id)));
create policy courses_read on public.courses for select to authenticated using(published or private.is_admin());
create policy courses_admin on public.courses for all to authenticated using(private.is_admin()) with check(private.is_admin());
create policy lessons_read on public.lessons for select to authenticated using(exists(select 1 from public.courses c where c.id=course_id and (c.published or private.is_admin())));
create policy lessons_admin on public.lessons for all to authenticated using(private.is_admin()) with check(private.is_admin());
create policy progress_read on public.lesson_progress for select to authenticated using(user_id=auth.uid());
create policy progress_insert on public.lesson_progress for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.lessons l join public.courses c on c.id=l.course_id where l.id=lesson_id and c.published));
create policy notifications_read on public.notifications for select to authenticated using(user_id=auth.uid());
create policy notifications_update on public.notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy rules_read on public.agronomic_rules for select to authenticated using(active or private.is_admin());
create policy rules_admin on public.agronomic_rules for all to authenticated using(private.is_admin()) with check(private.is_admin());
create policy audit_admin on public.audit_log for select to authenticated using(private.is_admin());

-- Immutable activity journal; retries with the same UUID must describe the same event.
create function public.record_activity(p_crop_id uuid,p_payload jsonb) returns public.activities language plpgsql security definer set search_path='' as $$
declare row_new public.activities; existing public.activities; requested_id uuid; task_row public.tasks;
begin
 if auth.uid() is null or not private.owns_crop(p_crop_id) then raise exception 'Cultivo no autorizado' using errcode='42501'; end if;
 if p_payload->>'performed_at' is not null and (p_payload->>'performed_at')::timestamptz>now()+interval '5 minutes' then raise exception 'Una labor realizada no puede estar en el futuro' using errcode='23514'; end if;
 requested_id=coalesce((p_payload->>'id')::uuid,gen_random_uuid());
 perform pg_advisory_xact_lock(hashtextextended(requested_id::text,0));
 select * into existing from public.activities where id=requested_id for update;
 if found then
  if existing.owner_id<>auth.uid() or existing.crop_id<>p_crop_id then raise exception 'Identificador no autorizado' using errcode='42501'; end if;
  if existing.title<>p_payload->>'title' or existing.category<>coalesce(p_payload->>'category','other') or existing.status<>p_payload->>'status' or existing.notes<>coalesce(p_payload->>'notes','') or existing.details<>coalesce(p_payload->'details','{}'::jsonb) or existing.task_id is distinct from (p_payload->>'task_id')::uuid or (p_payload ? 'performed_at' and existing.performed_at<>(p_payload->>'performed_at')::timestamptz) then
   raise exception 'El identificador ya representa otra labor' using errcode='23505';
  end if;
  return existing;
 end if;
 if p_payload->>'task_id' is not null then
  select * into task_row from public.tasks where id=(p_payload->>'task_id')::uuid and crop_id=p_crop_id and owner_id=auth.uid() for update;
  if not found then raise exception 'La tarea no pertenece al cultivo' using errcode='23503'; end if;
  if task_row.status in ('completed','skipped') then raise exception 'La tarea ya está cerrada' using errcode='23514'; end if;
 end if;
 insert into public.activities(id,crop_id,owner_id,task_id,title,category,performed_at,status,notes,details)
 values(requested_id,p_crop_id,auth.uid(),(p_payload->>'task_id')::uuid,p_payload->>'title',coalesce(p_payload->>'category','other'),coalesce((p_payload->>'performed_at')::timestamptz,now()),p_payload->>'status',coalesce(p_payload->>'notes',''),coalesce(p_payload->'details','{}'::jsonb)) returning * into row_new;
 if row_new.task_id is not null then update public.tasks set status=row_new.status where id=row_new.task_id; end if;
 return row_new;
end; $$;

create function public.create_report(p_crop_id uuid,p_payload jsonb) returns public.reports language plpgsql security definer set search_path='' as $$
declare r public.reports; requested_id uuid; photos text[];
begin
 if auth.uid() is null or not private.owns_crop(p_crop_id) then raise exception 'Cultivo no autorizado' using errcode='42501'; end if;
 requested_id=coalesce((p_payload->>'id')::uuid,gen_random_uuid());
 perform pg_advisory_xact_lock(hashtextextended(requested_id::text,0));
 photos=coalesce(array(select jsonb_array_elements_text(p_payload->'photo_paths')),'{}');
 select * into r from public.reports where id=requested_id for update;
 if found then
  if r.owner_id<>auth.uid() or r.crop_id<>p_crop_id then raise exception 'Identificador no autorizado' using errcode='42501'; end if;
  if r.title<>p_payload->>'title' or r.kind<>p_payload->>'kind' or r.notes<>coalesce(p_payload->>'notes','') or r.severity<>coalesce(p_payload->>'severity','unknown') or r.details<>coalesce(p_payload->'details','{}'::jsonb) or r.photo_paths<>photos or (p_payload ? 'observed_at' and r.observed_at<>(p_payload->>'observed_at')::timestamptz) then
   raise exception 'El identificador ya representa otro reporte' using errcode='23505';
  end if;
  return r;
 end if;
 insert into public.reports(id,crop_id,owner_id,kind,title,notes,observed_at,severity,details,photo_paths)
 values(requested_id,p_crop_id,auth.uid(),p_payload->>'kind',p_payload->>'title',coalesce(p_payload->>'notes',''),coalesce((p_payload->>'observed_at')::timestamptz,now()),coalesce(p_payload->>'severity','unknown'),coalesce(p_payload->'details','{}'::jsonb),photos) returning * into r;
 return r;
end; $$;

create function public.request_report_review(p_report_id uuid) returns public.reports language plpgsql security definer set search_path='' as $$
declare r public.reports;
begin
 select * into r from public.reports where id=p_report_id and owner_id=auth.uid() for update;
 if not found or not private.owns_crop(r.crop_id) then raise exception 'Reporte no autorizado' using errcode='42501'; end if;
 if r.status='review_requested' then return r; end if;
 if r.status<>'saved' then raise exception 'El reporte ya fue revisado o está en revisión' using errcode='23514'; end if;
 update public.reports set status='review_requested' where id=r.id returning * into r;
 insert into public.notifications(user_id,title,body,target_type,target_id)
 select a.agronomist_id,'Nuevo reporte para revisar',r.title,'report',r.id from public.assignments a join public.profiles pref on pref.id=a.agronomist_id where a.crop_id=r.crop_id and coalesce((pref.notification_preferences->>'reviews')::boolean,true);
 return r;
end; $$;

create function public.request_plan_review(p_plan_id uuid) returns public.plans language plpgsql security definer set search_path='' as $$
declare p public.plans;
begin
 select * into p from public.plans where id=p_plan_id and owner_id=auth.uid() for update;
 if not found or not private.owns_crop(p.crop_id) then raise exception 'Plan no autorizado' using errcode='42501'; end if;
 if p.status='review_requested' then return p; end if;
 if p.status not in ('draft','changes_requested') then raise exception 'El plan no admite esta transición' using errcode='23514'; end if;
 update public.plans set status='review_requested' where id=p.id returning * into p;
 insert into public.notifications(user_id,title,body,target_type,target_id)
 select a.agronomist_id,'Plan pendiente de revisión','Revisa los datos y el análisis del suelo.','plan',p.id from public.assignments a join public.profiles pref on pref.id=a.agronomist_id where a.crop_id=p.crop_id and coalesce((pref.notification_preferences->>'reviews')::boolean,true);
 return p;
end; $$;

create function public.review_report(p_report_id uuid,p_summary text,p_recommendations text[]) returns public.reviews language plpgsql security definer set search_path='' as $$
declare r public.reports; review_new public.reviews;
begin
 select * into r from public.reports where id=p_report_id for update;
 if not found or not private.can_review_crop(r.crop_id) then raise exception 'Revisión no autorizada' using errcode='42501'; end if;
 if r.status not in ('review_requested','in_review') then raise exception 'El reporte no está pendiente de revisión' using errcode='23514'; end if;
 insert into public.reviews(report_id,agronomist_id,summary,recommendations) values(r.id,auth.uid(),p_summary,p_recommendations) returning * into review_new;
 update public.reports set status='reviewed' where id=r.id;
 insert into public.notifications(user_id,title,body,target_type,target_id) select r.owner_id,'Tu reporte fue revisado','Consulta la orientación del agrónomo.','report',r.id from public.profiles pref where pref.id=r.owner_id and coalesce((pref.notification_preferences->>'reviews')::boolean,true);
 insert into public.audit_log(actor_id,action,entity_id) values(auth.uid(),'report.reviewed',r.id);
 return review_new;
end; $$;

create function public.review_plan(p_plan_id uuid,p_status text,p_notes text,p_details jsonb default null) returns public.plans language plpgsql security definer set search_path='' as $$
declare p public.plans; previous_details jsonb;
begin
 select * into p from public.plans where id=p_plan_id for update;
 if not found or not private.can_review_crop(p.crop_id) then raise exception 'Revisión no autorizada' using errcode='42501'; end if;
 if p.status<>'review_requested' or p_status not in ('approved','changes_requested') then raise exception 'Transición de plan no válida' using errcode='23514'; end if;
 if char_length(trim(coalesce(p_notes,'')))<5 then raise exception 'Se requiere una explicación técnica' using errcode='23514'; end if;
 previous_details=p.details;
 update public.plans set status=p_status,review_notes=p_notes,details=coalesce(p_details,details),reviewed_by=auth.uid(),reviewed_at=now() where id=p.id returning * into p;
 insert into public.notifications(user_id,title,body,target_type,target_id) select p.owner_id,'Tu plan tiene una revisión','Consulta el resultado y los próximos pasos.','plan',p.id from public.profiles pref where pref.id=p.owner_id and coalesce((pref.notification_preferences->>'reviews')::boolean,true);
 insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'plan.reviewed',p.id,jsonb_build_object('status',p_status,'review_notes',p_notes,'previous_details',previous_details));
 return p;
end; $$;

create function public.set_user_role(p_user_id uuid,p_role text) returns public.profiles language plpgsql security definer set search_path='' as $$
declare p public.profiles;
begin
 if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
 if p_role not in ('farmer','agronomist','admin') then raise exception 'Rol inválido' using errcode='23514'; end if;
 -- Serialize administrative role changes to preserve at least one administrator.
 perform pg_advisory_xact_lock(746299,1);
 select * into p from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Usuario inexistente' using errcode='P0002'; end if;
 if p.role='admin' and p_role<>'admin' and (select count(*) from public.profiles where role='admin')<=1 then raise exception 'No se puede quitar al último administrador' using errcode='23514'; end if;
 update public.profiles set role=p_role where id=p_user_id returning * into p;
 if p_role<>'agronomist' then delete from public.assignments where agronomist_id=p_user_id; end if;
 insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'profile.role_changed',p_user_id,jsonb_build_object('role',p_role));
 return p;
end; $$;

revoke all on function public.record_activity(uuid,jsonb),public.create_report(uuid,jsonb),public.request_report_review(uuid),public.request_plan_review(uuid),public.review_report(uuid,text,text[]),public.review_plan(uuid,text,text,jsonb),public.set_user_role(uuid,text) from public,anon;
grant execute on function public.record_activity(uuid,jsonb),public.create_report(uuid,jsonb),public.request_report_review(uuid),public.request_plan_review(uuid),public.review_report(uuid,text,text[]),public.review_plan(uuid,text,text,jsonb),public.set_user_role(uuid,text) to authenticated;

-- Private storage. Supabase supplies storage.buckets/objects and storage.foldername.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('agrocic-media','agrocic-media',false,10485760,array['image/webp','application/pdf'])
 on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
create policy agrocic_storage_read on storage.objects for select to authenticated using(bucket_id='agrocic-media' and ((storage.foldername(name))[1]=auth.uid()::text or private.can_read_media(name)));
create policy agrocic_storage_insert on storage.objects for insert to authenticated with check(bucket_id='agrocic-media' and (storage.foldername(name))[1]=auth.uid()::text);
create policy agrocic_storage_delete on storage.objects for delete to authenticated using(bucket_id='agrocic-media' and (storage.foldername(name))[1]=auth.uid()::text);
-- Deliberately no object UPDATE policy: immutable object paths prevent replacing reviewed evidence.

-- The last administrator cannot be deleted through Auth cascading to profiles.
create function private.protect_last_admin() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.role='admin' then
  perform pg_advisory_xact_lock(746299,1);
  if (select count(*) from public.profiles where role='admin')<=1 then raise exception 'Asigna otro administrador antes de eliminar esta cuenta' using errcode='23514'; end if;
 end if;
 return old;
end; $$;
create trigger keep_last_admin before delete on public.profiles for each row execute function private.protect_last_admin();


-- 202611100002_catalogs.sql
-- Public catalogs and educational content only; no demo farmers or credentials.
insert into public.crop_types(id,slug,name,image,active) values
 ('00000000-0000-4000-a000-000000000001','cacao','Cacao','cacao.webp',true),
 ('00000000-0000-4000-a000-000000000002','cafe','Café','cafe.webp',true),
 ('00000000-0000-4000-a000-000000000003','maiz','Maíz','maiz.webp',true),
 ('00000000-0000-4000-a000-000000000004','otro','Otro cultivo','hero-farm.webp',true)
on conflict(id) do nothing;
insert into public.courses(id,slug,title,description,image,published) values
 ('10000000-0000-4000-a000-000000000001','observa-tu-cultivo','Observa tu cultivo','Aprende a describir y registrar lo que ves en tus plantas.','farmer.webp',true),
 ('10000000-0000-4000-a000-000000000002','conoce-tu-suelo','Conoce tu suelo','Organiza observaciones y documentos del suelo de tu parcela.','soil.webp',true),
 ('10000000-0000-4000-a000-000000000003','buenas-practicas','Buenas prácticas en el campo','Lleva un registro claro de tus labores y herramientas.','tools.webp',true)
on conflict(id) do nothing;
insert into public.lessons(id,course_id,title,body,position) values
 ('20000000-0000-4000-a000-000000000001','10000000-0000-4000-a000-000000000001','Cómo observar las hojas','Observa cambios de color, forma o textura. Describe lo que ves sin asumir una causa. En el reporte, indica si observaste pocas o muchas plantas afectadas y cuándo comenzó el cambio. Una fotografía por sí sola puede no ser suficiente para identificar el problema.',1),
 ('20000000-0000-4000-a000-000000000002','10000000-0000-4000-a000-000000000001','Toma una fotografía útil','Limpia la lente y busca luz natural. Toma una imagen general de la planta y otra cercana de la zona que te preocupa. Evita filtros y conserva el contexto. Añade las fotos al cultivo y parcela correctos antes de guardar.',2),
 ('20000000-0000-4000-a000-000000000003','10000000-0000-4000-a000-000000000001','Registra y da seguimiento','Guarda la fecha, lo observado y las labores recientes. Si el problema cambia, agrega una nueva observación. Puedes solicitar revisión del agrónomo desde el reporte; la aplicación te mostrará si la solicitud está pendiente o ya tiene respuesta.',3),
 ('20000000-0000-4000-a000-000000000004','10000000-0000-4000-a000-000000000002','Describe las condiciones','Anota la humedad que observas y si hay zonas con acumulación de agua. Identifica el lugar y la fecha. Estas observaciones complementan un análisis del suelo; no lo reemplazan.',1),
 ('20000000-0000-4000-a000-000000000005','10000000-0000-4000-a000-000000000002','Organiza tu análisis del suelo','Adjunta el documento completo y registra la fecha de muestreo y el área a la que corresponde. Conserva las unidades y los datos del laboratorio. Pide a un profesional que interprete los resultados para tu cultivo y etapa.',2),
 ('20000000-0000-4000-a000-000000000006','10000000-0000-4000-a000-000000000002','Antes de preparar un plan','Reúne el cultivo, la etapa, la superficie y las aplicaciones anteriores. Si desconoces un dato, indícalo. El plan permanecerá como borrador hasta solicitar y recibir una revisión; no se calculan dosis a partir del número de registros.',3),
 ('20000000-0000-4000-a000-000000000007','10000000-0000-4000-a000-000000000003','Prepara tu labor','Revisa la tarea, el estado de las herramientas y las indicaciones del fabricante. Ten a mano el plan que corresponda a la parcela. Una lista de preparación no confirma que la actividad ya se haya realizado.',1),
 ('20000000-0000-4000-a000-000000000008','10000000-0000-4000-a000-000000000003','Registra lo que realizaste','Después de la labor, guarda su fecha real, observaciones y resultado. Selecciona parcial cuando quede trabajo por hacer. Si corresponde, registra producto, cantidad y unidad sin confundirlos con una recomendación de dosis.',2),
 ('20000000-0000-4000-a000-000000000009','10000000-0000-4000-a000-000000000003','Revisa tu historial','Consulta las labores de cada cultivo por separado. Un registro guardado sin conexión sigue pendiente hasta que la aplicación confirme su sincronización. Tu aprendizaje se conserva entre campañas y no desbloquea ni bloquea ayuda agronómica.',3)
on conflict(id) do nothing;
insert into public.agronomic_rules(id,slug,title,body,active) values
 ('30000000-0000-4000-a000-000000000001','registro-con-contexto','Registrar con contexto','Conserva fecha, ubicación, fotos generales y cercanas, y una descripción de los cambios observados. No confirmes causas sólo por el color de las hojas.',true),
 ('30000000-0000-4000-a000-000000000002','plan-con-revision','Plan con revisión profesional','La información del suelo, cultivo, etapa e historial debe revisarse antes de recomendar aplicaciones. La lluvia o la actividad en la app no ajustan automáticamente las dosis.',true)
on conflict(id) do nothing;

-- 202611100003_existing_profiles.sql
-- Accounts registered before the AgroCIC schema also need an application profile.
-- User metadata never chooses a role. Existing profiles and roles are preserved.
insert into public.profiles(id, full_name)
select id, left(coalesce(raw_user_meta_data->>'full_name', ''), 120)
from auth.users
on conflict(id) do nothing;

create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare result public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para preparar tu perfil' using errcode='42501';
  end if;
  insert into public.profiles(id, full_name)
  select id, left(coalesce(raw_user_meta_data->>'full_name', ''), 120)
  from auth.users where id=auth.uid()
  on conflict(id) do nothing;
  select * into result from public.profiles where id=auth.uid();
  if not found then
    raise exception 'La cuenta de autenticación no existe' using errcode='42501';
  end if;
  return result;
end;
$$;
revoke all on function public.ensure_my_profile() from public, anon;
grant execute on function public.ensure_my_profile() to authenticated;

-- 202611100004_crop_owner_visibility.sql
-- A new owner row must be visible to INSERT ... RETURNING / PostgREST CTEs.
-- The STABLE lookup helper alone uses the statement's pre-insert snapshot.
-- Keep professional access unchanged and never expose another owner's crop.
alter policy crops_read on public.crops
using (owner_id = auth.uid() or private.can_read_crop(id));

-- 202611270001_coffee_workflow.sql
-- Preserve existing plots and their histories. Restrict new enrollment only.
update public.crop_types set active = (slug = 'cafe');

create function private.is_farmer() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='farmer');
$$;
revoke all on function private.is_farmer() from public,anon;
grant execute on function private.is_farmer() to authenticated;

create or replace function private.can_read_crop(p_crop_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.crops c where c.id=p_crop_id and (
    (c.owner_id=auth.uid() and private.is_farmer())
    or private.is_admin()
    or exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id
      where a.crop_id=c.id and a.agronomist_id=auth.uid() and p.role='agronomist')
  ));
$$;
create or replace function private.owns_crop(p_crop_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_farmer() and exists (
    select 1 from public.crops where id=p_crop_id and owner_id=auth.uid() and archived_at is null
  );
$$;
alter policy crops_read on public.crops using (
  (owner_id=auth.uid() and private.is_farmer()) or private.can_read_crop(id)
);
alter policy crops_insert on public.crops with check (
  owner_id=auth.uid() and private.is_farmer() and exists(select 1 from public.crop_types where id=crop_type_id and active)
);
alter policy crops_update on public.crops using (owner_id=auth.uid() and private.is_farmer())
with check (owner_id=auth.uid() and private.is_farmer());
alter policy catalog_public on public.crop_types using (active and slug='cafe');


create table public.account_modalities (
  code text primary key check (code in ('free','premium')),
  parcel_limit integer check (parcel_limit > 0),
  message_limit integer check (message_limit >= 0),
  benefits text not null default '',
  check (code <> 'free' or parcel_limit is not distinct from 1)
);
insert into public.account_modalities(code, parcel_limit) values ('free',1),('premium',null);
alter table public.profiles add column modality text not null default 'free' references public.account_modalities(code);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  modality text not null references public.account_modalities(code),
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status = 'draft')
);

create function private.check_plot_enrollment() returns trigger
language plpgsql security definer set search_path='' as $$
declare max_plots integer;
begin
  if tg_op = 'UPDATE' then
    if old.archived_at is null or new.archived_at is not null then return new; end if;
  end if;
  if auth.uid() is not null and (new.owner_id <> auth.uid() or not private.is_farmer()) then
    raise exception 'Parcela no autorizada' using errcode='42501';
  end if;
  -- Serialize all quota checks for an account, including concurrent restores.
  perform 1 from public.profiles where id=new.owner_id for update;
  if tg_op = 'INSERT' and not exists (
    select 1 from public.crop_types where id=new.crop_type_id and slug='cafe' and active
  ) then raise exception 'El registro está disponible para café' using errcode='23514'; end if;
  if new.archived_at is not null then return new; end if;
  select m.parcel_limit into max_plots from public.profiles p
    join public.account_modalities m on m.code=p.modality where p.id=new.owner_id;
  if max_plots is null then
    raise exception 'Límite de parcelas pendiente de configuración' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=new.owner_id and archived_at is null) >= max_plots then
    raise exception 'Límite de parcelas alcanzado' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  return new;
end $$;
create trigger check_plot_enrollment before insert or update of archived_at on public.crops
for each row execute function private.check_plot_enrollment();

create table public.soil_analyses (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null,
  owner_id uuid not null,
  original_path text not null unique references public.media_files(path),
  source text check (char_length(source)<=300),
  sampled_on date,
  extraction_status text not null default 'pending' check (extraction_status in ('pending','extracted','unreadable','unavailable')),
  extracted_parameters jsonb check (jsonb_typeof(extracted_parameters)='array'),
  extracted_text text check (char_length(extracted_text)<=100000),
  review_status text not null default 'pending' check (review_status = 'pending'),
  created_at timestamptz not null default now(),
  foreign key (crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);

create table public.soil_references (
  id uuid primary key default gen_random_uuid(),
  source text not null check (char_length(trim(source))>0),
  sampled_on date,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  parameters jsonb not null check (jsonb_typeof(parameters)='array'),
  review_status text not null default 'pending' check (review_status in ('pending','reviewed')),
  created_at timestamptz not null default now()
);
create index soil_reference_location on public.soil_references(latitude,longitude);

create table public.agronomic_formula_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  input_schema jsonb not null default '{}',
  parameters jsonb not null default '{}',
  status text not null default 'draft' check (status = 'draft'),
  created_at timestamptz not null default now()
);
create table public.agronomic_calculations (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  requested_by uuid references public.profiles on delete set null,
  formula_version_id uuid references public.agronomic_formula_versions,
  parent_id uuid references public.agronomic_calculations on delete cascade,
  input_snapshot jsonb not null,
  result jsonb,
  status text not null default 'pending_configuration' check (status = 'pending_configuration'),
  created_at timestamptz not null default now(),
  check (result is null and formula_version_id is null)
);
create table public.stage_questionnaire_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  definition jsonb not null default '{}',
  status text not null default 'draft' check (status='draft')
);
create table public.stage_questionnaire_responses (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  version_id uuid not null references public.stage_questionnaire_versions,
  answers jsonb not null,
  created_at timestamptz not null default now()
);
create table public.laboratory_followups (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  analysis_id uuid references public.soil_analyses on delete set null,
  status text not null default 'draft' check (status='draft'),
  created_at timestamptz not null default now()
);

create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  author_role text check (author_role in ('farmer','agronomist','admin')),
  body text not null check (char_length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  unique (id,crop_id)
);
create index case_message_history on public.case_messages(crop_id,created_at,id);
create table public.case_message_receipts (
  message_id uuid not null,
  crop_id uuid not null,
  reader_id uuid not null default auth.uid() references public.profiles on delete cascade,
  read_at timestamptz not null default now(),
  primary key(message_id,reader_id),
  foreign key(message_id,crop_id) references public.case_messages(id,crop_id) on delete cascade
);
create table public.case_proposals (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  analysis_id uuid references public.soil_analyses on delete cascade,
  kind text not null check (kind in ('observation','correction')),
  justification text not null check (char_length(trim(justification)) between 1 and 10000),
  proposed_values jsonb not null default '{}',
  status text not null default 'pending' check (status='pending'),
  created_at timestamptz not null default now()
);

create table public.production_records (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  harvested_on date not null,
  quantity numeric not null check (quantity>0 and quantity<=1000000000),
  unit text not null check(char_length(trim(unit)) between 1 and 40),
  notes text not null default '' check(char_length(notes)<=10000),
  created_at timestamptz not null default now()
);
create table public.library_entries (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null check (category in ('pest','disease','deficiency')),
  symptoms text not null default '',
  body text not null,
  source text not null check (char_length(trim(source))>0),
  image_path text unique check (image_path ~ '^[a-f0-9-]{36}\.webp$'),
  image text check (image ~ '^[a-z0-9-]+\.webp$'),
  reviewed_at timestamptz,
  published boolean not null default false,
  check (not published or (reviewed_at is not null and char_length(trim(body))>0))
);
create table public.commercial_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 200)
);
create table public.commercial_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.commercial_suppliers,
  name text not null check (char_length(trim(name)) between 1 and 200),
  technical_notes text,
  status text not null default 'draft' check (status='draft')
);
create table public.commercial_agreements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.commercial_products,
  sponsored boolean not null default false,
  starts_on date,
  ends_on date,
  status text not null default 'draft' check (status='draft'),
  check (ends_on >= starts_on)
);

-- Apply explicit grants even on installations with permissive default privileges.
do $$
declare target text;
begin
  foreach target in array array['account_modalities','subscriptions','soil_analyses','soil_references',
    'agronomic_formula_versions','agronomic_calculations','stage_questionnaire_versions',
    'stage_questionnaire_responses','laboratory_followups','case_messages','case_message_receipts',
    'case_proposals','production_records','library_entries','commercial_suppliers',
    'commercial_products','commercial_agreements'] loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated', target);
  end loop;
  foreach target in array array['soil_analyses','agronomic_calculations','stage_questionnaire_responses',
    'laboratory_followups','case_messages','case_message_receipts','case_proposals','production_records'] loop
    execute format('grant select on public.%I to authenticated', target);
    execute format('create policy crop_read on public.%I for select to authenticated using (private.can_read_crop(crop_id))',target);
  end loop;
  foreach target in array array['soil_references','agronomic_formula_versions','stage_questionnaire_versions',
    'commercial_suppliers','commercial_products','commercial_agreements','library_entries','subscriptions','account_modalities'] loop
    execute format('grant select, insert, update on public.%I to authenticated', target);
    execute format('create policy admin_manage on public.%I for all to authenticated using (private.is_admin()) with check (private.is_admin())',target);
  end loop;
end $$;
create policy modality_read on public.account_modalities for select to authenticated using (true);
create policy subscription_read on public.subscriptions for select to authenticated using (user_id=auth.uid());
create policy released_library on public.library_entries for select to authenticated using (published and reviewed_at is not null);

grant insert(crop_id,body) on public.case_messages to authenticated;
create policy write_message on public.case_messages for insert to authenticated with check (
  author_id=auth.uid() and (private.owns_crop(crop_id) or private.can_review_crop(crop_id))
);
grant insert(message_id,crop_id) on public.case_message_receipts to authenticated;
create policy read_message on public.case_message_receipts for insert to authenticated with check (
  reader_id=auth.uid() and private.can_read_crop(crop_id)
);
grant insert(crop_id,analysis_id,kind,justification,proposed_values) on public.case_proposals to authenticated;
create policy propose_case_change on public.case_proposals for insert to authenticated with check (
  (private.can_review_crop(crop_id) or (private.owns_crop(crop_id) and analysis_id is not null))
  and (analysis_id is null or exists (select 1 from public.soil_analyses a where a.id=analysis_id and a.crop_id=case_proposals.crop_id))
);
grant insert(crop_id,harvested_on,quantity,unit,notes) on public.production_records to authenticated;
create policy production_insert on public.production_records for insert to authenticated with check (private.owns_crop(crop_id));

-- Keep application history immutable, and validate new application details.
create function private.validate_new_activity() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.task_id is not null and not exists (
    select 1 from public.tasks where id=new.task_id and category=new.category
  ) then raise exception 'La categoría debe coincidir con la tarea' using errcode='23514'; end if;
  if new.category='fertilization' and new.status<>'skipped' and (
    jsonb_typeof(new.details->'product') is distinct from 'string' or
    nullif(btrim(new.details->>'product'),'') is null or
    jsonb_typeof(new.details->'quantity') is distinct from 'number' or
    coalesce(new.details->>'unit','') not in ('kg','g','L','mL')
  ) then raise exception 'Registra producto, cantidad y unidad' using errcode='23514'; end if;
  if new.category='fertilization' and new.status<>'skipped' and (new.details->>'quantity')::numeric<=0 then
    raise exception 'Cantidad inválida' using errcode='23514';
  end if;
  if new.details ? 'expense' then
    if jsonb_typeof(new.details->'expense') is distinct from 'number'
      or coalesce(new.details->>'currency','') !~ '^[A-Z]{3}$' then
      raise exception 'Registra gasto y moneda válidos' using errcode='23514';
    end if;
    if (new.details->>'expense')::numeric < 0 then
      raise exception 'Gasto inválido' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger validate_activity before insert on public.activities for each row execute function private.validate_new_activity();

create function public.request_agronomic_calculation(p_crop_id uuid, p_analysis_id uuid default null, p_parent_id uuid default null)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare plot public.crops; analysis public.soil_analyses; calculation public.agronomic_calculations;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into strict plot from public.crops where id=p_crop_id;
  if not exists (select 1 from public.crop_types where id=plot.crop_type_id and slug='cafe') then
    raise exception 'Cálculo disponible para café' using errcode='23514';
  end if;
  if p_analysis_id is not null then
    select * into strict analysis from public.soil_analyses where id=p_analysis_id and crop_id=p_crop_id;
  end if;
  if p_parent_id is not null and not exists (select 1 from public.agronomic_calculations where id=p_parent_id and crop_id=p_crop_id) then
    raise exception 'Versión anterior no válida' using errcode='23514';
  end if;
  insert into public.agronomic_calculations(crop_id,requested_by,parent_id,input_snapshot)
  values (p_crop_id,auth.uid(),p_parent_id,jsonb_build_object(
    'parcel',to_jsonb(plot),
    'soil_analysis',case when p_analysis_id is not null then to_jsonb(analysis) end,
    'activities',coalesce((select jsonb_agg(to_jsonb(a) order by performed_at,id)
      from public.activities a where crop_id=p_crop_id and category='fertilization'),'[]'::jsonb)
  )) returning * into calculation;
  return calculation;
end $$;
revoke all on function public.request_agronomic_calculation(uuid,uuid,uuid) from public,anon;
grant execute on function public.request_agronomic_calculation(uuid,uuid,uuid) to authenticated;

-- Keep legacy plans readable. New case corrections are proposals rather than edits to approved plans.
revoke execute on function public.review_plan(uuid,text,text,jsonb) from authenticated;


insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('agrocic-library','agrocic-library',false,1048576,array['image/webp']);
create policy library_storage_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-library' and (private.is_admin() or exists (
    select 1 from public.library_entries entry where entry.image_path=name and entry.published and entry.reviewed_at is not null
  ))
);
create policy library_storage_manage on storage.objects for all to authenticated
using (bucket_id='agrocic-library' and private.is_admin())
with check (bucket_id='agrocic-library' and private.is_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('agrocic-soil','agrocic-soil',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']);
alter table public.soil_analyses drop constraint soil_analyses_original_path_fkey;
create policy soil_storage_insert on storage.objects for insert to authenticated
with check (bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text);
create policy soil_storage_read on storage.objects for select to authenticated
using (bucket_id='agrocic-soil' and (
  (storage.foldername(name))[1]=auth.uid()::text or
  exists (select 1 from public.soil_analyses a where a.original_path=name and private.can_read_crop(a.crop_id))
));
create policy soil_storage_cleanup on storage.objects for delete to authenticated
using (bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text
  and not exists (select 1 from public.soil_analyses a where a.original_path=name));

create function public.link_soil_analysis(p_crop_id uuid,p_path text,p_source text default null,p_sampled_on date default null)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare analysis public.soil_analyses;
begin
  if not private.owns_crop(p_crop_id) or split_part(p_path,'/',1) is distinct from auth.uid()::text or not exists (
    select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path
  ) then raise exception 'Archivo o parcela no autorizados' using errcode='42501'; end if;
  insert into public.soil_analyses(crop_id,owner_id,original_path,source,sampled_on)
  values (p_crop_id,auth.uid(),p_path,p_source,p_sampled_on) returning * into analysis;
  return analysis;
end $$;
revoke all on function public.link_soil_analysis(uuid,text,text,date) from public,anon;
grant execute on function public.link_soil_analysis(uuid,text,text,date) to authenticated;
grant select, update on public.soil_analyses to service_role;

create function private.check_message_entitlement() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select role into new.author_role from public.profiles where id=new.author_id;
  if new.author_role='farmer' and exists (select 1 from public.profiles where id=new.author_id and modality='premium') then
    raise exception 'Mensajes premium pendientes de configuración' using errcode='P0001', detail='MESSAGE_LIMIT_PENDING';
  end if;
  return new;
end $$;
create trigger check_message_entitlement before insert on public.case_messages for each row
execute function private.check_message_entitlement();


create table public.expense_records (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  incurred_on date not null,
  description text not null check (char_length(trim(description)) between 1 and 200),
  amount numeric not null check (amount>=0 and amount<=1000000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);
alter table public.expense_records enable row level security;
revoke all on public.expense_records from public,anon,authenticated;
grant select, insert(crop_id,incurred_on,description,amount,currency) on public.expense_records to authenticated;
create policy expense_read on public.expense_records for select to authenticated using (private.can_read_crop(crop_id));
create policy expense_insert on public.expense_records for insert to authenticated with check (private.owns_crop(crop_id));
grant insert(crop_id,analysis_id) on public.laboratory_followups to authenticated;
create policy draft_lab_followup on public.laboratory_followups for insert to authenticated with check (
  private.owns_crop(crop_id) and
  (analysis_id is null or exists (select 1 from public.soil_analyses a where a.id=analysis_id and a.crop_id=laboratory_followups.crop_id))
);


create table public.plan_versions (
  revision bigint generated always as identity primary key,
  plan_id uuid not null references public.plans on delete cascade,
  crop_id uuid not null references public.crops on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  snapshot jsonb not null,
  recorded_at timestamptz not null default now()
);
create index plan_version_history on public.plan_versions(plan_id,revision desc);
alter table public.plan_versions enable row level security;
revoke all on public.plan_versions from public,anon,authenticated;
grant select on public.plan_versions to authenticated;
create policy plan_version_read on public.plan_versions for select to authenticated using (private.can_read_crop(crop_id));
insert into public.plan_versions(plan_id,crop_id,actor_id,snapshot)
select id,crop_id,null,to_jsonb(p) from public.plans p;
create function private.snapshot_plan_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.plan_versions(plan_id,crop_id,actor_id,snapshot)
  values (new.id,new.crop_id,auth.uid(),to_jsonb(new));
  return new;
end $$;
create trigger snapshot_plan after insert or update on public.plans for each row
execute function private.snapshot_plan_change();

create function private.audit_workflow_insert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.audit_log(actor_id,action,entity_id,details)
  values (auth.uid(),tg_table_name||'.created',new.id,jsonb_build_object('crop_id',new.crop_id));
  return new;
end $$;
create trigger audit_soil_link after insert on public.soil_analyses for each row execute function private.audit_workflow_insert();
create trigger audit_case_proposal after insert on public.case_proposals for each row execute function private.audit_workflow_insert();
create trigger audit_calculation_request after insert on public.agronomic_calculations for each row execute function private.audit_workflow_insert();
create trigger audit_assignment after insert on public.assignments for each row execute function private.audit_workflow_insert();

create function public.parcel_record_totals(p_crop_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if not private.can_read_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  return jsonb_build_object(
    'expenses', (select coalesce(jsonb_agg(t order by currency),'[]') from (
      select currency,sum(amount) as total,count(*) as records from (
        select details->>'currency' as currency,(details->>'expense')::numeric as amount
        from public.activities where crop_id=p_crop_id and jsonb_typeof(details->'expense')='number'
          and coalesce(details->>'currency','') ~ '^[A-Z]{3}$'
        union all select e.currency,e.amount from public.expense_records e where crop_id=p_crop_id
      ) expenses group by currency
    ) t),
    'production', (select coalesce(jsonb_agg(t order by unit),'[]') from (
      select unit,sum(quantity) as total,count(*) as records
      from public.production_records where crop_id=p_crop_id group by unit
    ) t)
  );
end $$;
revoke all on function public.parcel_record_totals(uuid) from public,anon;
grant execute on function public.parcel_record_totals(uuid) to authenticated;
-- 202612010001_coffee_mvp.sql
-- Confirmed MVP limits apply through the existing serialized enrollment trigger.
-- The hosted database may receive the independent plan editor before this MVP.
-- Preserve any configured limits and its grants if that editor is already installed.
do $$
begin
  if to_regclass('public.plan_limits') is null then
    update public.account_modalities set parcel_limit=5 where code='premium';
    alter table public.account_modalities add constraint coffee_mvp_parcel_limits
      check (parcel_limit is not distinct from (case code when 'free' then 1 else 5 end));
    revoke update on public.account_modalities from authenticated;
    grant update(benefits) on public.account_modalities to authenticated;
  end if;
end;
$$;

create function private.is_premium_farmer() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='farmer' and modality='premium');
$$;
revoke all on function private.is_premium_farmer() from public,anon;
grant execute on function private.is_premium_farmer() to authenticated;

create table public.mvp_staff_permissions (
  user_id uuid not null references public.profiles on delete cascade,
  capability text not null check (capability in ('laboratory','principal_agronomist','commercial_approval')),
  primary key(user_id,capability)
);
alter table public.mvp_staff_permissions enable row level security;
revoke all on public.mvp_staff_permissions from public,anon,authenticated;
grant select on public.mvp_staff_permissions to authenticated;
create policy read_staff_permission on public.mvp_staff_permissions for select to authenticated
  using (user_id=auth.uid() or private.is_admin());

create function private.has_mvp_permission(p_capability text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.mvp_staff_permissions m join public.profiles p on p.id=m.user_id
    where m.user_id=auth.uid() and m.capability=p_capability
      and case when p_capability='principal_agronomist' then p.role='agronomist' else p.role<>'farmer' end);
$$;
revoke all on function private.has_mvp_permission(text) from public,anon;
grant execute on function private.has_mvp_permission(text) to authenticated;

drop policy rules_admin on public.agronomic_rules;
create policy rules_principal on public.agronomic_rules for all to authenticated
  using(private.has_mvp_permission('principal_agronomist'))
  with check(private.has_mvp_permission('principal_agronomist'));

create or replace function private.check_message_entitlement() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select role into new.author_role from public.profiles where id=new.author_id;
  if new.author_role='farmer' and not private.is_premium_farmer() then
    raise exception 'El envío de mensajes de soporte requiere Premium' using errcode='42501';
  end if;
  return new;
end $$;

alter policy soil_storage_insert on storage.objects with check (
  bucket_id='agrocic-soil' and private.is_premium_farmer() and (storage.foldername(name))[1]=auth.uid()::text
);
alter table public.soil_analyses drop constraint soil_analyses_review_status_check;
alter table public.soil_analyses add constraint soil_analyses_review_status_check
  check (review_status in ('pending','validated'));
alter table public.soil_analyses
  add column validated_parameters jsonb,
  add column validated_at timestamptz,
  add column validated_by uuid references public.profiles on delete set null,
  add column reference_consent_at timestamptz;

create function private.check_soil_upload() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and private.is_farmer() and not private.is_premium_farmer() then
    raise exception 'Los análisis propios requieren Premium' using errcode='42501';
  end if;
  return new;
end $$;
create trigger check_soil_upload before insert on public.soil_analyses
  for each row execute function private.check_soil_upload();

create function private.valid_soil_fields(p_fields jsonb) returns boolean
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(p_fields)='array' then
    jsonb_array_length(p_fields) between 1 and 200 and not exists (
      select 1 from jsonb_array_elements(p_fields) f
      where coalesce(jsonb_typeof(f->'value'),'') <> 'number'
        or nullif(trim(f->>'label'),'') is null or nullif(trim(f->>'unit'),'') is null
        or nullif(trim(f->>'table'),'') is null
    )
  else false end;
$$;

create function public.validate_soil_transcription(p_id uuid,p_crop_id uuid,p_fields jsonb)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  if not private.is_admin() then raise exception 'Validación reservada a administración' using errcode='42501'; end if;
  if not private.valid_soil_fields(p_fields) then raise exception 'Registra valor, unidad y tabla de origen' using errcode='22023'; end if;
  update public.soil_analyses set review_status='validated',validated_parameters=p_fields,
    validated_by=auth.uid(),validated_at=now()
    where id=p_id and crop_id=p_crop_id and review_status='pending'
    returning * into saved;
  if not found then raise exception 'Documento o parcela no coinciden, o revisión cerrada' using errcode='P0002'; end if;
  return saved;
end $$;

create function public.consent_soil_reference(p_id uuid,p_crop_id uuid,p_consent boolean)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  update public.soil_analyses set reference_consent_at=case when p_consent then coalesce(reference_consent_at,now()) end
    where id=p_id and crop_id=p_crop_id and owner_id=auth.uid() and review_status='validated'
    returning * into saved;
  if not found then raise exception 'Análisis validado propio requerido' using errcode='42501'; end if;
  return saved;
end $$;
revoke all on function public.validate_soil_transcription(uuid,uuid,jsonb),public.consent_soil_reference(uuid,uuid,boolean) from public,anon;
grant execute on function public.validate_soil_transcription(uuid,uuid,jsonb),public.consent_soil_reference(uuid,uuid,boolean) to authenticated;

alter table public.agronomic_formula_versions drop constraint agronomic_formula_versions_status_check;
alter table public.agronomic_formula_versions add constraint agronomic_formula_versions_status_check
  check (status in ('draft','approved'));
alter table public.agronomic_formula_versions
  add column authored_by uuid default auth.uid() references public.profiles on delete set null,
  add column approved_by uuid references public.profiles on delete set null,
  add column approved_at timestamptz;
drop policy admin_manage on public.agronomic_formula_versions;
drop policy admin_manage on public.stage_questionnaire_versions;
revoke insert,update on public.agronomic_formula_versions,public.stage_questionnaire_versions from authenticated;
grant insert(version,input_schema,parameters) on public.agronomic_formula_versions to authenticated;
grant insert(version,definition) on public.stage_questionnaire_versions to authenticated;
create policy principal_read_formulas on public.agronomic_formula_versions for select to authenticated
  using(private.has_mvp_permission('principal_agronomist'));
create policy principal_write_formulas on public.agronomic_formula_versions for insert to authenticated
  with check(private.has_mvp_permission('principal_agronomist') and authored_by=auth.uid() and status='draft');
create policy principal_read_questionnaires on public.stage_questionnaire_versions for select to authenticated
  using(private.has_mvp_permission('principal_agronomist'));
create policy principal_write_questionnaires on public.stage_questionnaire_versions for insert to authenticated
  with check(private.has_mvp_permission('principal_agronomist') and status='draft');

create function public.approve_agronomic_version(p_id uuid) returns public.agronomic_formula_versions
language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions;
begin
  if not private.has_mvp_permission('principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  update public.agronomic_formula_versions set status='approved',approved_by=auth.uid(),approved_at=now()
    where id=p_id and status='draft' returning * into saved;
  if not found then raise exception 'Versión pendiente no encontrada' using errcode='P0002'; end if;
  return saved;
end $$;
revoke all on function public.approve_agronomic_version(uuid) from public,anon;
grant execute on function public.approve_agronomic_version(uuid) to authenticated;

create table public.lab_samples (
  id uuid primary key,
  crop_id uuid not null,
  owner_id uuid not null,
  technician_id uuid references public.profiles on delete set null,
  analysis_id uuid unique references public.soil_analyses on delete set null,
  created_at timestamptz not null default now(),
  foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);
alter table public.lab_samples enable row level security;
revoke all on public.lab_samples from public,anon,authenticated;
grant select on public.lab_samples to authenticated;
grant select on public.lab_samples to service_role;
create policy read_lab_sample on public.lab_samples for select to authenticated using (
  owner_id=auth.uid() or private.is_admin()
  or (technician_id=auth.uid() and private.has_mvp_permission('laboratory'))
);

create function public.register_lab_sample(p_id uuid,p_crop_id uuid) returns public.lab_samples
language plpgsql security definer set search_path='' as $$
declare saved public.lab_samples;
begin
  if not private.owns_crop(p_crop_id) or not private.is_premium_farmer() then
    raise exception 'Muestras disponibles para la parcela propia con Premium' using errcode='42501';
  end if;
  insert into public.lab_samples(id,crop_id,owner_id) values(p_id,p_crop_id,auth.uid()) on conflict(id) do nothing;
  select * into saved from public.lab_samples where id=p_id and crop_id=p_crop_id and owner_id=auth.uid();
  if not found then raise exception 'Código de muestra en uso' using errcode='23505'; end if;
  return saved;
end $$;

create function public.assign_lab_sample(p_id uuid,p_technician uuid) returns public.lab_samples
language plpgsql security definer set search_path='' as $$
declare saved public.lab_samples;
begin
  if not private.is_admin() then raise exception 'Asignación reservada a administración' using errcode='42501'; end if;
  if not exists (select 1 from public.mvp_staff_permissions m join public.profiles p on p.id=m.user_id
    where m.user_id=p_technician and m.capability='laboratory' and p.role<>'farmer')
    then raise exception 'Personal de laboratorio no autorizado' using errcode='42501'; end if;
  update public.lab_samples set technician_id=p_technician where id=p_id and analysis_id is null returning * into saved;
  if not found then raise exception 'Muestra pendiente no encontrada' using errcode='P0002'; end if;
  return saved;
end $$;

create function private.can_upload_lab_result(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select private.has_mvp_permission('laboratory') and exists(
    select 1 from public.lab_samples where id::text=split_part(p_name,'/',2)
      and technician_id=auth.uid() and analysis_id is null and split_part(p_name,'/',1)='laboratory'
  );
$$;
revoke all on function private.can_upload_lab_result(text) from public,anon;
grant execute on function private.can_upload_lab_result(text) to authenticated;
create policy lab_storage_insert on storage.objects for insert to authenticated
  with check(bucket_id='agrocic-soil' and private.can_upload_lab_result(name));
create function private.can_remove_lab_staging(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select split_part(p_name,'/',1)='laboratory' and private.has_mvp_permission('laboratory')
    and exists(select 1 from public.lab_samples s where s.id::text=split_part(p_name,'/',2)
      and s.technician_id=auth.uid())
    and not exists(select 1 from public.soil_analyses a where a.original_path=p_name);
$$;
revoke all on function private.can_remove_lab_staging(text) from public,anon;
grant execute on function private.can_remove_lab_staging(text) to authenticated;
create policy lab_storage_cleanup on storage.objects for delete to authenticated
  using(bucket_id='agrocic-soil' and private.can_remove_lab_staging(name));
create policy lab_storage_staged_read on storage.objects for select to authenticated
  using(bucket_id='agrocic-soil' and private.can_remove_lab_staging(name));

create function public.link_lab_analysis(p_id uuid,p_path text) returns public.soil_analyses
language plpgsql security definer set search_path='' as $$
declare sample public.lab_samples;
declare saved public.soil_analyses;
begin
  select * into sample from public.lab_samples where id=p_id and technician_id=auth.uid() for update;
  if not found or not private.has_mvp_permission('laboratory') then
    raise exception 'Muestra no asignada' using errcode='42501';
  end if;
  if sample.analysis_id is not null then raise exception 'Muestra ya procesada' using errcode='23505'; end if;
  if split_part(p_path,'/',2)<>p_id::text or not private.can_upload_lab_result(p_path)
    or not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path) then
    raise exception 'Archivo de muestra no autorizado' using errcode='42501';
  end if;
  insert into public.soil_analyses(crop_id,owner_id,original_path,source)
    values(sample.crop_id,sample.owner_id,p_path,'Resultado de laboratorio') returning * into saved;
  update public.lab_samples set analysis_id=saved.id where id=p_id;
  return saved;
end $$;
revoke all on function public.register_lab_sample(uuid,uuid),public.assign_lab_sample(uuid,uuid),
  public.link_lab_analysis(uuid,text) from public,anon;
grant execute on function public.register_lab_sample(uuid,uuid),public.assign_lab_sample(uuid,uuid),
  public.link_lab_analysis(uuid,text) to authenticated;

create table public.activity_corrections (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  activity_id uuid references public.activities on delete cascade,
  plan_version_id bigint references public.plan_versions(revision) on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  before_values jsonb not null,
  proposed_values jsonb not null,
  justification text not null check(length(btrim(justification)) between 1 and 10000),
  technical_basis text not null check(length(btrim(technical_basis)) between 1 and 10000),
  status text not null default 'pending' check(status='pending'),
  created_at timestamptz not null default now(),
  check(num_nonnulls(activity_id,plan_version_id)=1)
);
alter table public.activity_corrections enable row level security;
revoke all on public.activity_corrections from public,anon,authenticated;
grant select on public.activity_corrections to authenticated;
create policy read_activity_correction on public.activity_corrections for select to authenticated
  using(private.can_read_crop(crop_id));

create function public.propose_activity_correction(p_crop uuid,p_activity uuid,p_version bigint,
  p_values jsonb,p_justification text,p_basis text) returns public.activity_corrections
language plpgsql security definer set search_path='' as $$
declare previous jsonb;
declare saved public.activity_corrections;
begin
  if not exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id
      where a.crop_id=p_crop and a.agronomist_id=auth.uid() and p.role='agronomist') then
    raise exception 'Parcela no asignada' using errcode='42501';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' or p_values='{}' or num_nonnulls(p_activity,p_version)<>1 then
    raise exception 'Selecciona un registro y aporta cambios' using errcode='22023';
  end if;
  if p_activity is not null then
    select to_jsonb(a) into previous from public.activities a where id=p_activity and crop_id=p_crop;
  else
    select snapshot into previous from public.plan_versions where revision=p_version and crop_id=p_crop;
  end if;
  if previous is null then raise exception 'Registro de parcela no encontrado' using errcode='P0002'; end if;
  insert into public.activity_corrections(crop_id,activity_id,plan_version_id,before_values,
    proposed_values,justification,technical_basis) values(p_crop,p_activity,p_version,previous,p_values,p_justification,p_basis)
    returning * into saved;
  return saved;
end $$;
revoke all on function public.propose_activity_correction(uuid,uuid,bigint,jsonb,text,text) from public,anon;
grant execute on function public.propose_activity_correction(uuid,uuid,bigint,jsonb,text,text) to authenticated;

create function private.check_application_plan_version() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.details ? 'plan_version_id' and not exists (
    select 1 from public.plan_versions where crop_id=new.crop_id and revision::text=new.details->>'plan_version_id'
  ) then raise exception 'Versión del plan ajena a la parcela' using errcode='23503'; end if;
  return new;
end $$;
create trigger check_application_plan_version before insert on public.activities
  for each row execute function private.check_application_plan_version();

alter table public.production_records add column crop_form text not null default 'coffee_cherry';
-- NOT VALID preserves historical units while checking every new write.
alter table public.production_records add constraint coffee_cherry_units
  check(crop_form='coffee_cherry' and unit in ('kg','quintal')) not valid;

create table public.coffee_sales (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  sold_on date not null,
  quantity numeric not null check(quantity>0 and quantity<=1000000000),
  unit text not null check(unit in ('kg','quintal')),
  unit_price numeric not null check(unit_price>=0 and unit_price<=1000000000),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);
alter table public.coffee_sales enable row level security;
revoke all on public.coffee_sales from public,anon,authenticated;
grant select,insert(crop_id,sold_on,quantity,unit,unit_price,currency) on public.coffee_sales to authenticated;
create policy own_sales_read on public.coffee_sales for select to authenticated
  using(private.owns_crop(crop_id) and private.is_premium_farmer());
create policy own_sales_write on public.coffee_sales for insert to authenticated
  with check(private.owns_crop(crop_id) and private.is_premium_farmer());

alter table public.expense_records add column campaign text check(length(btrim(campaign)) between 1 and 120);
grant insert(campaign) on public.expense_records to authenticated;

create or replace function public.parcel_record_totals(p_crop_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if not private.can_read_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  return jsonb_build_object(
    'expenses', case when private.is_premium_farmer() and private.owns_crop(p_crop_id) then (
      select coalesce(jsonb_agg(t order by currency,origin,campaign),'[]') from (
        select currency,origin,campaign,sum(amount) as total,count(*) as records from (
          select details->>'currency' as currency,
            case when category='fertilization' then 'fertilization' else 'other_activity' end as origin,
            details->>'campaign' as campaign,(details->>'expense')::numeric as amount
          from public.activities where crop_id=p_crop_id
            and jsonb_typeof(details->'expense')='number' and coalesce(details->>'currency','') ~ '^[A-Z]{3}$'
          union all select e.currency,'independent',e.campaign,e.amount from public.expense_records e where crop_id=p_crop_id
        ) expenses group by currency,origin,campaign
      ) t
    ) else '[]'::jsonb end,
    'production', (select coalesce(jsonb_agg(t order by unit),'[]') from (
      select unit,sum(quantity) as total,count(*) as records from public.production_records
      where crop_id=p_crop_id group by unit
    ) t)
  );
end $$;

alter table public.soil_references
  add column external_id text unique,
  add column document_sha256 text unique check(document_sha256 ~ '^[0-9a-f]{64}$'),
  add column region text check(region='San Martín'),
  add column altitude_m numeric check(altitude_m between -500 and 9000);
alter table public.soil_references add constraint territorial_reference_fields check(
  external_id is not null and length(trim(external_id)) between 1 and 160
  and document_sha256 is not null and region is not null and altitude_m is not null
  and private.valid_soil_fields(parameters)
) not valid;
grant execute on function private.valid_soil_fields(jsonb) to authenticated;

alter table public.commercial_products
  add column composition text,
  add column technical_sheet_url text check(technical_sheet_url ~ '^https://'),
  add column photo_url text check(photo_url ~ '^https://'),
  add column price numeric check(price>=0),
  add column currency text check(currency ~ '^[A-Z]{3}$'),
  add column contact_url text check(contact_url ~ '^https://'),
  add column approval_basis text,
  add column approved_at timestamptz,
  add column approved_by uuid references public.profiles on delete set null;
alter table public.commercial_products drop constraint commercial_products_status_check;
alter table public.commercial_products add constraint commercial_products_status_check check(status in ('draft','approved'));
revoke insert,update on public.commercial_products from authenticated;
grant insert(supplier_id,name,technical_notes,composition,technical_sheet_url,photo_url,price,currency,contact_url)
  on public.commercial_products to authenticated;
alter table public.commercial_agreements add constraint annual_sponsorship check (
  not sponsored or (starts_on is not null and ends_on=(starts_on + interval '1 year')::date - 1)
) not valid;

create function public.approve_commercial_product(p_id uuid,p_basis text)
returns public.commercial_products language plpgsql security definer set search_path='' as $$
declare saved public.commercial_products;
begin
  if not private.has_mvp_permission('commercial_approval') then
    raise exception 'Autorización reservada a la directiva' using errcode='42501';
  end if;
  if length(trim(coalesce(p_basis,''))) not between 1 and 10000 then
    raise exception 'Indica el respaldo técnico de la aprobación' using errcode='22023';
  end if;
  update public.commercial_products set status='approved',approval_basis=p_basis,approved_at=now(),approved_by=auth.uid()
    where id=p_id and status='draft' and length(trim(coalesce(composition,'')))>0 returning * into saved;
  if not found then raise exception 'Producto pendiente con composición requerido' using errcode='P0002'; end if;
  return saved;
end $$;
create policy approver_read_products on public.commercial_products for select to authenticated
  using(private.has_mvp_permission('commercial_approval'));

create function public.coffee_commercial_catalog()
returns table(id uuid, composition text, sponsored boolean, name text, photo_url text,
  technical_sheet_url text, price numeric, currency text, contact_url text)
language sql stable security definer set search_path='' as $$
  select p.id,p.composition,a.sponsored,
    case when a.sponsored then p.name end,
    case when a.sponsored then p.photo_url end,
    case when a.sponsored then p.technical_sheet_url end,
    case when a.sponsored then p.price end,
    case when a.sponsored then p.currency end,
    case when a.sponsored then p.contact_url end
  from public.commercial_products p cross join lateral (
    select exists(select 1 from public.commercial_agreements l where l.product_id=p.id
      and l.sponsored and current_date between l.starts_on and l.ends_on
      and l.ends_on=(l.starts_on+interval '1 year')::date-1) as sponsored
  ) a
  where p.status='approved' and auth.uid() is not null;
$$;
revoke all on function public.approve_commercial_product(uuid,text),public.coffee_commercial_catalog() from public,anon;
grant execute on function public.approve_commercial_product(uuid,text),public.coffee_commercial_catalog() to authenticated;

-- 202612010002_learning_youtube.sql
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

-- 202612010003_editable_parcel_limits.sql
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

-- 202612030001_observation_evidence.sql
create table public.report_photos (
  report_id uuid not null references public.reports(id) on delete cascade,
  path text not null unique references public.media_files(path) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (report_id, path)
);
alter table public.report_photos enable row level security;
revoke all on public.report_photos from public, anon, authenticated;
grant select on public.report_photos to authenticated;
create policy report_photos_read on public.report_photos for select to authenticated
  using (exists (select 1 from public.reports r where r.id = report_id and private.can_read_crop(r.crop_id)));

create function public.attach_report_photo(p_report_id uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare report public.reports;
begin
  select * into report from public.reports where id = p_report_id and owner_id = auth.uid() for update;
  if not found or not private.owns_crop(report.crop_id) then
    raise exception 'Reporte no autorizado' using errcode = '42501';
  end if;
  if exists (select 1 from public.report_photos where report_id = p_report_id and path = p_path) then return p_path; end if;
  if report.status <> 'saved' then raise exception 'El reporte ya se envió a revisión' using errcode = '23514'; end if;
  if not exists (select 1 from public.media_files m where m.path = p_path and m.owner_id = auth.uid()
      and m.crop_id = report.crop_id and m.mime_type = 'image/webp') then
    raise exception 'Foto no autorizada' using errcode = '42501';
  end if;
  if p_path = any(report.photo_paths) then return p_path; end if;
  if cardinality(report.photo_paths) + (select count(*) from public.report_photos where report_id = p_report_id) >= 6 then
    raise exception 'El reporte admite hasta seis fotos' using errcode = '23514';
  end if;
  insert into public.report_photos(report_id, path) values (p_report_id, p_path);
  return p_path;
end;
$$;
revoke all on function public.attach_report_photo(uuid,text) from public, anon;
grant execute on function public.attach_report_photo(uuid,text) to authenticated;

create function private.check_report_followup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.details->'parent_report_id' is distinct from new.details->'parent_report_id') then
    raise exception 'El antecedente del seguimiento no se puede cambiar' using errcode = '23514';
  end if;
  if new.details->>'parent_report_id' is not null then
    if not exists (select 1 from public.reports parent where parent.id = (new.details->>'parent_report_id')::uuid
        and parent.id <> new.id and parent.crop_id = new.crop_id and parent.owner_id = new.owner_id
        and parent.observed_at <= new.observed_at) then
      raise exception 'Antecedente no autorizado para esta parcela' using errcode = '42501';
    end if;
    if coalesce(new.details->>'location_match','unknown') not in ('same_sector','same_plant','different','unknown') then
      raise exception 'Relación de ubicación no válida' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.check_report_followup() from public, anon, authenticated;
create trigger report_followup before insert or update of details on public.reports
  for each row execute function private.check_report_followup();
create index reports_followup_idx on public.reports(crop_id, (details->>'parent_report_id'))
  where details ? 'parent_report_id';

create function private.check_report_photo_parcel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.media_files m where m.path = any(new.photo_paths)
      and m.crop_id is not null and m.crop_id <> new.crop_id) then
    raise exception 'El adjunto pertenece a otra parcela' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.check_report_photo_parcel() from public, anon, authenticated;
create trigger report_photo_parcel before insert or update of photo_paths on public.reports
  for each row execute function private.check_report_photo_parcel();

-- 202612030002_field_agenda.sql
update public.account_modalities set parcel_limit=5 where code='premium' and parcel_limit is null;

create table public.field_rules (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null check (rule_key ~ '^[a-z0-9-]{2,80}$'),
  version integer not null check (version > 0),
  stage text not null check (stage in ('nursery','growing','productive','harvest')),
  event text not null check (event in ('transplant','preflower','fertilization','observation')),
  symptom text check (symptom in ('spots','yellowing','insects','low_vigor','other')),
  mode text check (mode in ('organic','chemical')),
  offset_days integer not null check (offset_days between 0 and 730),
  work_time time,
  title text not null check (length(btrim(title)) between 1 and 160),
  category text not null check (category in ('observation','fertilization','maintenance','harvest','other')),
  explanation text not null check (length(btrim(explanation)) between 1 and 3000),
  steps text[] not null check (cardinality(steps) between 1 and 20),
  tip text check (length(tip) <= 1000),
  requires_rule_key text check (requires_rule_key <> rule_key),
  review_only boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  superseded_at timestamptz,
  unique(rule_key,version),
  check (event = 'observation' or symptom is null),
  check (category <> 'fertilization' or review_only)
);
create unique index field_rule_current on public.field_rules(rule_key) where approved_at is not null and superseded_at is null;
alter table public.field_rules enable row level security;
revoke all on public.field_rules from public,anon,authenticated;
grant select on public.field_rules to authenticated;
grant insert(rule_key,version,stage,event,symptom,mode,offset_days,work_time,title,category,explanation,steps,tip,requires_rule_key,review_only) on public.field_rules to authenticated;
create policy field_rule_read on public.field_rules for select to authenticated
  using (approved_at is not null or exists(select 1 from public.mvp_staff_permissions p where p.user_id=auth.uid() and p.capability='principal_agronomist'));
create policy field_rule_add on public.field_rules for insert to authenticated with check (
  created_by=auth.uid() and exists(select 1 from public.mvp_staff_permissions p where p.user_id=auth.uid() and p.capability='principal_agronomist')
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='agronomist')
);

create function public.approve_field_rule(p_rule_id uuid) returns public.field_rules
language plpgsql security definer set search_path='' as $$
declare draft public.field_rules;
begin
  if not exists(select 1 from public.mvp_staff_permissions p join public.profiles u on u.id=p.user_id
      where p.user_id=auth.uid() and p.capability='principal_agronomist' and u.role='agronomist') then
    raise exception 'Sólo el agrónomo principal puede aprobar reglas' using errcode='42501';
  end if;
  select * into draft from public.field_rules where id=p_rule_id;
  if not found then raise exception 'Regla no encontrada' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(draft.rule_key,24));
  select * into draft from public.field_rules where id=p_rule_id for update;
  if draft.approved_at is not null then return draft; end if;
  if exists(select 1 from public.field_rules r where r.rule_key=draft.rule_key and r.approved_at is not null and r.version>=draft.version) then
    raise exception 'La versión debe ser posterior a la vigente' using errcode='23514';
  end if;
  if draft.requires_rule_key is not null and not exists(select 1 from public.field_rules r where r.rule_key=draft.requires_rule_key
      and r.stage=draft.stage and r.approved_at is not null and r.superseded_at is null and not r.review_only
      and r.requires_rule_key is null) then
    raise exception 'El requisito debe ser una labor vigente e independiente de la misma etapa' using errcode='23514';
  end if;
  update public.field_rules set superseded_at=now() where rule_key=draft.rule_key and approved_at is not null and superseded_at is null;
  update public.field_rules set approved_by=auth.uid(),approved_at=now() where id=p_rule_id returning * into draft;
  return draft;
end;
$$;
revoke all on function public.approve_field_rule(uuid) from public,anon;
grant execute on function public.approve_field_rule(uuid) to authenticated;

alter table public.tasks add column field_rule_id uuid references public.field_rules(id),
  add column field_event_key text, add column field_obsolete boolean not null default false;
create unique index field_task_event on public.tasks(crop_id,field_rule_id,field_event_key);
create function private.protect_field_task() returns trigger language plpgsql set search_path='' as $$
begin
  if old.field_rule_id is not null and (new.title,new.category,new.notes,new.due_at) is distinct from (old.title,old.category,old.notes,old.due_at) then
    raise exception 'La fecha y los datos de esta labor proceden de una regla aprobada' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger protect_field_task before update of title,category,notes,due_at on public.tasks
  for each row execute function private.protect_field_task();
create table public.field_review_cases (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  rule_id uuid not null references public.field_rules(id),
  event_key text not null, reason text not null,
  source_report_id uuid references public.reports(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(crop_id,rule_id,event_key)
);
alter table public.field_review_cases enable row level security;
revoke all on public.field_review_cases from public,anon,authenticated;
grant select on public.field_review_cases to authenticated;
create policy field_cases_read on public.field_review_cases for select to authenticated
  using(private.can_read_crop(crop_id));

create function public.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; actual public.activities; event_key text; review_case uuid;
  missing jsonb:='[]'::jsonb; sources jsonb:='[]'::jsonb;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into parcel from public.crops where id=p_crop_id for update;
  select details into profile from public.plans where crop_id=p_crop_id order by updated_at desc,id limit 1;
  profile=coalesce(profile,'{}'::jsonb);
  if parcel.stage='unknown' then missing=missing || jsonb_build_array('Confirma la etapa del cafetal.'); end if;
  for rule in select * from public.field_rules r where r.stage=parcel.stage and r.approved_at is not null and r.superseded_at is null loop
    event_on=null; event_key=null; observation=null; actual=null;
    if rule.mode is not null and nullif(profile->>'fertilization_mode','') is null then
      missing=missing || jsonb_build_array('Completa la modalidad de fertilización.'); continue;
    elsif rule.mode is not null and rule.mode is distinct from profile->>'fertilization_mode' then
      continue;
    end if;
    if rule.event='observation' then
      select * into observation from public.reports r where r.crop_id=p_crop_id and r.kind in ('crop','incident')
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=observation.id::text;
    elsif rule.event='fertilization' then
      select * into actual from public.activities a where a.crop_id=p_crop_id and a.category='fertilization' and a.status<>'skipped'
        order by a.performed_at desc,a.id limit 1;
      event_on=(actual.performed_at at time zone 'America/Lima')::date;
      if actual.id is null then
        begin event_on=nullif(profile->>'last_application','')::date; exception when invalid_datetime_format or datetime_field_overflow then event_on=null; end;
      end if;
      event_key=coalesce(actual.id::text,event_on::text);
    else
      begin
        event_on=nullif(profile->>(case when rule.event='transplant' then 'transplanted_on' else 'last_preflowering_on' end),'')::date;
      exception when invalid_datetime_format or datetime_field_overflow then event_on=null;
      end;
      event_key=event_on::text;
    end if;
    if event_on is null then
      if rule.event<>'observation' then missing=missing || jsonb_build_array(case rule.event when 'transplant' then 'Completa la fecha de trasplante.' when 'preflower' then 'Completa la fecha de prefloración.' else 'Completa la fecha de la última fertilización.' end); end if;
      continue;
    end if;
    if rule.review_only or (rule.event='fertilization' and actual.details->'capture_incomplete'='true'::jsonb) then
      review_case=null;
      insert into public.field_review_cases(crop_id,rule_id,event_key,reason,source_report_id)
      values(p_crop_id,rule.id,event_key,rule.explanation,observation.id) on conflict do nothing returning id into review_case;
      if review_case is not null then
        insert into public.notifications(user_id,title,body,target_type,target_id)
        select a.agronomist_id,'Labor por revisar',rule.title,'task',review_case from public.assignments a
          join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and coalesce((p.notification_preferences->>'reviews')::boolean,true);
      end if;
      continue;
    end if;
    sources=sources || jsonb_build_array(jsonb_build_object('rule',rule.id,'event',event_key));
    if exists (select 1 from public.tasks t join public.field_rules previous on previous.id=t.field_rule_id
        where t.crop_id=p_crop_id and previous.rule_key=rule.rule_key and t.field_event_key=event_key and t.status in ('completed','skipped')) then continue; end if;
    insert into public.tasks(crop_id,owner_id,category,title,notes,due_at,field_rule_id,field_event_key)
    values(p_crop_id,parcel.owner_id,rule.category,rule.title,rule.explanation,
      ((event_on+rule.offset_days) + coalesce(rule.work_time,time '00:00')) at time zone 'America/Lima',rule.id,event_key)
      on conflict(crop_id,field_rule_id,field_event_key) do update set field_obsolete=false where public.tasks.field_obsolete;
  end loop;
  update public.tasks t set field_obsolete=true where t.crop_id=p_crop_id and t.field_rule_id is not null and t.status in ('pending','partial')
    and not t.field_obsolete and not sources @> jsonb_build_array(jsonb_build_object('rule',t.field_rule_id,'event',t.field_event_key));
  return jsonb_build_object('missing',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from jsonb_array_elements(missing) item),
    'review_count',(select count(*) from public.field_review_cases where crop_id=p_crop_id));
end;
$$;
revoke all on function public.evaluate_field_agenda(uuid) from public,anon;
grant execute on function public.evaluate_field_agenda(uuid) to authenticated;

create or replace function private.validate_new_activity() returns trigger
language plpgsql set search_path='' as $$
declare linked public.tasks; rule public.field_rules;
begin
  if new.task_id is not null then
    select * into linked from public.tasks where id=new.task_id and category=new.category;
    if not found then raise exception 'La categoría debe coincidir con la tarea' using errcode='23514'; end if;
    if linked.field_rule_id is not null then
      select * into rule from public.field_rules where id=linked.field_rule_id;
      if linked.field_obsolete or rule.superseded_at is not null or not exists(select 1 from public.crops where id=new.crop_id and stage=rule.stage) then
        raise exception 'La labor cambió. Consulta la agenda actual' using errcode='23514';
      end if;
      if (new.performed_at at time zone 'America/Lima')::date < (linked.due_at at time zone 'America/Lima')::date then
        raise exception 'La labor aún no está disponible' using errcode='23514';
      end if;
      if rule.requires_rule_key is not null and not exists (select 1 from public.tasks t join public.field_rules r on r.id=t.field_rule_id
        where t.crop_id=new.crop_id and t.status='completed' and r.rule_key=rule.requires_rule_key and r.stage=rule.stage and t.due_at<=linked.due_at) then
        raise exception 'Primero completa la labor anterior' using errcode='23514';
      end if;
    end if;
  end if;
  if new.category='fertilization' and new.status<>'skipped' then
    if coalesce(new.details->'capture_incomplete','false'::jsonb) <> 'true'::jsonb and (
        nullif(btrim(new.details->>'product'),'') is null or new.details->>'quantity' is null or new.details->>'unit' is null) then
      raise exception 'Registra producto, cantidad y unidad o indica qué desconoces' using errcode='23514';
    end if;
    if (new.details->>'product' is not null and jsonb_typeof(new.details->'product') <> 'string')
      or (new.details->>'quantity' is not null and (jsonb_typeof(new.details->'quantity') <> 'number' or (new.details->>'quantity')::numeric<=0))
      or (new.details->>'unit' is not null and new.details->>'unit' not in ('kg','g','L','mL','g/planta'))
      or (new.details->>'plants_treated' is not null and (jsonb_typeof(new.details->'plants_treated') <> 'number' or new.details->>'plants_treated' !~ '^[1-9][0-9]*$'))
      or (new.details->>'hectares_treated' is not null and (jsonb_typeof(new.details->'hectares_treated') <> 'number' or (new.details->>'hectares_treated')::numeric<=0)) then
      raise exception 'Revisa las unidades y cantidades de la aplicación' using errcode='23514';
    end if;
  end if;
  if new.details ? 'expense' then
    if jsonb_typeof(new.details->'expense') is distinct from 'number' or coalesce(new.details->>'currency','') !~ '^[A-Z]{3}$' then
      raise exception 'Registra gasto y moneda válidos' using errcode='23514';
    end if;
    if (new.details->>'expense')::numeric < 0 then raise exception 'Gasto inválido' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;

-- 202612030003_learning_rewards.sql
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

create table public.field_rule_illustrations (
  field_rule_id uuid primary key references public.field_rules(id) on delete cascade,
  webp_base64 text not null check (length(webp_base64) between 16 and 262144),
  alt_text text not null check (length(btrim(alt_text)) between 1 and 180)
);

alter table public.field_rule_illustrations enable row level security;
revoke all on public.field_rule_illustrations from public, anon, authenticated;
grant select on public.field_rule_illustrations to authenticated;
create policy field_rule_illustrations_read on public.field_rule_illustrations
  for select to authenticated using (
    exists (select 1 from public.field_rules r where r.id = field_rule_id)
  );

create function public.save_field_rule_illustration(p_rule_id uuid, p_webp_base64 text, p_alt_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare draft public.field_rules; webp bytea;
begin
  if not exists (
    select 1 from public.mvp_staff_permissions p join public.profiles u on u.id = p.user_id
    where u.id = auth.uid() and u.role = 'agronomist' and p.capability = 'principal_agronomist'
  ) then
    raise exception 'Sólo el agrónomo principal puede editar la ilustración' using errcode = '42501';
  end if;

  select * into draft from public.field_rules where id = p_rule_id for update;
  if not found then raise exception 'Regla no encontrada' using errcode = 'P0002'; end if;
  if draft.approved_at is not null then
    raise exception 'Crea una nueva versión para cambiar una ilustración aprobada' using errcode = '23514';
  end if;

  if p_webp_base64 is null or length(p_webp_base64) > 262144 then
    raise exception 'Ilustración WebP inválida' using errcode = '22023';
  end if;
  webp := decode(p_webp_base64, 'base64');
  if octet_length(webp) < 20 or substring(webp from 1 for 4) <> convert_to('RIFF', 'UTF8')
    or substring(webp from 9 for 4) <> convert_to('WEBP', 'UTF8') then
    raise exception 'Ilustración WebP inválida' using errcode = '22023';
  end if;

  insert into public.field_rule_illustrations(field_rule_id, webp_base64, alt_text)
  values (p_rule_id, p_webp_base64, btrim(p_alt_text))
  on conflict (field_rule_id) do update
  set webp_base64 = excluded.webp_base64, alt_text = excluded.alt_text;
end;
$$;

revoke all on function public.save_field_rule_illustration(uuid,text,text) from public, anon;
grant execute on function public.save_field_rule_illustration(uuid,text,text) to authenticated;

alter function public.evaluate_field_agenda(uuid) set schema private;
revoke all on function private.evaluate_field_agenda(uuid) from public, anon, authenticated;

create function public.evaluate_field_agenda(p_crop_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare evaluation jsonb; routine_evaluated boolean;
begin
  evaluation := private.evaluate_field_agenda(p_crop_id);
  select exists (
    select 1 from public.crops c
    join public.field_rules r on r.stage = c.stage and r.approved_at is not null
      and r.superseded_at is null and not r.review_only
    left join lateral (
      select p.details->>'fertilization_mode' as mode from public.plans p
      where p.crop_id = c.id order by p.updated_at desc, p.id limit 1
    ) plan on true
    where c.id = p_crop_id and (r.mode is null or r.mode = plan.mode)
  ) into routine_evaluated;
  return evaluation || jsonb_build_object('routine_evaluated',
    routine_evaluated and jsonb_array_length(evaluation->'missing') = 0);
end;
$$;

revoke all on function public.evaluate_field_agenda(uuid) from public, anon;
grant execute on function public.evaluate_field_agenda(uuid) to authenticated;


-- Extend the existing parcel analyses without changing existing sample IDs.
alter table public.soil_analyses alter column crop_id drop not null,
  alter column owner_id drop not null, alter column original_path drop not null,
  add column created_by uuid references public.profiles on delete set null,
  add column updated_at timestamptz not null default now(),
  add column revision integer not null default 1,
  add column sample_code text,
  add column report_code text,
  add column origin text not null default 'upload' check(origin in ('upload','manual','excel','legacy')),
  add column sample_type text not null default 'own' check(sample_type in ('own','reference')),
  add column report_date date,
  add column depth_cm numeric check(depth_cm > 0),
  add column location_id uuid,
  add column latitude double precision check(latitude between -90 and 90),
  add column longitude double precision check(longitude between -180 and 180),
  add column altitude_m double precision check(altitude_m between -500 and 9000),
  add column coordinates_origin jsonb,
  add column proposed_parameters jsonb not null default '[]',
  add column observations text,
  add column review_notes text,
  add column evidence_path text,
  add column source_sha256 text,
  add column source_row text,
  add column legacy_reference_id uuid unique references public.soil_references,
  add column reference_authorized_at timestamptz,
  add column reference_authorized_by uuid references public.profiles on delete set null,
  add column retired_at timestamptz,
  add constraint soil_crop_owner_pair check ((crop_id is null) = (owner_id is null)),
  add constraint soil_location_pair check ((latitude is null) = (longitude is null));
alter table public.soil_analyses drop constraint soil_analyses_review_status_check;
alter table public.soil_analyses add constraint soil_analyses_review_status_check
  check(review_status in ('draft','pending','validated'));
create unique index soil_import_retry on public.soil_analyses(created_by,source_sha256,source_row)
  where source_sha256 is not null and source_row is not null;
create index soil_sample_queries on public.soil_analyses(crop_id,sampled_on desc);

create table public.soil_localities (
  id uuid primary key default gen_random_uuid(),
  normalized_key text not null unique,
  department text not null, province text, district text, locality text
);
alter table public.soil_analyses add foreign key(location_id) references public.soil_localities;
create table public.soil_analysis_revisions (
  analysis_id uuid not null references public.soil_analyses on delete cascade,
  revision integer not null, actor_id uuid references public.profiles on delete set null,
  changed_at timestamptz not null default now(), reason text,
  snapshot jsonb not null, primary key(analysis_id,revision)
);
create table public.soil_workspace_revision (
  user_id uuid primary key references public.profiles on delete cascade,
  updated_at timestamptz not null default now()
);

create function private.can_manage_soil(p_crop uuid,p_creator uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_admin() or (exists(select 1 from public.profiles where id=auth.uid() and role='agronomist')
    and (case when p_crop is null then p_creator=auth.uid() else private.can_review_crop(p_crop) end));
$$;
revoke all on function private.can_manage_soil(uuid,uuid) from public,anon;
grant execute on function private.can_manage_soil(uuid,uuid) to authenticated;

alter table public.soil_localities enable row level security;
alter table public.soil_analysis_revisions enable row level security;
alter table public.soil_workspace_revision enable row level security;
revoke all on public.soil_localities,public.soil_analysis_revisions,public.soil_workspace_revision from public,anon,authenticated;
grant select on public.soil_localities,public.soil_analysis_revisions,public.soil_workspace_revision to authenticated;
grant select on public.soil_localities to service_role;
drop policy crop_read on public.soil_analyses;
create policy soil_record_read on public.soil_analyses for select to authenticated using (
  private.can_manage_soil(crop_id,created_by) or (owner_id=auth.uid() and (origin='upload' or review_status='validated'))
);
create policy soil_locality_read on public.soil_localities for select to authenticated using (
  private.is_admin() or exists(select 1 from public.soil_analyses a where a.location_id=soil_localities.id)
);
create policy soil_history_read on public.soil_analysis_revisions for select to authenticated using (
  exists(select 1 from public.soil_analyses a where a.id=analysis_id and private.can_manage_soil(a.crop_id,a.created_by))
);
create policy soil_revision_read on public.soil_workspace_revision for select to authenticated using(user_id=auth.uid());

drop policy soil_storage_read on storage.objects;
drop policy soil_storage_insert on storage.objects;
create policy soil_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text and
  (private.is_premium_farmer() or private.can_manage_soil(null,auth.uid()))
);
create policy soil_storage_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-soil' and exists(select 1 from public.soil_analyses a
    where (a.original_path=name or (a.evidence_path=name and (private.is_admin() or a.created_by=auth.uid()))))
);
drop policy soil_storage_cleanup on storage.objects;
create function private.soil_file_in_use(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.soil_analyses a where a.original_path=p_path or a.evidence_path=p_path);
$$;
revoke all on function private.soil_file_in_use(text) from public,anon;
grant execute on function private.soil_file_in_use(text) to authenticated;
create policy soil_storage_staging_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text and not private.soil_file_in_use(name)
);
create policy soil_storage_cleanup on storage.objects for delete to authenticated using (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text and not private.soil_file_in_use(name)
);
update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
where id='agrocic-soil' and not ('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'=any(allowed_mime_types));

create function private.notify_soil_workspace(p_crop uuid,p_creator uuid,p_all boolean default false) returns void
language sql security definer set search_path='' as $$
  insert into public.soil_workspace_revision(user_id,updated_at)
  select p.id,clock_timestamp() from public.profiles p
  where p_all or p.role='admin' or p.id=p_creator or exists(
    select 1 from public.crops c where c.id=p_crop and (c.owner_id=p.id or (p.role='agronomist' and exists(
      select 1 from public.assignments a where a.crop_id=c.id and a.agronomist_id=p.id))))
  order by p.id on conflict(user_id) do update set updated_at=excluded.updated_at;
$$;
revoke all on function private.notify_soil_workspace(uuid,uuid,boolean) from public,anon,authenticated;
create function private.track_soil_analysis() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    new.revision=old.revision+1;
    new.updated_at=clock_timestamp();
    insert into public.soil_analysis_revisions(analysis_id,revision,actor_id,reason,snapshot)
      values(old.id,old.revision,auth.uid(),new.review_notes,to_jsonb(old));
  end if;
  return new;
end $$;
create trigger soil_analysis_history before update on public.soil_analyses for each row execute function private.track_soil_analysis();
create function private.notify_soil_analysis() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.notify_soil_workspace(case when new.review_status='draft' and new.origin<>'upload' then null else new.crop_id end,new.created_by,new.reference_authorized_at is not null
    or (tg_op='UPDATE' and old.reference_authorized_at is not null));
  return new;
end $$;
create trigger soil_analysis_notice after insert or update on public.soil_analyses for each row execute function private.notify_soil_analysis();

create function private.soil_location_key(p_value text) returns text language sql immutable set search_path='' as $$
  select regexp_replace(translate(lower(trim(coalesce(p_value,''))),'áéíóúü','aeiouu'),'\s+',' ','g');
$$;

-- Carry pre-existing reference candidates into the shared workspace without authorizing use.
insert into public.soil_localities(normalized_key,department)
select distinct private.soil_location_key(region)||'|||',region from public.soil_references where region is not null
on conflict(normalized_key) do nothing;
insert into public.soil_analyses(id,legacy_reference_id,sample_code,source,sampled_on,created_at,updated_at,origin,sample_type,
  location_id,latitude,longitude,altitude_m,proposed_parameters,source_sha256,review_status,observations)
select case when a.id is null then r.id else gen_random_uuid() end,r.id,coalesce(r.external_id,r.id::text),r.source,r.sampled_on,r.created_at,r.created_at,
  'legacy','reference',l.id,r.latitude,r.longitude,r.altitude_m,r.parameters,r.document_sha256,'pending',
  'Referencia histórica. Verifica procedencia y unidades antes de habilitarla.'
from public.soil_references r left join public.soil_analyses a on a.id=r.id
left join public.soil_localities l on l.normalized_key=private.soil_location_key(r.region)||'|||';

create function public.save_soil_samples(p_samples jsonb) returns setof public.soil_analyses
language plpgsql security definer set search_path='' as $$
declare item jsonb; saved public.soil_analyses; previous public.soil_analyses; loc uuid; plot uuid;
  owner uuid; sample_id uuid; actor uuid:=auth.uid(); dept text; prov text; dist text; locality_name text; path text;
begin
  if not exists(select 1 from public.profiles where id=actor and role in ('admin','agronomist')) then
    raise exception 'Solo el personal autorizado puede registrar análisis' using errcode='42501';
  end if;
  if jsonb_typeof(p_samples)<>'array' or jsonb_array_length(p_samples) not between 1 and 250 then
    raise exception 'Envía entre 1 y 250 muestras' using errcode='22023';
  end if;
  -- One transaction serializes source retries and commits the full batch or none of it.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 614));
  for item in select value from jsonb_array_elements(p_samples) loop
    sample_id=(item->>'id')::uuid;
    plot=(item->>'crop_id')::uuid;
    if sample_id is not null then
      select * into previous from public.soil_analyses where id=sample_id for update;
      if not found or not private.can_manage_soil(previous.crop_id,previous.created_by) then
        raise exception 'Muestra fuera de tu ámbito autorizado' using errcode='42501';
      end if;
      if previous.revision is distinct from (item->>'revision')::integer then
        raise exception 'La muestra cambió. Vuelve a abrirla antes de guardar.' using errcode='40001';
      end if;
      if previous.crop_id is distinct from plot and previous.crop_id is not null then
        raise exception 'La parcela comprobada de una muestra existente se conserva.' using errcode='22023';
      end if;
    end if;
    if plot is not null then
      select owner_id into strict owner from public.crops where id=plot;
      if not private.can_review_crop(plot) then raise exception 'Parcela fuera de tu ámbito autorizado' using errcode='42501'; end if;
    else owner=null;
    end if;
    if coalesce(item->>'sample_type','own')='own' and plot is null then
      raise exception 'Un análisis propio requiere comprobar la parcela' using errcode='22023';
    end if;
    if item->'coordinates_origin'->>'system'='UTM' and item->>'latitude' is not null and (
      item->'coordinates_origin'->>'zone' is null or item->'coordinates_origin'->>'hemisphere' is null
      or nullif(trim(item->'coordinates_origin'->>'datum'),'') is null) then
      raise exception 'Confirma zona, hemisferio y datum del punto UTM' using errcode='22023';
    end if;
    if nullif(trim(item->>'sample_code'),'') is null then raise exception 'Indica el código de muestra' using errcode='22023'; end if;
    if sample_id is null and item->>'source_sha256' is not null then
      select * into saved from public.soil_analyses where created_by=actor
        and source_sha256=item->>'source_sha256' and source_row=item->>'source_row';
      if found then
        if not private.can_manage_soil(saved.crop_id,saved.created_by) then
          raise exception 'Muestra fuera de tu ámbito autorizado' using errcode='42501';
        end if;
        return next saved;
        continue;
      end if;
    end if;
    foreach path in array array[item->>'original_path',item->>'evidence_path'] loop
      if path is not null and not (split_part(path,'/',1)=actor::text and exists(
        select 1 from storage.objects where bucket_id='agrocic-soil' and name=path)) then
        raise exception 'Original no autorizado' using errcode='42501';
      end if;
    end loop;
    dept=nullif(trim(item->>'department'),''); prov=nullif(trim(item->>'province'),'');
    dist=nullif(trim(item->>'district'),''); locality_name=nullif(trim(item->>'locality'),''); loc=null;
    if dept is not null then
      insert into public.soil_localities(normalized_key,department,province,district,locality)
      values(concat_ws('|',private.soil_location_key(dept),private.soil_location_key(prov),
        private.soil_location_key(dist),private.soil_location_key(locality_name)),dept,prov,dist,locality_name)
      on conflict(normalized_key) do update set normalized_key=excluded.normalized_key returning id into loc;
    end if;
    if sample_id is null then
      insert into public.soil_analyses(crop_id,owner_id,created_by,original_path,evidence_path,source_sha256,source_row,origin,
        sample_code,report_code,source,sampled_on,report_date,depth_cm,location_id,latitude,longitude,altitude_m,
        coordinates_origin,sample_type,proposed_parameters,observations,review_status)
      values(plot,owner,actor,item->>'original_path',item->>'evidence_path',item->>'source_sha256',item->>'source_row',coalesce(item->>'origin','manual'),
        item->>'sample_code',item->>'report_code',item->>'source',(item->>'sampled_on')::date,(item->>'report_date')::date,
        (item->>'depth_cm')::numeric,loc,(item->>'latitude')::float8,(item->>'longitude')::float8,(item->>'altitude_m')::float8,
        item->'coordinates_origin',coalesce(item->>'sample_type','own'),coalesce(item->'fields','[]'),item->>'observations','draft') returning * into saved;
    else
      if nullif(trim(item->>'reason'),'') is null then raise exception 'Indica el motivo del cambio' using errcode='22023'; end if;
      update public.soil_analyses set crop_id=plot,owner_id=owner,sample_code=item->>'sample_code',report_code=item->>'report_code',
        source=item->>'source',sampled_on=(item->>'sampled_on')::date,report_date=(item->>'report_date')::date,
        depth_cm=(item->>'depth_cm')::numeric,location_id=loc,latitude=(item->>'latitude')::float8,longitude=(item->>'longitude')::float8,
        altitude_m=(item->>'altitude_m')::float8,coordinates_origin=item->'coordinates_origin',sample_type=item->>'sample_type',
        proposed_parameters=coalesce(item->'fields','[]'),observations=item->>'observations',review_status='pending',review_notes=item->>'reason',
        original_path=coalesce(original_path,item->>'original_path'),reference_authorized_at=null,reference_authorized_by=null,reference_consent_at=null
        where id=sample_id returning * into saved;
    end if;
    return next saved;
  end loop;
end $$;

create function public.review_soil_sample(p_id uuid,p_revision int,p_fields jsonb,p_notes text,p_action text)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  select * into saved from public.soil_analyses where id=p_id for update;
  if not found or not private.can_manage_soil(saved.crop_id,saved.created_by) then raise exception 'Muestra no autorizada' using errcode='42501'; end if;
  if saved.revision<>p_revision then raise exception 'La muestra cambió. Vuelve a consultarla.' using errcode='40001'; end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Indica la justificación' using errcode='22023'; end if;
  if p_action='validate' then
    if not exists(select 1 from jsonb_array_elements(p_fields) f where jsonb_typeof(f->'value')='number'
      and coalesce(f->>'kind','reported')<>'interpretation') or exists(select 1 from jsonb_array_elements(p_fields) f
      where nullif(trim(f->>'label'),'') is null or nullif(trim(f->>'unit'),'') is null or nullif(trim(f->>'table'),'') is null
      or coalesce(jsonb_typeof(f->'value'),'null') not in ('number','string','null')) then
      raise exception 'Registra resultados numéricos con unidad y origen de la tabla' using errcode='22023';
    end if;
    update public.soil_analyses set review_status='validated',validated_parameters=p_fields,validated_by=auth.uid(),validated_at=now(),
      review_notes=p_notes,reference_authorized_at=null,reference_authorized_by=null where id=p_id returning * into saved;
  elsif p_action='enable' then
    if saved.sample_type<>'reference' or saved.review_status<>'validated' or saved.latitude is null or saved.altitude_m is null
      or saved.sampled_on is null or (saved.owner_id is not null and saved.reference_consent_at is null) then
      raise exception 'Para habilitar la referencia faltan revisión, fecha, coordenadas, altitud o consentimiento del propietario' using errcode='22023';
    end if;
    update public.soil_analyses set reference_authorized_at=now(),reference_authorized_by=auth.uid(),retired_at=null,
      review_notes=p_notes where id=p_id returning * into saved;
  elsif p_action='retire' then
    update public.soil_analyses set retired_at=now(),review_notes=p_notes where id=p_id returning * into saved;
  else raise exception 'Acción de revisión inválida' using errcode='22023';
  end if;
  return saved;
end $$;
revoke all on function public.save_soil_samples(jsonb),public.review_soil_sample(uuid,int,jsonb,text,text) from public,anon;
grant execute on function public.save_soil_samples(jsonb),public.review_soil_sample(uuid,int,jsonb,text,text) to authenticated;

-- Reuse historical QR registrations; assignment to the parcel is the professional authorization.
drop policy read_lab_sample on public.lab_samples;
create policy read_lab_sample on public.lab_samples for select to authenticated using(private.can_read_crop(crop_id));
create or replace function private.can_upload_lab_result(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.lab_samples s where s.id::text=split_part(p_name,'/',2)
    and s.analysis_id is null and split_part(p_name,'/',1)='laboratory' and private.can_review_crop(s.crop_id));
$$;
create or replace function private.can_remove_lab_staging(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select split_part(p_name,'/',1)='laboratory' and exists(select 1 from public.lab_samples s
    where s.id::text=split_part(p_name,'/',2) and private.can_review_crop(s.crop_id)) and not private.soil_file_in_use(p_name);
$$;
create or replace function public.link_lab_analysis(p_id uuid,p_path text) returns public.soil_analyses
language plpgsql security definer set search_path='' as $$
declare sample public.lab_samples; saved public.soil_analyses;
begin
  select * into sample from public.lab_samples where id=p_id for update;
  if not found or not private.can_review_crop(sample.crop_id) then raise exception 'Muestra no autorizada' using errcode='42501'; end if;
  if sample.analysis_id is not null then raise exception 'Muestra ya procesada' using errcode='23505'; end if;
  if split_part(p_path,'/',2)<>p_id::text or not private.can_upload_lab_result(p_path)
    or not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path) then
    raise exception 'Archivo de muestra no autorizado' using errcode='42501';
  end if;
  insert into public.soil_analyses(crop_id,owner_id,created_by,original_path,sample_code)
    values(sample.crop_id,sample.owner_id,auth.uid(),p_path,sample.id::text) returning * into saved;
  update public.lab_samples set analysis_id=saved.id where id=p_id;
  return saved;
end $$;
revoke execute on function public.assign_lab_sample(uuid,uuid) from authenticated;
do $$ begin
  if exists(select 1 from pg_catalog.pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.soil_workspace_revision;
  end if;
end $$;

alter table public.agronomic_formula_versions drop constraint agronomic_formula_versions_status_check;
alter table public.agronomic_formula_versions add constraint agronomic_formula_versions_status_check
  check(status in ('draft','review','approved'));
alter table public.agronomic_formula_versions
  add column managed_definition jsonb,
  add column crop_type_id uuid references public.crop_types,
  add column modality text check(modality in ('organic','chemical')),
  add column previous_version_id uuid references public.agronomic_formula_versions,
  add column justification text,
  add column checks jsonb,
  add column source_path text,
  add column source_sha256 text,
  add column superseded_at timestamptz;
create unique index current_soil_method on public.agronomic_formula_versions(crop_type_id,modality)
  where status='approved' and managed_definition is not null and superseded_at is null;
create policy soil_method_workspace_read on public.agronomic_formula_versions for select to authenticated
  using(managed_definition is not null and (private.is_admin() or (status='approved' and exists(
    select 1 from public.profiles where id=auth.uid() and role='agronomist'))));

create table public.soil_parcel_assessments (
  crop_id uuid primary key references public.crops on delete cascade,
  status text not null check(status in ('own','reference','weak_reference','no_reference','pending_criteria','missing_data')),
  evaluated_at timestamptz not null default now(),
  public_source jsonb
);
alter table public.soil_parcel_assessments enable row level security;
revoke all on public.soil_parcel_assessments from public,anon,authenticated;
grant select on public.soil_parcel_assessments to authenticated;
create policy soil_assessment_read on public.soil_parcel_assessments for select to authenticated using(private.can_read_crop(crop_id));
grant select,insert,update on public.soil_parcel_assessments to service_role;
create function private.notify_soil_assessment() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or (new.status,new.public_source) is distinct from (old.status,old.public_source) then
    perform private.notify_soil_workspace(new.crop_id,null);
  end if;
  return new;
end $$;
create trigger soil_assessment_notice after insert or update on public.soil_parcel_assessments for each row execute function private.notify_soil_assessment();
alter table public.crops add column soil_altitude_m double precision check(soil_altitude_m between -500 and 9000);
grant update(soil_altitude_m) on public.crops to authenticated;
alter table public.agronomic_calculations add column plan_revision bigint references public.plan_versions(revision) on delete set null;
alter table public.agronomic_calculations drop constraint agronomic_calculations_status_check;
alter table public.agronomic_calculations drop constraint agronomic_calculations_check;
alter table public.agronomic_calculations add constraint calculation_result_consistency check(
  (status='pending_configuration' and result is null) or
  (status='calculated' and result is not null and formula_version_id is not null)
);
grant select on public.agronomic_formula_versions,public.agronomic_calculations,public.plan_versions,public.crops,public.crop_types to service_role;
grant insert on public.agronomic_calculations to service_role;

create function public.update_soil_parcel_altitude(p_crop uuid,p_altitude double precision) returns double precision
language plpgsql security definer set search_path='' as $$
begin
  if not (private.can_review_crop(p_crop) or private.owns_crop(p_crop)) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  update public.crops set soil_altitude_m=p_altitude where id=p_crop;
  if not found then raise exception 'Parcela no encontrada' using errcode='P0002'; end if;
  delete from public.soil_parcel_assessments where crop_id=p_crop;
  perform private.notify_soil_workspace(p_crop,auth.uid());
  return p_altitude;
end $$;
revoke all on function public.update_soil_parcel_altitude(uuid,double precision) from public,anon;
grant execute on function public.update_soil_parcel_altitude(uuid,double precision) to authenticated;

-- The validated draft and test results come from the backend. The database checks the actor again.
create function public.save_managed_soil_method(p_actor uuid,p_payload jsonb) returns public.agronomic_formula_versions
language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions; previous public.agronomic_formula_versions;
begin
  if not exists(select 1 from public.profiles p join public.mvp_staff_permissions m on m.user_id=p.id
    where p.id=p_actor and p.role='agronomist' and m.capability='principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  if p_payload->>'previous_version_id' is not null then
    select * into strict previous from public.agronomic_formula_versions where id=(p_payload->>'previous_version_id')::uuid;
    if previous.crop_type_id is distinct from (p_payload->>'crop_type_id')::uuid or previous.modality is distinct from p_payload->>'modality' then
      raise exception 'La versión anterior debe pertenecer al mismo cultivo y modalidad' using errcode='22023';
    end if;
  end if;
  if p_payload->>'source_path' is not null and (split_part(p_payload->>'source_path','/',1)<>p_actor::text or
    not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_payload->>'source_path')) then
    raise exception 'Archivo de método no autorizado' using errcode='42501';
  end if;
  insert into public.agronomic_formula_versions(version,authored_by,managed_definition,crop_type_id,modality,
    previous_version_id,justification,checks,source_path,source_sha256)
  values(p_payload->>'version',p_actor,p_payload->'definition',(p_payload->>'crop_type_id')::uuid,p_payload->>'modality',
    (p_payload->>'previous_version_id')::uuid,p_payload->>'justification',p_payload->'checks',p_payload->>'source_path',p_payload->>'source_sha256')
  returning * into saved;
  return saved;
end $$;

create function public.advance_soil_method(p_actor uuid,p_id uuid,p_action text,p_checks jsonb,p_reason text)
returns public.agronomic_formula_versions language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions; active_id uuid;
begin
  if not exists(select 1 from public.profiles p join public.mvp_staff_permissions m on m.user_id=p.id
    where p.id=p_actor and p.role='agronomist' and m.capability='principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  if nullif(trim(p_reason),'') is null then raise exception 'Indica una justificación' using errcode='22023'; end if;
  select * into saved from public.agronomic_formula_versions where id=p_id and managed_definition is not null;
  if not found then raise exception 'Versión no encontrada' using errcode='P0002'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(saved.crop_type_id::text||saved.modality, 615));
  select * into saved from public.agronomic_formula_versions where id=p_id for update;
  if p_action='review' and saved.status='draft' then
    update public.agronomic_formula_versions set status='review',checks=p_checks || jsonb_build_object('reviewed_by',p_actor,'reviewed_at',now(),'review_reason',p_reason) where id=p_id returning * into saved;
  elsif p_action='publish' and saved.status='review' and p_checks->>'passed'='true' then
    select id into active_id from public.agronomic_formula_versions where crop_type_id=saved.crop_type_id and modality=saved.modality
      and status='approved' and managed_definition is not null and superseded_at is null;
    if active_id is not null and saved.previous_version_id is distinct from active_id then
      raise exception 'Compara con la versión publicada vigente antes de publicar' using errcode='22023';
    end if;
    update public.agronomic_formula_versions set superseded_at=now() where id=active_id;
    update public.agronomic_formula_versions set status='approved',approved_by=p_actor,approved_at=now(),
      checks=checks || p_checks || jsonb_build_object('publication_reason',p_reason) where id=p_id returning * into saved;
    perform private.notify_soil_workspace(null,p_actor,true);
  else raise exception 'La versión necesita revisión y comprobaciones aprobadas' using errcode='22023'; end if;
  if p_action='review' then perform private.notify_soil_workspace(null,p_actor); end if;
  return saved;
end $$;
revoke all on function public.save_managed_soil_method(uuid,jsonb),public.advance_soil_method(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_managed_soil_method(uuid,jsonb),public.advance_soil_method(uuid,uuid,text,jsonb,text) to service_role;

-- The old approval endpoint remains for historical, unmanaged drafts only.
create or replace function public.approve_agronomic_version(p_id uuid) returns public.agronomic_formula_versions
language plpgsql security definer set search_path='' as $$
declare saved public.agronomic_formula_versions;
begin
  if not private.has_mvp_permission('principal_agronomist') then
    raise exception 'Autorización reservada al agrónomo principal' using errcode='42501';
  end if;
  update public.agronomic_formula_versions set status='approved',approved_by=auth.uid(),approved_at=now()
    where id=p_id and status='draft' and managed_definition is null returning * into saved;
  if not found then raise exception 'Versión pendiente no encontrada' using errcode='P0002'; end if;
  return saved;
end $$;
create policy managed_method_storage_read on storage.objects for select to authenticated using (
  bucket_id='agrocic-soil' and exists(select 1 from public.agronomic_formula_versions v
    where v.source_path=name and (private.is_admin() or private.has_mvp_permission('principal_agronomist')))
);
create or replace function private.soil_file_in_use(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.soil_analyses a where a.original_path=p_path or a.evidence_path=p_path)
    or exists(select 1 from public.agronomic_formula_versions v where v.source_path=p_path);
$$;

create function public.set_soil_authorizer(p_user uuid,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Solo administración gestiona estos permisos' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles where id=p_user and role='agronomist') then
    raise exception 'El permiso técnico corresponde a una cuenta de agronomía' using errcode='22023';
  end if;
  if p_enabled then
    insert into public.mvp_staff_permissions(user_id,capability) values(p_user,'principal_agronomist') on conflict do nothing;
  else
    delete from public.mvp_staff_permissions where user_id=p_user and capability='principal_agronomist';
  end if;
  perform private.notify_soil_workspace(null,p_user);
  return p_enabled;
end $$;
revoke all on function public.set_soil_authorizer(uuid,boolean) from public,anon;
grant execute on function public.set_soil_authorizer(uuid,boolean) to authenticated;


-- Existing review-only fertilizer rules keep that behavior. Automatic rules are version-bound.
alter table public.field_rules add column method_version_id uuid references public.agronomic_formula_versions;
alter table public.field_rules drop constraint field_rules_event_check, drop constraint field_rules_check2;
alter table public.field_rules add constraint field_rules_event_check
  check(event in ('transplant','preflower','fertilization','observation','plan_calculated')),
  add constraint field_rules_method_scope check(
    (event='plan_calculated' and category='fertilization' and method_version_id is not null and mode is not null)
    or (event<>'plan_calculated' and method_version_id is null and (category<>'fertilization' or review_only))
  );
grant insert(method_version_id) on public.field_rules to authenticated;

create function private.validate_field_method_scope() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.method_version_id is not null and (tg_op='INSERT' or new.approved_at is distinct from old.approved_at) and not exists(
    select 1 from public.agronomic_formula_versions m
    where m.id=new.method_version_id and m.status='approved' and m.superseded_at is null and m.modality=new.mode
      and m.managed_definition is not null and (coalesce(jsonb_array_length(m.managed_definition->'stages'),0)=0
        or m.managed_definition->'stages' ? new.stage)
  ) then
    raise exception 'La regla requiere un método publicado vigente para su etapa y modalidad' using errcode='23514';
  end if;
  return new;
end $$;
create trigger validate_field_method_scope before insert or update on public.field_rules
  for each row execute function private.validate_field_method_scope();

create function private.current_own_field_plan(p_crop_id uuid,p_method_id uuid)
returns public.agronomic_calculations language sql stable security definer set search_path='' as $$
  select run.* from public.agronomic_calculations run
  join public.crops crop on crop.id=run.crop_id
  join public.agronomic_formula_versions method on method.id=run.formula_version_id
  join public.soil_analyses sample on sample.crop_id=crop.id and sample.owner_id=crop.owner_id
    and sample.id::text=run.input_snapshot->'source'->>'id'
  where run.crop_id=p_crop_id and run.formula_version_id=p_method_id and run.status='calculated'
    and run.id=(select latest.id from public.agronomic_calculations latest where latest.crop_id=p_crop_id
      and latest.status='calculated' order by latest.created_at desc,latest.id desc limit 1)
    and crop.archived_at is null and method.crop_type_id=crop.crop_type_id
    and method.status='approved' and method.superseded_at is null
    and sample.review_status='validated' and sample.revision::text=run.input_snapshot->'source'->>'revision'
    and run.input_snapshot->'source'->>'type'='own'
    and run.plan_revision=(select v.revision from public.plans p
      join lateral (select pv.revision from public.plan_versions pv where pv.plan_id=p.id order by pv.revision desc limit 1) v on true
      where p.crop_id=p_crop_id order by p.updated_at desc,p.id limit 1)
    and not exists(select 1 from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'
      and a.status in ('completed','partial','skipped') and a.created_at>run.created_at)
  order by run.created_at desc,run.id desc limit 1;
$$;
revoke all on function private.current_own_field_plan(uuid,uuid) from public,anon,authenticated;

create or replace function private.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; actual public.activities; calculated public.agronomic_calculations; event_key text; review_case uuid;
  missing jsonb:='[]'::jsonb; sources jsonb:='[]'::jsonb;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into parcel from public.crops where id=p_crop_id for update;
  select details into profile from public.plans where crop_id=p_crop_id order by updated_at desc,id limit 1;
  profile=coalesce(profile,'{}'::jsonb);
  if parcel.stage='unknown' then missing=missing || jsonb_build_array('Confirma la etapa del cafetal.'); end if;
  for rule in select * from public.field_rules r where r.stage=parcel.stage and r.approved_at is not null and r.superseded_at is null loop
    event_on=null; event_key=null; observation=null; actual=null;
    if rule.mode is not null and nullif(profile->>'fertilization_mode','') is null then
      missing=missing || jsonb_build_array('Completa la modalidad de fertilización.'); continue;
    elsif rule.mode is not null and rule.mode is distinct from profile->>'fertilization_mode' then
      continue;
    end if;
    if rule.event='plan_calculated' then
      select * into calculated from private.current_own_field_plan(p_crop_id,rule.method_version_id);
      if calculated.id is null then continue; end if;
      event_on=(calculated.created_at at time zone 'America/Lima')::date;
      event_key=calculated.id::text;
    elsif rule.event='observation' then
      select * into observation from public.reports r where r.crop_id=p_crop_id and r.kind in ('crop','incident')
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=observation.id::text;
    elsif rule.event='fertilization' then
      select * into actual from public.activities a where a.crop_id=p_crop_id and a.category='fertilization' and a.status<>'skipped'
        order by a.performed_at desc,a.id limit 1;
      event_on=(actual.performed_at at time zone 'America/Lima')::date;
      if actual.id is null then
        begin event_on=nullif(profile->>'last_application','')::date; exception when invalid_datetime_format or datetime_field_overflow then event_on=null; end;
      end if;
      event_key=coalesce(actual.id::text,event_on::text);
    else
      begin
        event_on=nullif(profile->>(case when rule.event='transplant' then 'transplanted_on' else 'last_preflowering_on' end),'')::date;
      exception when invalid_datetime_format or datetime_field_overflow then event_on=null;
      end;
      event_key=event_on::text;
    end if;
    if event_on is null then
      if rule.event<>'observation' then missing=missing || jsonb_build_array(case rule.event when 'transplant' then 'Completa la fecha de trasplante.' when 'preflower' then 'Completa la fecha de prefloración.' else 'Completa la fecha de la última fertilización.' end); end if;
      continue;
    end if;
    if rule.review_only or (rule.event='fertilization' and actual.details->'capture_incomplete'='true'::jsonb) then
      review_case=null;
      insert into public.field_review_cases(crop_id,rule_id,event_key,reason,source_report_id)
      values(p_crop_id,rule.id,event_key,rule.explanation,observation.id) on conflict do nothing returning id into review_case;
      if review_case is not null then
        insert into public.notifications(user_id,title,body,target_type,target_id)
        select a.agronomist_id,'Labor por revisar',rule.title,'task',review_case from public.assignments a
          join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and coalesce((p.notification_preferences->>'reviews')::boolean,true);
      end if;
      continue;
    end if;
    sources=sources || jsonb_build_array(jsonb_build_object('rule',rule.id,'event',event_key));
    if exists (select 1 from public.tasks t join public.field_rules previous on previous.id=t.field_rule_id
        where t.crop_id=p_crop_id and previous.rule_key=rule.rule_key and t.field_event_key=event_key and t.status in ('completed','skipped')) then continue; end if;
    insert into public.tasks(crop_id,owner_id,category,title,notes,due_at,field_rule_id,field_event_key)
    values(p_crop_id,parcel.owner_id,rule.category,rule.title,rule.explanation,
      ((event_on+rule.offset_days) + coalesce(rule.work_time,time '00:00')) at time zone 'America/Lima',rule.id,event_key)
      on conflict(crop_id,field_rule_id,field_event_key) do update set field_obsolete=false where public.tasks.field_obsolete;
  end loop;
  update public.tasks t set field_obsolete=true where t.crop_id=p_crop_id and t.field_rule_id is not null and t.status in ('pending','partial')
    and not t.field_obsolete and not sources @> jsonb_build_array(jsonb_build_object('rule',t.field_rule_id,'event',t.field_event_key));
  return jsonb_build_object('missing',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from jsonb_array_elements(missing) item),
    'review_count',(select count(*) from public.field_review_cases where crop_id=p_crop_id));
end;
$$;

create or replace function public.evaluate_field_agenda(p_crop_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare evaluation jsonb; routine_evaluated boolean;
begin
  evaluation := private.evaluate_field_agenda(p_crop_id);
  select exists (
    select 1 from public.crops c
    join public.field_rules r on r.stage=c.stage and r.approved_at is not null and r.superseded_at is null and not r.review_only
    left join lateral (
      select p.details->>'fertilization_mode' as mode from public.plans p
      where p.crop_id=c.id order by p.updated_at desc,p.id limit 1
    ) plan on true
    where c.id=p_crop_id and (r.mode is null or r.mode=plan.mode)
      and (r.event<>'plan_calculated' or (private.current_own_field_plan(p_crop_id,r.method_version_id)).id is not null)
  ) into routine_evaluated;
  return evaluation || jsonb_build_object('routine_evaluated',routine_evaluated and jsonb_array_length(evaluation->'missing')=0);
end;
$$;

alter table public.profiles add column account_status text not null default 'active'
  check (account_status in ('active','paused','removed'));

create or replace function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and account_status='active');
$$;

create function private.account_has_access() returns boolean language sql stable security definer set search_path='' as $$
  select not exists(select 1 from public.profiles where id=auth.uid() and account_status<>'active');
$$;
revoke all on function private.account_has_access() from public;
grant execute on function private.account_has_access() to authenticated;

-- Old access tokens must not keep the Data API or private Storage available after suspension.
create function public.require_active_account() returns void language plpgsql security definer set search_path='' as $$
begin
  if current_setting('role',true)='authenticated' and not private.account_has_access() then
    raise exception 'La cuenta no tiene acceso a AgroCIC. Contacta a administración.' using errcode='42501',detail='ACCOUNT_INACTIVE';
  end if;
end;
$$;
do $$
begin
  if exists(select 1 from pg_db_role_setting s cross join lateral unnest(s.setconfig) c
    where s.setrole='authenticator'::regrole and (s.setdatabase=0 or s.setdatabase=(select oid from pg_database where datname=current_database()))
      and c like 'pgrst.db_pre_request=%' and c<>'pgrst.db_pre_request=public.require_active_account') then
    raise exception 'Hay un filtro PostgREST existente; integra la comprobación de cuentas antes de aplicar esta migración.';
  end if;
end;
$$;
alter role authenticator set pgrst.db_pre_request='public.require_active_account';
notify pgrst, 'reload config';

create policy account_access_private_storage on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('agrocic-media','agrocic-soil') or (select private.account_has_access()))
  with check (bucket_id not in ('agrocic-media','agrocic-soil') or (select private.account_has_access()));

create or replace function private.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare assigned_role text := new.raw_app_meta_data->>'agrocic_initial_role';
begin
  insert into public.profiles(id,full_name,phone,role) values(new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name',''),120),
    case when assigned_role in ('farmer','agronomist','admin') then left(new.raw_user_meta_data->>'phone',32) end,
    case when assigned_role in ('farmer','agronomist','admin') then assigned_role else 'farmer' end);
  return new;
end;
$$;

create function private.apply_managed_account_role() returns trigger language plpgsql security definer set search_path='' as $$
declare assigned_role text := new.raw_app_meta_data->>'agrocic_initial_role';
begin
  -- Supabase Auth can persist app_metadata after creating the base auth row.
  if old.raw_app_meta_data->>'agrocic_initial_role' is distinct from assigned_role
    and assigned_role in ('farmer','agronomist','admin') then
    update public.profiles set role=assigned_role,
      phone=left(new.raw_user_meta_data->>'phone',32) where id=new.id and account_status='active';
  end if;
  return new;
end;
$$;
create trigger apply_managed_account_role after update of raw_app_meta_data on auth.users
  for each row execute function private.apply_managed_account_role();

create or replace function private.protect_last_admin() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.role='admin' and old.account_status='active' then
    if tg_op='UPDATE' and new.role='admin' and new.account_status='active' then return new; end if;
    perform pg_advisory_xact_lock(746299,1);
    if not exists(select 1 from public.profiles where role='admin' and account_status='active' and id<>old.id) then
      raise exception 'Debe quedar al menos un administrador activo.' using errcode='23514';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger keep_last_active_admin before update of role,account_status on public.profiles
  for each row execute function private.protect_last_admin();

create function public.admin_accounts() returns table(id uuid,full_name text,phone text,role text,email text,account_status text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  return query select p.id,p.full_name,p.phone,p.role,u.email::text,p.account_status,p.created_at
    from public.profiles p join auth.users u on p.id=u.id where p.account_status<>'removed' order by p.created_at desc,p.id limit 1000;
end;
$$;

create function public.admin_update_account(p_user_id uuid,p_name text default null,p_phone text default null,p_role text default null,p_status text default null)
returns public.profiles language plpgsql security definer set search_path='' as $$
declare account public.profiles;
begin
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(746299,1);
  if not private.is_admin() then raise exception 'Se requiere administrador' using errcode='42501'; end if;
  select * into account from public.profiles where id=p_user_id and account_status<>'removed' for update;
  if not found then raise exception 'Cuenta no encontrada' using errcode='P0002'; end if;
  if p_status is not null then
    if p_status not in ('active','paused','removed') or p_user_id=auth.uid() then
      raise exception 'Gestiona el estado desde otra cuenta de administración.' using errcode='23514';
    end if;
    if account.account_status=p_status then return account; end if;
    update public.profiles set account_status=p_status where id=p_user_id returning * into account;
    update auth.users set banned_until=case when p_status='active' then null else now()+interval '100 years' end where id=p_user_id;
    if p_status<>'active' then delete from auth.sessions where user_id=p_user_id; end if;
  else
    if p_name is null or btrim(p_name)='' or p_role is null or p_role not in ('admin','agronomist','farmer') then
      raise exception 'Indica un nombre y un rol válidos.' using errcode='23514';
    end if;
    if account.role<>p_role then perform public.set_user_role(p_user_id,p_role); end if;
    update public.profiles set full_name=btrim(p_name),phone=nullif(btrim(p_phone),'') where id=p_user_id returning * into account;
  end if;
  insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),
    case when p_status is null then 'profile.updated' else 'profile.access_changed' end,p_user_id,
    jsonb_build_object('role',account.role,'account_status',account.account_status));
  return account;
end;
$$;
revoke all on function public.admin_accounts(),public.admin_update_account(uuid,text,text,text,text) from public,anon;
grant execute on function public.admin_accounts(),public.admin_update_account(uuid,text,text,text,text) to authenticated;

create table public.admin_accounts_revision (id boolean primary key default true check(id), revision bigint not null default 0);
insert into public.admin_accounts_revision default values;
alter table public.admin_accounts_revision enable row level security;
revoke all on public.admin_accounts_revision from public,anon,authenticated;
grant select on public.admin_accounts_revision to authenticated;
create policy admin_accounts_revision_read on public.admin_accounts_revision for select to authenticated using ((select private.is_admin()));
create function private.bump_admin_accounts() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.admin_accounts_revision set revision=revision+1 where id;
  return null;
end;
$$;
create trigger admin_accounts_changed after insert or update of full_name,phone,role,account_status or delete on public.profiles
  for each statement execute function private.bump_admin_accounts();
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.admin_accounts_revision;
  end if;
end;
$$;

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

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('agrocic-landing','agrocic-landing',true,8388608,array['image/webp']),
  ('agrocic-apk','agrocic-apk',false,50000000,array['application/vnd.android.package-archive'])
on conflict(id) do nothing;

create table public.android_releases (
  id uuid primary key default gen_random_uuid(),
  version_code bigint not null unique check(version_code>0),
  version_name text not null check(char_length(version_name) between 1 and 80),
  signer_sha256 text not null check(signer_sha256 ~ '^[0-9a-f]{64}$'),
  sha256 text not null unique check(sha256 ~ '^[0-9a-f]{64}$'),
  object_path text not null unique,
  byte_size integer not null check(byte_size between 1 and 50000000),
  uploaded_at timestamptz not null default now(),
  push_claimed_at timestamptz,
  pushed_at timestamptz
);
alter table public.android_releases enable row level security;
revoke all on public.android_releases from public,anon,authenticated;
grant select on public.android_releases to authenticated;
create policy android_releases_admin on public.android_releases for select to authenticated using ((select private.is_admin()));

create table public.landing_settings (
  id boolean primary key default true check(id),
  images jsonb not null default '{}' check(jsonb_typeof(images)='object'),
  maintenance boolean not null default false,
  maintenance_message text not null default 'AgroCIC está en mantenimiento. Por favor, vuelve más tarde.' check(char_length(btrim(maintenance_message)) between 1 and 300),
  download_enabled boolean not null default false,
  release_id uuid references public.android_releases,
  android_version_code bigint,
  android_version_name text,
  landing_url text check(landing_url is null or landing_url ~ '^https://[^[:space:]]+$'),
  updated_at timestamptz not null default now(),
  check (not download_enabled or (release_id is not null and landing_url is not null))
);
insert into public.landing_settings default values;
alter table public.landing_settings enable row level security;
revoke all on public.landing_settings from public,anon,authenticated;
grant select on public.landing_settings to anon,authenticated;
create policy landing_settings_read on public.landing_settings for select to anon,authenticated using(true);
create trigger landing_settings_updated before update on public.landing_settings for each row execute function private.touch_updated();
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.landing_settings;
  end if;
end;
$$;

-- Keep the release identity and public version in sync and prevent downgrades under concurrent saves.
create function private.validate_landing_release() returns trigger
language plpgsql security definer set search_path='' as $$
declare candidate public.android_releases;
begin
  if old.release_id is not null and new.release_id is null then
    raise exception 'Conserva la versión seleccionada y deshabilita la descarga si deseas retirarla.' using errcode='23514';
  end if;
  if new.release_id is not null then
    select * into strict candidate from public.android_releases where id=new.release_id;
    if old.android_version_code is not null and candidate.version_code<old.android_version_code then
      raise exception 'La portada requiere un APK con un código de versión mayor o igual al vigente.' using errcode='23514';
    end if;
    new.android_version_code:=candidate.version_code;
    new.android_version_name:=candidate.version_name;
  else
    new.android_version_code:=null;
    new.android_version_name:=null;
  end if;
  return new;
end;
$$;
create trigger landing_release_consistency before update on public.landing_settings for each row execute function private.validate_landing_release();

create function public.set_landing_image(p_slot text,p_url text) returns public.landing_settings
language sql security definer set search_path='' as $$
  update public.landing_settings set images=case when p_url is null then images-p_slot
    else jsonb_set(images,array[p_slot],to_jsonb(p_url),true) end where id returning *;
$$;
revoke all on function public.set_landing_image(text,text) from public,anon,authenticated;
grant execute on function public.set_landing_image(text,text) to service_role;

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

create function public.account_dashboard() returns jsonb language sql stable set search_path='' as $$
  with professional as materialized (select public.professional_dashboard() as metrics),
  owned_plots as materialized (
    select id from public.crops where owner_id=auth.uid() and archived_at is null
  )
  select metrics || jsonb_build_object('field',jsonb_build_object(
    'plots',(select count(*) from owned_plots),
    'reports',(select count(*) from public.reports r join owned_plots p on p.id=r.crop_id where r.owner_id=auth.uid()),
    'activities',(select count(*) from public.activities a join owned_plots p on p.id=a.crop_id where a.owner_id=auth.uid()),
    'pending_tasks',(select count(*) from public.tasks t join owned_plots p on p.id=t.crop_id
      where t.owner_id=auth.uid() and t.status in ('pending','partial'))
  )) from professional where metrics is not null;
$$;
revoke all on function public.account_dashboard() from public,anon;
grant execute on function public.account_dashboard() to authenticated;

create or replace function private.notify_dashboard_change() returns trigger language plpgsql security definer set search_path='' as $$
declare before_row jsonb; after_row jsonb; affected uuid[]; staff uuid[]; owners uuid[];
begin
  if tg_op<>'INSERT' then before_row:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then after_row:=to_jsonb(new); end if;
  if tg_table_name='crops' then
    affected:=array[(before_row->>'id')::uuid,(after_row->>'id')::uuid];
  else
    affected:=array[(before_row->>'crop_id')::uuid,(after_row->>'crop_id')::uuid];
  end if;
  staff:=array[(before_row->>'agronomist_id')::uuid,(after_row->>'agronomist_id')::uuid];
  owners:=array[(before_row->>'owner_id')::uuid,(after_row->>'owner_id')::uuid];
  insert into public.professional_dashboard_revision(user_id)
    select p.id from public.profiles p where p.account_status='active' and p.role in ('admin','agronomist') and (
      p.id=any(owners) or (tg_table_name not in ('activities','tasks') and (p.role='admin' or p.id=any(staff) or
        exists(select 1 from public.assignments a where a.agronomist_id=p.id and a.crop_id=any(affected)))))
      order by p.id
    on conflict(user_id) do update set revision=professional_dashboard_revision.revision+1;
  return null;
end;
$$;
create trigger notify_dashboard_activities after insert or delete or update of crop_id on public.activities
  for each row execute function private.notify_dashboard_change();
create trigger notify_dashboard_tasks after insert or delete or update of status,crop_id on public.tasks
  for each row execute function private.notify_dashboard_change();

create function public.switch_to_free_plan() returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); previous text; max_plots integer;
begin
  -- Share the account lock used by enrollment and parcel restoration.
  select modality into previous from public.profiles where id=actor and account_status='active' for update;
  if not found then raise exception 'Cuenta no autorizada' using errcode='42501'; end if;
  if previous='free' then return previous; end if;
  select parcel_limit into max_plots from public.account_modalities where code='free' for share;
  if max_plots is null then
    raise exception 'El cupo del plan Gratuito está pendiente de configuración.' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=actor and archived_at is null)>max_plots then
    raise exception 'Archiva las parcelas que exceden el cupo del plan Gratuito antes de cambiar.' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  update public.profiles set modality='free' where id=actor;
  insert into public.audit_log(actor_id,action,entity_id,details)
    values(actor,'account_plan_changed',actor,jsonb_build_object('from',previous,'to','free'));
  return 'free';
end;
$$;
revoke all on function public.switch_to_free_plan() from public,anon;
grant execute on function public.switch_to_free_plan() to authenticated;

create function private.can_use_own_field() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and account_status='active');
$$;
revoke all on function private.can_use_own_field() from public,anon;
grant execute on function private.can_use_own_field() to authenticated;

create or replace function private.can_read_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.crops c where c.id=p_crop_id and (
    (c.owner_id=auth.uid() and private.can_use_own_field()) or private.is_admin()
    or exists(select 1 from public.assignments a join public.profiles p on p.id=a.agronomist_id
      where a.crop_id=c.id and a.agronomist_id=auth.uid() and p.role='agronomist')
  ));
$$;
create or replace function private.owns_crop(p_crop_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select private.can_use_own_field() and exists(select 1 from public.crops
    where id=p_crop_id and owner_id=auth.uid() and archived_at is null);
$$;
alter policy crops_read on public.crops using (
  (owner_id=auth.uid() and private.can_use_own_field()) or private.can_read_crop(id)
);
alter policy crops_insert on public.crops with check (
  owner_id=auth.uid() and private.can_use_own_field() and exists(select 1 from public.crop_types where id=crop_type_id and active)
);
alter policy crops_update on public.crops using (owner_id=auth.uid() and private.can_use_own_field())
  with check (owner_id=auth.uid() and private.can_use_own_field());

create or replace function private.check_plot_enrollment() returns trigger
language plpgsql security definer set search_path='' as $$
declare max_plots integer;
begin
  if tg_op='UPDATE' and (old.archived_at is null or new.archived_at is not null) then return new; end if;
  if auth.uid() is not null and (new.owner_id<>auth.uid() or not private.can_use_own_field()) then
    raise exception 'Parcela no autorizada' using errcode='42501';
  end if;
  perform 1 from public.profiles where id=new.owner_id for update;
  if tg_op='INSERT' and not exists(select 1 from public.crop_types where id=new.crop_type_id and slug='cafe' and active) then
    raise exception 'El registro está disponible para café' using errcode='23514';
  end if;
  if new.archived_at is not null then return new; end if;
  select m.parcel_limit into max_plots from public.profiles p join public.account_modalities m on m.code=p.modality where p.id=new.owner_id;
  if max_plots is null then
    raise exception 'Límite de parcelas pendiente de configuración' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=new.owner_id and archived_at is null)>=max_plots then
    raise exception 'Límite de parcelas alcanzado' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  return new;
end;
$$;

alter table public.profiles add column premium_from date, add column premium_until date,
  add column premium_assignment_id uuid,
  add constraint paired_premium_dates check (
    (premium_from is null and premium_until is null and premium_assignment_id is null) or
    (premium_from is not null and premium_until is not null and premium_assignment_id is not null and premium_from<=premium_until)
  );

create function private.effective_account_plan(base text, starts date, ends date) returns text
language sql stable set search_path='' as $$
  select case when (now() at time zone 'America/Lima')::date between starts and ends then 'premium' else base end;
$$;
revoke all on function private.effective_account_plan(text,date,date) from public,anon;
grant execute on function private.effective_account_plan(text,date,date) to authenticated;

create function public.my_account_profile() returns jsonb language sql stable set search_path='' as $$
  select to_jsonb(p)||jsonb_build_object('modality',private.effective_account_plan(p.modality,p.premium_from,p.premium_until))
  from public.profiles p where p.id=auth.uid() and p.account_status='active';
$$;
revoke all on function public.my_account_profile() from public,anon;
grant execute on function public.my_account_profile() to authenticated;

create function public.admin_account_plans() returns table(id uuid,modality text,premium_from date,premium_until date)
language sql stable security definer set search_path='' as $$
  select p.id,private.effective_account_plan(p.modality,p.premium_from,p.premium_until),p.premium_from,p.premium_until
  from public.profiles p where p.account_status<>'removed' and private.is_admin()
  order by p.created_at desc,p.id limit 1000;
$$;
revoke all on function public.admin_account_plans() from public,anon;
grant execute on function public.admin_account_plans() to authenticated;

create function public.admin_assign_account_plan(target uuid, plan text, starts date default null, ends date default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare account public.profiles; assignment uuid; today date:=(now() at time zone 'America/Lima')::date;
begin
  if not private.is_admin() then raise exception 'Operación no autorizada' using errcode='42501'; end if;
  if plan is null or plan not in ('premium','free') or
    (plan='premium' and (starts is null or ends is null or starts>ends or ends<today)) or
    (plan='free' and (starts is not null or ends is not null)) then
    raise exception 'Revisa las fechas de vigencia del plan.' using errcode='22023';
  end if;
  select * into account from public.profiles p where id=target and account_status<>'removed' for update;
  if not found then raise exception 'Cuenta no encontrada.' using errcode='P0002'; end if;
  if plan='premium' and account.premium_from=starts and account.premium_until=ends then return account.premium_assignment_id; end if;
  if plan='free' and account.modality='free' and account.premium_assignment_id is null then return null; end if;
  if plan='premium' then assignment:=gen_random_uuid(); end if;
  update public.profiles set modality='free',premium_from=starts,premium_until=ends,premium_assignment_id=assignment where id=target;
  insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'admin_account_plan_assigned',target,
    jsonb_build_object('plan',plan,'from',starts,'until',ends,'assignment',assignment,'previous',account.premium_assignment_id));
  insert into public.notifications(user_id,title,body,target_type,target_id) values(target,
    case when plan='premium' then 'Acceso a Premium' else 'Tu plan cambió a Gratuito' end,
    case when plan='premium' then format('El administrador te dio acceso a Premium desde el %s hasta el %s.',to_char(starts,'DD/MM/YYYY'),to_char(ends,'DD/MM/YYYY'))
      else 'El administrador actualizó tu cuenta al plan Gratuito.' end,'account_plan',assignment);
  return assignment;
end;
$$;
revoke all on function public.admin_assign_account_plan(uuid,text,date,date) from public,anon;
grant execute on function public.admin_assign_account_plan(uuid,text,date,date) to authenticated;

create or replace function public.switch_to_free_plan() returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account public.profiles; max_plots integer;
begin
  select * into account from public.profiles where id=actor and account_status='active' for update;
  if not found then raise exception 'Cuenta no autorizada' using errcode='42501'; end if;
  if account.modality='free' and account.premium_assignment_id is null then return 'free'; end if;
  select parcel_limit into max_plots from public.account_modalities where code='free' for share;
  if max_plots is null then
    raise exception 'El cupo del plan Gratuito está pendiente de configuración.' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=actor and archived_at is null)>max_plots then
    raise exception 'Archiva las parcelas que exceden el cupo del plan Gratuito antes de cambiar.' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  update public.profiles set modality='free',premium_from=null,premium_until=null,premium_assignment_id=null where id=actor;
  insert into public.audit_log(actor_id,action,entity_id,details) values(actor,'account_plan_changed',actor,
    jsonb_build_object('from',private.effective_account_plan(account.modality,account.premium_from,account.premium_until),'to','free','previous',account.premium_assignment_id));
  return 'free';
end;
$$;

create or replace function private.is_premium_farmer() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_status='active'
    and private.effective_account_plan(p.modality,p.premium_from,p.premium_until)='premium');
$$;

create or replace function private.check_plot_enrollment() returns trigger language plpgsql security definer set search_path='' as $$
declare max_plots integer;
begin
  if tg_op='UPDATE' and (old.archived_at is null or new.archived_at is not null) then return new; end if;
  if auth.uid() is not null and (new.owner_id<>auth.uid() or not private.can_use_own_field()) then
    raise exception 'Parcela no autorizada' using errcode='42501';
  end if;
  perform 1 from public.profiles where id=new.owner_id for update;
  if tg_op='INSERT' and not exists(select 1 from public.crop_types where id=new.crop_type_id and slug='cafe' and active) then
    raise exception 'El registro está disponible para café' using errcode='23514';
  end if;
  if new.archived_at is not null then return new; end if;
  select m.parcel_limit into max_plots from public.profiles p join public.account_modalities m
    on m.code=private.effective_account_plan(p.modality,p.premium_from,p.premium_until) where p.id=new.owner_id;
  if max_plots is null then
    raise exception 'Límite de parcelas pendiente de configuración' using errcode='P0001', detail='PARCEL_LIMIT_PENDING';
  end if;
  if (select count(*) from public.crops where owner_id=new.owner_id and archived_at is null)>=max_plots then
    raise exception 'Límite de parcelas alcanzado' using errcode='P0001', detail='PARCEL_LIMIT_REACHED';
  end if;
  return new;
end;
$$;

create trigger admin_account_plan_changed after update of modality,premium_from,premium_until on public.profiles
  for each statement execute function private.bump_admin_accounts();
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) and not exists (
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications'
  ) then alter publication supabase_realtime add table public.notifications; end if;
end;
$$;

create or replace function public.set_soil_authorizer(p_user uuid,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Solo administración gestiona estos permisos' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles where id=p_user and role='agronomist') then
    raise exception 'El permiso técnico corresponde a una cuenta de agronomía' using errcode='22023';
  end if;
  if p_enabled then
    insert into public.mvp_staff_permissions(user_id,capability) values(p_user,'principal_agronomist') on conflict do nothing;
  else
    delete from public.mvp_staff_permissions where user_id=p_user and capability='principal_agronomist';
  end if;
  if found then
    insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),
      case when p_enabled then 'soil_technical_permission_granted' else 'soil_technical_permission_revoked' end,
      p_user,jsonb_build_object('capability','principal_agronomist'));
    perform private.notify_soil_workspace(null,p_user);
  end if;
  return p_enabled;
end $$;

-- 202612080001_review_workflows.sql
create or replace function private.can_use_own_field() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid()
    and account_status='active' and role in ('farmer','admin'));
$$;

create function private.check_account_parcel_order() returns trigger
language plpgsql security definer set search_path='' as $$
declare other_limit integer;
begin
  select parcel_limit into other_limit
    from public.account_modalities
    where code=case new.code when 'free' then 'premium' else 'free' end
    for no key update;
  if (new.code='free' and new.parcel_limit>other_limit)
    or (new.code='premium' and new.parcel_limit<other_limit) then
    raise exception 'El cupo Gratuito no puede superar el cupo Premium.' using errcode='22023';
  end if;
  return new;
end $$;
create trigger check_account_parcel_order before update of parcel_limit on public.account_modalities
  for each row execute function private.check_account_parcel_order();

create function public.persist_agronomic_calculation(p_value jsonb)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare candidate public.agronomic_calculations;
declare saved public.agronomic_calculations;
begin
  candidate:=jsonb_populate_record(null::public.agronomic_calculations,p_value);
  perform pg_advisory_xact_lock(hashtextextended(candidate.crop_id::text,0));
  select * into saved from public.agronomic_calculations
    where crop_id=candidate.crop_id and requested_by=candidate.requested_by
      and status=candidate.status
      and parent_id is not distinct from candidate.parent_id
      and formula_version_id is not distinct from candidate.formula_version_id
      and plan_revision is not distinct from candidate.plan_revision
      and result is not distinct from candidate.result
      and input_snapshot=candidate.input_snapshot
    order by created_at desc,id limit 1;
  if found then return saved; end if;
  insert into public.agronomic_calculations(crop_id,requested_by,formula_version_id,plan_revision,parent_id,status,input_snapshot,result)
    values(candidate.crop_id,candidate.requested_by,candidate.formula_version_id,candidate.plan_revision,candidate.parent_id,
      candidate.status,candidate.input_snapshot,candidate.result) returning * into saved;
  return saved;
end $$;
revoke all on function public.persist_agronomic_calculation(jsonb) from public,anon,authenticated;
grant execute on function public.persist_agronomic_calculation(jsonb) to service_role;

create or replace function public.request_agronomic_calculation(p_crop_id uuid,p_analysis_id uuid default null,p_parent_id uuid default null)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare plot public.crops;
declare analysis public.soil_analyses;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into strict plot from public.crops where id=p_crop_id;
  if not exists(select 1 from public.crop_types where id=plot.crop_type_id and slug='cafe') then
    raise exception 'Cálculo disponible para café' using errcode='23514';
  end if;
  if p_analysis_id is not null then
    select * into strict analysis from public.soil_analyses where id=p_analysis_id and crop_id=p_crop_id;
  end if;
  if p_parent_id is not null and not exists(select 1 from public.agronomic_calculations where id=p_parent_id and crop_id=p_crop_id) then
    raise exception 'Versión anterior no válida' using errcode='23514';
  end if;
  return public.persist_agronomic_calculation(jsonb_build_object(
    'crop_id',p_crop_id,'requested_by',auth.uid(),'parent_id',p_parent_id,'status','pending_configuration',
    'input_snapshot',jsonb_build_object('parcel',to_jsonb(plot),'soil_analysis',case when p_analysis_id is not null then to_jsonb(analysis) end,
    'activities',coalesce((select jsonb_agg(to_jsonb(a) order by performed_at,id)
      from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'),'[]'::jsonb))));
end $$;

create table public.account_plan_offers (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check(slug~'^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=60),
  name text not null check(length(btrim(name)) between 2 and 100),
  price numeric(10,2) check(price>=0),
  periodicity text check(periodicity in ('monthly','yearly','one_time')),
  benefits text[] not null check(cardinality(benefits) between 0 and 20),
  parcel_limit integer not null check(parcel_limit>0),
  message_limit integer not null check(message_limit>=0),
  analysis_limit integer not null check(analysis_limit>=0),
  revision bigint not null default 1,
  published_snapshot jsonb,
  published_at timestamptz,
  archived_at timestamptz,
  edited_at timestamptz not null default now(),
  check((published_snapshot is null)=(published_at is null))
);
alter table public.account_plan_offers enable row level security;
revoke all on public.account_plan_offers from public,anon,authenticated;
grant select on public.account_plan_offers to authenticated;
create policy account_plan_offers_admin_read on public.account_plan_offers
  for select to authenticated using(private.is_admin());

create function public.list_published_account_offers() returns setof jsonb
language sql stable security definer set search_path='' as $$
  select case when archived_at is null then published_snapshot
    else jsonb_build_object('slug',slug,'archived',true) end
    from public.account_plan_offers where
      (archived_at is null and published_snapshot is not null) or
      (archived_at is not null and slug in ('free','premium')) order by published_at,slug;
$$;
revoke all on function public.list_published_account_offers() from public;
grant execute on function public.list_published_account_offers() to anon,authenticated;

create function public.save_account_plan_offer(p_id uuid,p_revision bigint,p_action text,p_values jsonb,p_reason text)
returns public.account_plan_offers language plpgsql security definer set search_path='' as $$
declare change public.account_plan_offers;
declare saved public.account_plan_offers;
begin
  if not private.is_admin() then raise exception 'Operación reservada a administración.' using errcode='42501'; end if;
  if p_action is null or p_action not in ('save','publish','archive') then
    raise exception 'Operación de oferta inválida.' using errcode='22023';
  end if;
  if p_id is not null then
    select * into strict saved from public.account_plan_offers where id=p_id for update;
    if saved.revision is distinct from p_revision or saved.archived_at is not null then
      raise exception 'La oferta cambió o fue archivada. Actualiza la pantalla.' using errcode='22023';
    end if;
  end if;
  if p_action='save' then
    change:=jsonb_populate_record(null::public.account_plan_offers,p_values);
    if exists(select 1 from unnest(change.benefits) item where item is null or length(btrim(item)) not between 1 and 220) then
      raise exception 'Cada beneficio necesita entre 1 y 220 caracteres.' using errcode='22023';
    end if;
    if p_id is null then
      insert into public.account_plan_offers(slug,name,price,periodicity,benefits,parcel_limit,message_limit,analysis_limit)
        values(change.slug,btrim(change.name),change.price,change.periodicity,change.benefits,change.parcel_limit,
          change.message_limit,change.analysis_limit) returning * into saved;
    else
      update public.account_plan_offers set name=btrim(change.name),price=change.price,periodicity=change.periodicity,
        benefits=change.benefits,parcel_limit=change.parcel_limit,message_limit=change.message_limit,
        analysis_limit=change.analysis_limit,revision=revision+1,edited_at=now()
        where id=p_id returning * into saved;
    end if;
  else
    if p_id is null or coalesce(length(btrim(p_reason)),0)<5 then
      raise exception 'Selecciona una oferta e indica el motivo de la decisión.' using errcode='22023';
    end if;
    if p_action='publish' then
      if saved.price is null or (saved.price>0 and saved.periodicity is null) or cardinality(saved.benefits)=0 then
        raise exception 'Completa el precio confirmado, la periodicidad si corresponde y los beneficios.' using errcode='22023';
      end if;
      if saved.slug in ('free','premium') and not exists(select 1 from public.account_modalities
        where code=saved.slug and parcel_limit=saved.parcel_limit) then
        raise exception 'El cupo de la oferta debe coincidir con el cupo vigente de esta modalidad.' using errcode='22023';
      end if;
      update public.account_plan_offers set
        published_snapshot=jsonb_build_object('slug',slug,'name',name,'price',price,'periodicity',periodicity,'benefits',benefits,
          'parcel_limit',parcel_limit,'message_limit',message_limit,'analysis_limit',analysis_limit),
        published_at=now(),revision=revision+1 where id=p_id returning * into saved;
    else
      update public.account_plan_offers set archived_at=now(),revision=revision+1 where id=p_id returning * into saved;
    end if;
    insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'account_offer_'||p_action,saved.id,
      jsonb_build_object('revision',saved.revision,'reason',btrim(p_reason)));
  end if;
  return saved;
end $$;
revoke all on function public.save_account_plan_offer(uuid,bigint,text,jsonb,text) from public,anon;
grant execute on function public.save_account_plan_offer(uuid,bigint,text,jsonb,text) to authenticated;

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

create function public.save_fertilization_setup(p_crop_id uuid,p_plan_id uuid,p_plan jsonb,p_parcel jsonb)
returns public.plans language plpgsql security invoker set search_path='' as $$
declare saved public.plans; parcel public.crops; data jsonb;
  area numeric; variety_name text; stage_name text;
begin
  if auth.uid() is null or not private.owns_crop(p_crop_id) then
    raise exception 'Parcela no autorizada.' using errcode='42501';
  end if;
  select * into parcel from public.crops where id=p_crop_id and owner_id=auth.uid() and archived_at is null for update;
  if not found then raise exception 'Parcela no disponible.' using errcode='42501'; end if;
  select * into saved from public.plans where id=p_plan_id and crop_id=p_crop_id for update;
  if saved.id is not null and saved.status not in ('draft','changes_requested') then
    raise exception 'Para este plan se necesita una nueva configuración.' using errcode='23514';
  end if;
  if saved.id is null then
    select * into saved from public.plans where crop_id=p_crop_id and status in ('draft','changes_requested')
    order by updated_at desc,id limit 1 for update;
  end if;
  area=coalesce((p_parcel->>'area_ha')::numeric,parcel.area_ha);
  variety_name=coalesce(p_parcel->>'variety',parcel.variety);
  stage_name=coalesce(p_parcel->>'stage',parcel.stage);
  if (parcel.area_ha,parcel.variety,parcel.stage) is distinct from (area,variety_name,stage_name) then
    update public.crops set area_ha=area,variety=variety_name,stage=stage_name where id=p_crop_id returning * into parcel;
  end if;
  data=coalesce(saved.details,'{}'::jsonb)||coalesce(p_plan->'details','{}'::jsonb)||
    jsonb_build_object('area_ha',parcel.area_ha,'variety',parcel.variety,'stage',parcel.stage);
  if saved.id is null then
    insert into public.plans(id,owner_id,crop_id,notes,soil_analysis_path,details)
    values(p_plan_id,auth.uid(),p_crop_id,coalesce(p_plan->>'notes',''),p_plan->>'soil_analysis_path',data) returning * into saved;
  elsif (saved.notes,saved.soil_analysis_path,saved.details) is distinct from
       (coalesce(p_plan->>'notes',''),coalesce(p_plan->>'soil_analysis_path',saved.soil_analysis_path),data) then
    update public.plans set notes=coalesce(p_plan->>'notes',''),
      soil_analysis_path=coalesce(p_plan->>'soil_analysis_path',saved.soil_analysis_path),details=data
      where id=saved.id returning * into saved;
  end if;
  return saved;
end;
$$;
revoke all on function public.save_fertilization_setup(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.save_fertilization_setup(uuid,uuid,jsonb,jsonb) to authenticated;

alter table public.stage_questionnaire_versions drop constraint stage_questionnaire_versions_status_check;
alter table public.stage_questionnaire_versions
  add column approved_by uuid references public.profiles(id) on delete set null,
  add column approved_at timestamptz,
  add constraint stage_questionnaire_status check (status in ('draft','approved') and (status='draft')=(approved_at is null));
create policy farmer_read_questionnaire on public.stage_questionnaire_versions for select to authenticated using(status='approved');

create function public.approve_stage_questionnaire(p_id uuid,p_definition jsonb)
returns public.stage_questionnaire_versions language plpgsql security definer set search_path='' as $$
declare saved public.stage_questionnaire_versions;
begin
  if not private.has_mvp_permission('principal_agronomist') then
    raise exception 'Solo el agrónomo principal puede aprobar el cuestionario.' using errcode='42501';
  end if;
  update public.stage_questionnaire_versions set approved_at=now(),approved_by=auth.uid(),status='approved'
    where id=p_id and status='draft' and definition=p_definition returning * into saved;
  if not found then raise exception 'El cuestionario ya no es un borrador disponible.' using errcode='23514'; end if;
  return saved;
end;
$$;
revoke all on function public.approve_stage_questionnaire(uuid,jsonb) from public,anon;
grant execute on function public.approve_stage_questionnaire(uuid,jsonb) to authenticated;

alter table public.field_rules
  add column observation_conditions jsonb not null default '{}',
  add column materials text[] not null default '{}',
  add column warnings text[] not null default '{}',
  add column result_keys text[] not null default '{}',
  add constraint field_rule_observation_conditions check (
    jsonb_typeof(observation_conditions)='object' and
    (observation_conditions='{}' or event='observation') and
    (observation_conditions - array['soil_condition','rain','vigor','leaf_color','apparent_health','incident_type'])='{}'
  ),
  add constraint field_rule_guide_size check (cardinality(materials)<=20 and cardinality(warnings)<=20 and cardinality(result_keys)<=20),
  add constraint field_rule_result_scope check (cardinality(result_keys)=0 or event='plan_calculated');
grant insert(observation_conditions,materials,warnings,result_keys) on public.field_rules to authenticated;

create function public.actionable_task_reminders(p_from timestamptz)
returns table(id uuid,crop_id uuid,title text,due_at timestamptz) language sql stable security invoker set search_path='' as $$
  select t.id,t.crop_id,t.title,t.due_at from public.tasks t
  join public.crops c on c.id=t.crop_id
  left join public.field_rules r on r.id=t.field_rule_id
  where t.owner_id=auth.uid() and c.archived_at is null and not t.field_obsolete
    and t.status='pending' and t.due_at>=p_from
    and (r.requires_rule_key is null or exists (
      select 1 from public.tasks previous join public.field_rules prerequisite on prerequisite.id=previous.field_rule_id
      where previous.crop_id=t.crop_id and previous.status='completed' and previous.due_at<=t.due_at
        and prerequisite.rule_key=r.requires_rule_key and prerequisite.stage=r.stage
    ))
  order by t.due_at,t.id limit 100;
$$;
revoke all on function public.actionable_task_reminders(timestamptz) from public,anon;
grant execute on function public.actionable_task_reminders(timestamptz) to authenticated;

create function private.validate_daily_observation() returns trigger language plpgsql set search_path='' as $$
declare data jsonb:=new.details; item text; allowed jsonb;
begin
  for item,allowed in select key,value from jsonb_each('{"rain":["yes","no"],"vigor":["low","medium","high"],"leaf_color":["yellowish","light_green","dark_green"],"apparent_health":["poor","fair","good"],"incident_type":["waterlogging","standing_water","physical_damage","frost","strong_wind","other"]}') loop
    if data ? item and not allowed @> jsonb_build_array(data->item) then
      raise exception 'Selecciona un valor válido para %.',item using errcode='23514';
    end if;
  end loop;
  if data ?| array['rain','rain_duration_minutes','rain_duration_over_minutes'] and new.kind<>'plot'
      or data ?| array['vigor','leaf_color','apparent_health'] and new.kind<>'crop'
      or data ?| array['incident_type','incident_description'] and new.kind<>'incident' then
    raise exception 'Los datos deben corresponder al tipo de observación.' using errcode='23514';
  end if;
  if data->>'rain'='yes' and (data ? 'rain_duration_minutes')=(data ? 'rain_duration_over_minutes')
      or data ?| array['rain_duration_minutes','rain_duration_over_minutes'] and data->>'rain' is distinct from 'yes' then
    raise exception 'Indica una duración cuando registres lluvia.' using errcode='23514';
  end if;
  if data ? 'rain_duration_minutes' and (jsonb_typeof(data->'rain_duration_minutes')<>'number' or
      case when data->>'rain_duration_minutes' ~ '^[0-9]{1,4}$' then (data->>'rain_duration_minutes')::integer not between 1 and 1440 else true end) then
    raise exception 'Indica la duración en un número válido de minutos.' using errcode='23514';
  end if;
  if data ? 'rain_duration_over_minutes' and data->'rain_duration_over_minutes'<>'120'::jsonb then
    raise exception 'Indica si la lluvia duró más de dos horas.' using errcode='23514';
  end if;
  if data->>'incident_type'='other' and (jsonb_typeof(data->'incident_description') is distinct from 'string' or
      coalesce(length(trim(data->>'incident_description')),0) not between 1 and 300) then
    raise exception 'Describe la incidencia observada.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger validate_daily_observation before insert or update of kind,details on public.reports
for each row execute function private.validate_daily_observation();

create function private.check_field_result_keys() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if cardinality(new.result_keys)>0 and exists (
    select 1 from unnest(new.result_keys) as requested(key)
    where not exists(select 1 from public.agronomic_formula_versions m
      cross join lateral jsonb_array_elements(m.managed_definition->'operations') op
      where m.id=new.method_version_id and op->>'key'=requested.key and op->'output'='true'::jsonb)
  ) then
    raise exception 'Las cantidades de la labor deben corresponder a resultados del método seleccionado.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger check_field_result_keys before insert on public.field_rules for each row execute function private.check_field_result_keys();

create or replace function private.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; actual public.activities; calculated public.agronomic_calculations; event_key text; review_case uuid;
  missing jsonb:='[]'::jsonb; sources jsonb:='[]'::jsonb;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into parcel from public.crops where id=p_crop_id for update;
  select details into profile from public.plans where crop_id=p_crop_id order by updated_at desc,id limit 1;
  profile=coalesce(profile,'{}'::jsonb);
  if parcel.stage='unknown' then missing=missing || jsonb_build_array('Confirma la etapa del cafetal.'); end if;
  for rule in select * from public.field_rules r where r.stage=parcel.stage and r.approved_at is not null and r.superseded_at is null loop
    event_on=null; event_key=null; observation=null; actual=null;
    if rule.mode is not null and nullif(profile->>'fertilization_mode','') is null then
      missing=missing || jsonb_build_array('Completa la modalidad de fertilización.'); continue;
    elsif rule.mode is not null and rule.mode is distinct from profile->>'fertilization_mode' then
      continue;
    end if;
    if rule.event='plan_calculated' then
      select * into calculated from private.current_own_field_plan(p_crop_id,rule.method_version_id);
      if calculated.id is null then continue; end if;
      event_on=(calculated.created_at at time zone 'America/Lima')::date;
      event_key=calculated.id::text;
    elsif rule.event='observation' then
      select * into observation from public.reports r where r.crop_id=p_crop_id and (r.kind in ('crop','incident') or (r.kind='plot' and rule.observation_conditions ?| array['rain','soil_condition']))
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.details @> rule.observation_conditions
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=observation.id::text;
    elsif rule.event='fertilization' then
      select * into actual from public.activities a where a.crop_id=p_crop_id and a.category='fertilization' and a.status<>'skipped'
        order by a.performed_at desc,a.id limit 1;
      event_on=(actual.performed_at at time zone 'America/Lima')::date;
      if actual.id is null then
        begin event_on=nullif(profile->>'last_application','')::date; exception when invalid_datetime_format or datetime_field_overflow then event_on=null; end;
      end if;
      event_key=coalesce(actual.id::text,event_on::text);
    else
      begin
        event_on=nullif(profile->>(case when rule.event='transplant' then 'transplanted_on' else 'last_preflowering_on' end),'')::date;
      exception when invalid_datetime_format or datetime_field_overflow then event_on=null;
      end;
      event_key=event_on::text;
    end if;
    if event_on is null then
      if rule.event<>'observation' then missing=missing || jsonb_build_array(case rule.event when 'transplant' then 'Completa la fecha de trasplante.' when 'preflower' then 'Completa la fecha de prefloración.' else 'Completa la fecha de la última fertilización.' end); end if;
      continue;
    end if;
    if rule.review_only or (rule.event='fertilization' and actual.details->'capture_incomplete'='true'::jsonb) then
      review_case=null;
      insert into public.field_review_cases(crop_id,rule_id,event_key,reason,source_report_id)
      values(p_crop_id,rule.id,event_key,rule.explanation,observation.id) on conflict do nothing returning id into review_case;
      if review_case is not null then
        insert into public.notifications(user_id,title,body,target_type,target_id)
        select a.agronomist_id,'Labor por revisar',rule.title,'task',review_case from public.assignments a
          join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and coalesce((p.notification_preferences->>'reviews')::boolean,true);
      end if;
      continue;
    end if;
    sources=sources || jsonb_build_array(jsonb_build_object('rule',rule.id,'event',event_key));
    if exists (select 1 from public.tasks t join public.field_rules previous on previous.id=t.field_rule_id
        where t.crop_id=p_crop_id and previous.rule_key=rule.rule_key and t.field_event_key=event_key and t.status in ('completed','skipped')) then continue; end if;
    insert into public.tasks(crop_id,owner_id,category,title,notes,due_at,field_rule_id,field_event_key)
    values(p_crop_id,parcel.owner_id,rule.category,rule.title,rule.explanation,
      ((event_on+rule.offset_days) + coalesce(rule.work_time,time '00:00')) at time zone 'America/Lima',rule.id,event_key)
      on conflict(crop_id,field_rule_id,field_event_key) do update set field_obsolete=false where public.tasks.field_obsolete;
  end loop;
  update public.tasks t set field_obsolete=true where t.crop_id=p_crop_id and t.field_rule_id is not null and t.status in ('pending','partial')
    and not t.field_obsolete and not sources @> jsonb_build_array(jsonb_build_object('rule',t.field_rule_id,'event',t.field_event_key));
  return jsonb_build_object('missing',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from jsonb_array_elements(missing) item),
    'review_count',(select count(*) from public.field_review_cases where crop_id=p_crop_id));
end;
$$;

alter table public.landing_settings
  add column windows_version_code bigint,
  add column windows_version_name text,
  add constraint landing_windows_version_complete check (
    (windows_version_code is null and windows_version_name is null)
    or (windows_version_code is not null and windows_version_code > 0
        and windows_version_name is not null and windows_version_name ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
  );

create function private.validate_landing_windows_release() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.windows_version_code is not null
     and (new.windows_version_code is null or new.windows_version_code < old.windows_version_code
          or (new.windows_version_code = old.windows_version_code
              and new.windows_version_name is distinct from old.windows_version_name)) then
    raise exception 'La versión de Windows necesita un código mayor al publicado.' using errcode='23514';
  end if;
  return new;
end;
$$;

create trigger landing_windows_release_consistency
before update of windows_version_code, windows_version_name on public.landing_settings
for each row execute function private.validate_landing_windows_release();

alter table public.landing_settings
  add column windows_download_format text not null default 'zip'
  check (windows_download_format in ('zip', 'installer'));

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

create table public.parcel_weather_readings (
  location text primary key,
  reading jsonb not null
);

alter table public.parcel_weather_readings enable row level security;
revoke all on public.parcel_weather_readings from public, anon, authenticated;
grant select, insert, update on public.parcel_weather_readings to service_role;

-- Historical calculations remain readable. New agenda tasks require an approved regional reference.
create or replace function private.current_own_field_plan(p_crop_id uuid,p_method_id uuid)
returns public.agronomic_calculations language sql stable security definer set search_path='' as $$
  select run.* from public.agronomic_calculations run
  join public.crops crop on crop.id=run.crop_id
  join public.agronomic_formula_versions method on method.id=run.formula_version_id
  join public.soil_analyses sample on sample.id::text=run.input_snapshot->'source'->>'id'
  where run.crop_id=p_crop_id and run.formula_version_id=p_method_id and run.status='calculated'
    and run.id=(select latest.id from public.agronomic_calculations latest where latest.crop_id=p_crop_id
      and latest.status='calculated' order by latest.created_at desc,latest.id desc limit 1)
    and crop.archived_at is null and method.crop_type_id=crop.crop_type_id
    and method.status='approved' and method.superseded_at is null
    and method.managed_definition->>'references' is not null
    and (coalesce(jsonb_array_length(method.managed_definition->'stages'),0)=0
      or method.managed_definition->'stages' ? crop.stage)
    and sample.sample_type='reference' and sample.owner_id is null
    and sample.review_status='validated' and sample.reference_authorized_at is not null and sample.retired_at is null
    and sample.revision::text=run.input_snapshot->'source'->>'revision'
    and ((run.input_snapshot->'source'->>'type'='reference')
      or (run.input_snapshot->'source'->>'type'='weak_reference' and
        method.managed_definition#>>'{references,weak_behavior}'='warn_and_calculate'))
    and (current_timestamp at time zone 'America/Lima')::date - sample.sampled_on
      between 0 and (method.managed_definition#>>'{references,max_age_days}')::integer
    and run.input_snapshot->'parcel'=jsonb_build_object('latitude',crop.latitude,'longitude',crop.longitude,
      'altitude_m',crop.soil_altitude_m,'stage',crop.stage)
    and run.plan_revision=(select v.revision from public.plans p
      join lateral (select pv.revision from public.plan_versions pv where pv.plan_id=p.id order by pv.revision desc limit 1) v on true
      where p.crop_id=p_crop_id order by p.updated_at desc,p.id limit 1)
    and not exists(select 1 from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'
      and a.status in ('completed','partial','skipped') and a.created_at>run.created_at)
  order by run.created_at desc,run.id desc limit 1;
$$;

alter policy soil_storage_insert on storage.objects with check (
  bucket_id='agrocic-soil' and (storage.foldername(name))[1]=auth.uid()::text
    and private.can_manage_soil(null,auth.uid())
);
revoke execute on function public.link_soil_analysis(uuid,text,text,date) from authenticated;

create or replace function public.request_agronomic_calculation(p_crop_id uuid,p_analysis_id uuid default null,p_parent_id uuid default null)
returns public.agronomic_calculations language plpgsql security definer set search_path='' as $$
declare plot public.crops;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  if p_analysis_id is not null then
    raise exception 'AgroCIC selecciona la referencia según la ubicación de la parcela.' using errcode='22023';
  end if;
  select * into strict plot from public.crops where id=p_crop_id;
  if not exists(select 1 from public.crop_types where id=plot.crop_type_id and slug='cafe') then
    raise exception 'Cálculo disponible para café' using errcode='23514';
  end if;
  if p_parent_id is not null and not exists(select 1 from public.agronomic_calculations where id=p_parent_id and crop_id=p_crop_id) then
    raise exception 'Versión anterior no válida' using errcode='23514';
  end if;
  return public.persist_agronomic_calculation(jsonb_build_object(
    'crop_id',p_crop_id,'requested_by',auth.uid(),'parent_id',p_parent_id,'status','pending_configuration',
    'input_snapshot',jsonb_build_object('parcel',to_jsonb(plot),
    'activities',coalesce((select jsonb_agg(to_jsonb(a) order by performed_at,id)
      from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'),'[]'::jsonb))));
end $$;

-- Existing media remains in Storage. The catalog determines the visible parcel image.
create function private.require_catalog_parcel_image() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.photo_path is not null then
    raise exception 'La foto de la parcela se configura en el catálogo de cultivos.' using errcode='23514';
  end if;
  return new;
end;
$$;

create trigger crops_catalog_image before insert or update of photo_path on public.crops
  for each row execute function private.require_catalog_parcel_image();

create function private.can_manage_field_guides() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles
    where id=auth.uid() and account_status='active' and role in ('admin','agronomist'));
$$;
revoke all on function private.can_manage_field_guides() from public,anon;
grant execute on function private.can_manage_field_guides() to authenticated;

create policy staff_manage_field_guides on public.library_entries for all to authenticated
  using (private.can_manage_field_guides()) with check (private.can_manage_field_guides());
alter policy library_storage_manage on storage.objects
  using (bucket_id='agrocic-library' and private.can_manage_field_guides())
  with check (bucket_id='agrocic-library' and private.can_manage_field_guides());

alter policy tasks_insert on public.tasks
  with check(private.is_admin() and owner_id=auth.uid() and private.owns_crop(crop_id) and status='pending');
alter policy tasks_update on public.tasks
  using(private.is_admin() and owner_id=auth.uid() and private.owns_crop(crop_id))
  with check(private.is_admin() and owner_id=auth.uid());

alter table public.field_rules drop constraint field_rule_observation_conditions,
  add column observation_days integer not null default 1,
  add column observation_window_days integer not null default 1,
  add constraint field_rule_observation_conditions check (
    jsonb_typeof(observation_conditions)='object'
    and (observation_conditions='{}' or event='observation')
    and (observation_conditions - array['soil_condition','rain','vigor','leaf_color','apparent_health','incident_type','library_entry_id'])='{}'
    and (not observation_conditions ? 'library_entry_id'
      or coalesce(observation_conditions->>'library_entry_id','') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
  ),
  add constraint field_rule_observation_window check (
    observation_days between 1 and observation_window_days and observation_window_days between 1 and 366
    and (observation_window_days=1 or observation_conditions ? 'library_entry_id')
  );
grant insert(observation_days,observation_window_days) on public.field_rules to authenticated;

create index reports_guide_history on public.reports(crop_id,(details->>'library_entry_id'),observed_at desc)
  where details ? 'library_entry_id';

create function private.validate_report_guide() returns trigger
language plpgsql security definer set search_path='' as $$
declare guide text:=new.details->>'library_entry_id';
begin
  if guide is null or (tg_op='UPDATE' and guide is not distinct from old.details->>'library_entry_id') then return new; end if;
  if new.kind not in ('crop','incident')
    or not exists(select 1 from public.library_entries entry join public.crops crop on crop.id=new.crop_id
        where entry.id::text=guide and entry.category in ('pest','disease','deficiency')
          and (entry.crop_type_id is null or entry.crop_type_id=crop.crop_type_id)) then
    raise exception 'La guía seleccionada no corresponde a esta observación.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger validate_report_guide before insert or update of details on public.reports
  for each row execute function private.validate_report_guide();

create or replace function private.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; guide_id uuid; event_count integer; actual public.activities; calculated public.agronomic_calculations; event_key text; review_case uuid;
  missing jsonb:='[]'::jsonb; sources jsonb:='[]'::jsonb;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into parcel from public.crops where id=p_crop_id for update;
  select details into profile from public.plans where crop_id=p_crop_id order by updated_at desc,id limit 1;
  profile=coalesce(profile,'{}'::jsonb);
  if parcel.stage='unknown' then missing=missing || jsonb_build_array('Confirma la etapa del cafetal.'); end if;
  for rule in select * from public.field_rules r where r.stage=parcel.stage and r.approved_at is not null and r.superseded_at is null loop
    event_on=null; event_key=null; observation=null; actual=null;
    if rule.mode is not null and nullif(profile->>'fertilization_mode','') is null then
      missing=missing || jsonb_build_array('Completa la modalidad de fertilización.'); continue;
    elsif rule.mode is not null and rule.mode is distinct from profile->>'fertilization_mode' then
      continue;
    end if;
    if rule.event='plan_calculated' then
      select * into calculated from private.current_own_field_plan(p_crop_id,rule.method_version_id);
      if calculated.id is null then continue; end if;
      event_on=(calculated.created_at at time zone 'America/Lima')::date;
      event_key=calculated.id::text;
    elsif rule.event='observation' then
      guide_id=(rule.observation_conditions->>'library_entry_id')::uuid;
      if guide_id is not null and not exists(
        select 1 from public.library_entries g where g.id=guide_id and g.published and g.reviewed_at is not null
          and g.category in ('pest','disease','deficiency') and (g.crop_type_id is null or g.crop_type_id=parcel.crop_type_id)
      ) then continue; end if;
      select * into observation from public.reports r where r.crop_id=p_crop_id and (r.kind in ('crop','incident') or (r.kind='plot' and rule.observation_conditions ?| array['rain','soil_condition']))
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.details @> rule.observation_conditions
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=case when guide_id is not null and event_on is not null then guide_id::text || ':' || event_on::text else observation.id::text end;
      if guide_id is not null and event_on is not null and rule.observation_days>1 then
        select count(distinct (r.observed_at at time zone 'America/Lima')::date) into event_count
        from public.reports r where r.crop_id=p_crop_id and r.kind in ('crop','incident')
          and r.details ? 'library_entry_id' and r.details->>'library_entry_id'=guide_id::text
          and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
          and r.details @> rule.observation_conditions
          and r.observed_at >= ((event_on-rule.observation_window_days+1)::timestamp at time zone 'America/Lima')
          and r.observed_at<=observation.observed_at;
        if event_count<rule.observation_days then continue; end if;
      end if;
    elsif rule.event='fertilization' then
      select * into actual from public.activities a where a.crop_id=p_crop_id and a.category='fertilization' and a.status<>'skipped'
        order by a.performed_at desc,a.id limit 1;
      event_on=(actual.performed_at at time zone 'America/Lima')::date;
      if actual.id is null then
        begin event_on=nullif(profile->>'last_application','')::date; exception when invalid_datetime_format or datetime_field_overflow then event_on=null; end;
      end if;
      event_key=coalesce(actual.id::text,event_on::text);
    else
      begin
        event_on=nullif(profile->>(case when rule.event='transplant' then 'transplanted_on' else 'last_preflowering_on' end),'')::date;
      exception when invalid_datetime_format or datetime_field_overflow then event_on=null;
      end;
      event_key=event_on::text;
    end if;
    if event_on is null then
      if rule.event<>'observation' then missing=missing || jsonb_build_array(case rule.event when 'transplant' then 'Completa la fecha de trasplante.' when 'preflower' then 'Completa la fecha de prefloración.' else 'Completa la fecha de la última fertilización.' end); end if;
      continue;
    end if;
    if rule.review_only or (rule.event='fertilization' and actual.details->'capture_incomplete'='true'::jsonb) then
      review_case=null;
      insert into public.field_review_cases(crop_id,rule_id,event_key,reason,source_report_id)
      values(p_crop_id,rule.id,event_key,rule.explanation,observation.id) on conflict do nothing returning id into review_case;
      if review_case is not null then
        insert into public.notifications(user_id,title,body,target_type,target_id)
        select a.agronomist_id,'Labor por revisar',rule.title,'task',review_case from public.assignments a
          join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and coalesce((p.notification_preferences->>'reviews')::boolean,true);
      end if;
      continue;
    end if;
    sources=sources || jsonb_build_array(jsonb_build_object('rule',rule.id,'event',event_key));
    if exists (select 1 from public.tasks t join public.field_rules previous on previous.id=t.field_rule_id
        where t.crop_id=p_crop_id and previous.rule_key=rule.rule_key and t.field_event_key=event_key and t.status in ('completed','skipped')) then continue; end if;
    insert into public.tasks(crop_id,owner_id,category,title,notes,due_at,field_rule_id,field_event_key)
    values(p_crop_id,parcel.owner_id,rule.category,rule.title,rule.explanation,
      ((event_on+rule.offset_days) + coalesce(rule.work_time,time '00:00')) at time zone 'America/Lima',rule.id,event_key)
      on conflict(crop_id,field_rule_id,field_event_key) do update set field_obsolete=false where public.tasks.field_obsolete;
  end loop;
  update public.tasks t set field_obsolete=true where t.crop_id=p_crop_id and t.field_rule_id is not null and t.status in ('pending','partial')
    and not t.field_obsolete and not sources @> jsonb_build_array(jsonb_build_object('rule',t.field_rule_id,'event',t.field_event_key));
  return jsonb_build_object('missing',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from jsonb_array_elements(missing) item),
    'review_count',(select count(*) from public.field_review_cases where crop_id=p_crop_id));
end;
$$;

create or replace function public.actionable_task_reminders(p_from timestamptz)
returns table(id uuid,crop_id uuid,title text,due_at timestamptz) language sql stable security invoker set search_path='' as $$
  select t.id,t.crop_id,t.title,t.due_at from public.tasks t
  join public.crops c on c.id=t.crop_id
  join public.field_rules r on r.id=t.field_rule_id
  where t.owner_id=auth.uid() and c.archived_at is null and not t.field_obsolete
    and t.status='pending' and t.due_at>=p_from
    and (r.requires_rule_key is null or exists (
      select 1 from public.tasks previous join public.field_rules prerequisite on prerequisite.id=previous.field_rule_id
      where previous.crop_id=t.crop_id and previous.status='completed' and previous.due_at<=t.due_at
        and prerequisite.rule_key=r.requires_rule_key and prerequisite.stage=r.stage
    ))
  order by t.due_at,t.id limit 100;
$$;

create function private.require_recommended_task_result() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.profiles where id=auth.uid() and role='farmer')
    and not exists (
      select 1 from public.tasks task join public.field_rules rule on rule.id=task.field_rule_id
      where task.id=new.task_id and task.crop_id=new.crop_id and task.owner_id=new.owner_id
        and task.title=new.title and rule.approved_at is not null
    ) then
    raise exception 'Marca el resultado desde una tarea recomendada en Aplicar.'
      using errcode='P0001', detail='TASK_RESULT_REQUIRED';
  end if;
  return new;
end;
$$;
revoke all on function private.require_recommended_task_result() from public,anon,authenticated;
create trigger require_recommended_task_result before insert on public.activities
  for each row execute function private.require_recommended_task_result();

-- 202612090004_progress_redemptions.sql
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

-- 202612090005_embedded_field_and_onboarding.sql
create or replace function private.can_use_own_field() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles
    where id=auth.uid() and account_status='active'
      and role in ('farmer','agronomist','admin'));
$$;

update public.landing_settings
set images='{"auth":"auth-coffee-sunrise.webp","empty_parcel":"first-parcel.webp"}'::jsonb || images
where id;

-- 202612090006_apply_empty_artwork.sql
update public.landing_settings
set images='{"empty_apply":"apply-care.webp"}'::jsonb || images
where id;

-- 202612130001_coffee_monitoring.sql
-- Independent plot and plant reports may describe one event. Use the latest answer to each question.
alter table public.field_rules drop constraint field_rule_observation_window,
 add constraint field_rule_observation_window check (observation_days between 1 and observation_window_days
  and observation_window_days between 1 and 366 and (observation_window_days=1 or event='observation' and observation_conditions <> '{}'));

-- Only institutional samples registered by administration are shared with the principal.
create function private.technical_lead() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from public.mvp_staff_permissions p join public.profiles u on u.id=p.user_id
   where u.id=auth.uid() and u.role='agronomist' and u.account_status='active' and p.capability='principal_agronomist');
$$;
revoke all on function private.technical_lead() from public,anon;
grant execute on function private.technical_lead() to authenticated;
create or replace function private.can_manage_soil(p_crop uuid,p_creator uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select private.is_admin() or (exists(select 1 from public.profiles where id=auth.uid() and role='agronomist' and account_status='active')
   and (case when p_crop is null then p_creator=auth.uid() or (private.technical_lead() and
    exists(select 1 from public.profiles where id=p_creator and role='admin'))
    else private.can_review_crop(p_crop) end));
$$;
create policy principal_institutional_evidence on storage.objects for select to authenticated using (
 bucket_id='agrocic-soil' and private.technical_lead() and exists(select 1 from public.soil_analyses a
  where a.evidence_path=name and a.crop_id is null and a.owner_id is null and a.sample_type='reference')
);

-- Professional archive. Contents and coordinates are never checked into source control.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('agrocic-sources','agrocic-sources',false,10485760,array['application/pdf','application/geo+json','application/json','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create table public.soil_sources(
 sha256 text primary key check(sha256 ~ '^[a-f0-9]{64}$'),
 filename text not null check(length(filename) between 1 and 240),
 object_path text unique not null,
 summary jsonb not null default '{}',
 created_at timestamptz not null default now(),
 created_by uuid default auth.uid() references public.profiles on delete set null
);
alter table public.soil_sources enable row level security;
revoke all on public.soil_sources from public,anon,authenticated;
grant select on public.soil_sources to authenticated;
grant insert(sha256,filename,object_path,summary) on public.soil_sources to authenticated;
grant select,insert on public.soil_sources to service_role;
create policy sources_read on public.soil_sources for select to authenticated using (private.is_admin() or private.technical_lead());
create policy sources_add on public.soil_sources for insert to authenticated with check (
 (private.is_admin() or private.technical_lead()) and object_path=sha256 and created_by=auth.uid()
);
create policy sources_blob_read on storage.objects for select to authenticated using (
 bucket_id='agrocic-sources' and (private.is_admin() or private.technical_lead()));
create policy sources_blob_add on storage.objects for insert to authenticated with check (
 bucket_id='agrocic-sources' and name ~ '^[a-f0-9]{64}$' and (private.is_admin() or private.technical_lead()));

create unique index soil_geo_code on public.soil_analyses(sample_code) where source_row like 'geo:%';
create unique index soil_geo_retry on public.soil_analyses(source_sha256,source_row) where source_row like 'geo:%';

create function public.archive_field_rule(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.field_rules;
begin
 if not private.technical_lead() then raise exception 'Se requiere autorización técnica' using errcode='42501'; end if;
 select * into strict r from public.field_rules where id=p_id;
 perform pg_advisory_xact_lock(hashtextextended(r.rule_key,24));
 select * into strict r from public.field_rules where id=p_id for update;
 if r.approved_at is null then
   delete from public.field_rules where id=p_id;
 elsif r.superseded_at is null then
   if exists(select 1 from public.field_rules where requires_rule_key=r.rule_key and approved_at is not null and superseded_at is null)
   then raise exception 'Retira primero las reglas dependientes' using errcode='22023'; end if;
   update public.field_rules set superseded_at=now() where id=p_id;
   update public.tasks set field_obsolete=true where field_rule_id=p_id and status in ('pending','partial');
 end if;
end $$;
revoke all on function public.archive_field_rule(uuid) from public,anon;
grant execute on function public.archive_field_rule(uuid) to authenticated;

create table public.field_followups (
 task_id uuid primary key references public.tasks on delete cascade,
 outcome text not null check(outcome in ('better','same','worse')),
 created_at timestamptz not null default now()
);
alter table public.field_followups enable row level security;
revoke all on public.field_followups from public,anon,authenticated;
grant select,insert(task_id,outcome) on public.field_followups to authenticated;
create policy followup_read on public.field_followups for select to authenticated using (
 exists(select 1 from public.tasks t where t.id=task_id));
create policy followup_create on public.field_followups for insert to authenticated with check (
 exists(select 1 from public.tasks t where t.id=task_id and t.status='completed' and t.field_rule_id is not null and t.owner_id=auth.uid()));
create function private.followup_review() returns trigger language plpgsql security definer set search_path='' as $$
declare job public.tasks;
begin
 if new.outcome='better' then return new; end if;
 select * into strict job from public.tasks where id=new.task_id;
 insert into public.field_review_cases(crop_id,rule_id,event_key,reason)
 values(job.crop_id,job.field_rule_id,'followup:'||job.id, case new.outcome when 'worse' then 'Empeoró' else 'Sigue igual' end||' después de '||job.title)
 on conflict do nothing;
 return new;
end $$;
create trigger field_followup_review after insert on public.field_followups for each row execute function private.followup_review();

-- Observation reminders only. No product, diagnosis or dose is authorized by these rules.
insert into public.field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps,observation_conditions,observation_window_days,approved_at)
select 'seguimiento-'||kind||'-'||phase,1,phase,'observation',0,caption,'observation',reason,steps,conditions,7,now()
from unnest(array['nursery','growing','productive','harvest']) phase cross join (values
('humedad','Comprobar la humedad del suelo','Registraste suelo seco. Confirma si continúa en el mismo sector.',
 array['Vuelve al sector observado y compara la humedad en varios puntos.','Registra en Inicio cómo está el suelo y si llovió.','Comprueba el vigor de las plantas y registra cualquier cambio.'],'{"soil_condition":"dry"}'::jsonb),
('hojas','Revisar el color de las hojas','Reportaste hojas amarillentas. Comprueba la extensión del cambio.',
 array['Compara las plantas afectadas con las cercanas.','Registra en Inicio el color y el vigor de las plantas. Si puedes, añade una foto.'],'{"leaf_color":"yellowish"}'::jsonb),
('vigor','Comprobar el vigor del cafetal','Registraste poco vigor. Revisa si cambió la condición de las plantas.',
 array['Observa las mismas plantas y registra su estado.','Revisa el suelo y registra su humedad en Inicio.'],'{"vigor":"low"}'::jsonb)
) as reminders(kind,caption,reason,steps,conditions);

create table public.parcel_guidance (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references public.crops on delete cascade,
  fingerprint text not null,
  evidence jsonb not null, recommendation jsonb not null,
  created_at timestamptz not null default now(), unique(crop_id,fingerprint)
);
alter table public.parcel_guidance enable row level security;
revoke all on public.parcel_guidance from public,anon,authenticated;
grant select on public.parcel_guidance to authenticated;
grant select,insert,update on public.parcel_guidance to service_role;
create policy guidance_read on public.parcel_guidance for select to authenticated using(private.can_read_crop(crop_id));

create or replace function private.evaluate_field_agenda(p_crop_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parcel public.crops; rule public.field_rules; profile jsonb; event_on date;
  observation public.reports; guide_id uuid; event_count integer; actual public.activities; calculated public.agronomic_calculations; event_key text; review_case uuid;
  missing jsonb:='[]'::jsonb; sources jsonb:='[]'::jsonb;
begin
  if not private.owns_crop(p_crop_id) then raise exception 'Parcela no autorizada' using errcode='42501'; end if;
  select * into parcel from public.crops where id=p_crop_id for update;
  select details into profile from public.plans where crop_id=p_crop_id order by updated_at desc,id limit 1;
  profile=coalesce(profile,'{}'::jsonb);
  if parcel.stage='unknown' then missing=missing || jsonb_build_array('Confirma la etapa del cafetal.'); end if;
  for rule in select * from public.field_rules r where r.stage=parcel.stage and (r.rule_key not like 'seguimiento-%' or exists(select 1 from public.crop_types where id=parcel.crop_type_id and slug='cafe')) and r.approved_at is not null and r.superseded_at is null loop
    event_on=null; event_key=null; observation=null; actual=null;
    if rule.mode is not null and nullif(profile->>'fertilization_mode','') is null then
      missing=missing || jsonb_build_array('Completa la modalidad de fertilización.'); continue;
    elsif rule.mode is not null and rule.mode is distinct from profile->>'fertilization_mode' then
      continue;
    end if;
    if rule.event='plan_calculated' then
      select * into calculated from private.current_own_field_plan(p_crop_id,rule.method_version_id);
      if calculated.id is null then continue; end if;
      event_on=(calculated.created_at at time zone 'America/Lima')::date;
      event_key=calculated.id::text;
    elsif rule.event='observation' then
      guide_id=(rule.observation_conditions->>'library_entry_id')::uuid;
      if guide_id is not null and not exists(
        select 1 from public.library_entries g where g.id=guide_id and g.published and g.reviewed_at is not null
          and g.category in ('pest','disease','deficiency') and (g.crop_type_id is null or g.crop_type_id=parcel.crop_type_id)
      ) then continue; end if;
      if guide_id is null and rule.observation_conditions <> '{}' then
        select * into observation from public.reports r where r.crop_id=p_crop_id and r.kind in ('plot','crop','incident')
          and r.observed_at>=rule.approved_at and r.observed_at<=now()
          and (r.details ?| array(select jsonb_object_keys(rule.observation_conditions)) or (rule.symptom is not null and r.details ? 'symptom'))
          order by r.observed_at desc,r.id limit 1;
        if observation.id is null or observation.observed_at < now()-make_interval(days=>rule.observation_window_days) then continue; end if;
        if exists (
          select 1 from jsonb_each_text(rule.observation_conditions || case when rule.symptom is null then '{}'::jsonb else jsonb_build_object('symptom',rule.symptom) end) cond
          where cond.value is distinct from (
            select r.details->>cond.key from public.reports r where r.crop_id=p_crop_id and r.kind in ('plot','crop','incident')
              and r.observed_at between greatest(rule.approved_at,now()-make_interval(days=>rule.observation_window_days)) and now()
              and r.details ? cond.key order by r.observed_at desc,r.id limit 1)
          or rule.observation_days>1 and (select count(distinct (r.observed_at at time zone 'America/Lima')::date)
            from public.reports r where r.crop_id=p_crop_id and r.kind in ('plot','crop','incident')
            and r.observed_at between greatest(rule.approved_at,now()-make_interval(days=>rule.observation_window_days)) and now()
            and r.details->>cond.key=cond.value)<rule.observation_days
        ) then continue; end if;
      else
      select * into observation from public.reports r where r.crop_id=p_crop_id and (r.kind in ('crop','incident') or (r.kind='plot' and rule.observation_conditions ?| array['rain','soil_condition']))
        and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
        and r.details @> rule.observation_conditions
        and r.observed_at >= rule.approved_at order by r.observed_at desc,r.id limit 1;
      end if;
      event_on=(observation.observed_at at time zone 'America/Lima')::date;
      event_key=case when guide_id is not null and event_on is not null then guide_id::text || ':' || event_on::text else observation.id::text end;
      if guide_id is not null and event_on is not null and rule.observation_days>1 then
        select count(distinct (r.observed_at at time zone 'America/Lima')::date) into event_count
        from public.reports r where r.crop_id=p_crop_id and r.kind in ('crop','incident')
          and r.details ? 'library_entry_id' and r.details->>'library_entry_id'=guide_id::text
          and (rule.symptom is null or r.details->>'symptom'=rule.symptom)
          and r.details @> rule.observation_conditions
          and r.observed_at >= ((event_on-rule.observation_window_days+1)::timestamp at time zone 'America/Lima')
          and r.observed_at<=observation.observed_at;
        if event_count<rule.observation_days then continue; end if;
      end if;
    elsif rule.event='fertilization' then
      select * into actual from public.activities a where a.crop_id=p_crop_id and a.category='fertilization' and a.status<>'skipped'
        order by a.performed_at desc,a.id limit 1;
      event_on=(actual.performed_at at time zone 'America/Lima')::date;
      if actual.id is null then
        begin event_on=nullif(profile->>'last_application','')::date; exception when invalid_datetime_format or datetime_field_overflow then event_on=null; end;
      end if;
      event_key=coalesce(actual.id::text,event_on::text);
    else
      begin
        event_on=nullif(profile->>(case when rule.event='transplant' then 'transplanted_on' else 'last_preflowering_on' end),'')::date;
      exception when invalid_datetime_format or datetime_field_overflow then event_on=null;
      end;
      event_key=event_on::text;
    end if;
    if event_on is null then
      if rule.event<>'observation' then missing=missing || jsonb_build_array(case rule.event when 'transplant' then 'Completa la fecha de trasplante.' when 'preflower' then 'Completa la fecha de prefloración.' else 'Completa la fecha de la última fertilización.' end); end if;
      continue;
    end if;
    if rule.review_only or (rule.event='fertilization' and actual.details->'capture_incomplete'='true'::jsonb) then
      review_case=null;
      insert into public.field_review_cases(crop_id,rule_id,event_key,reason,source_report_id)
      values(p_crop_id,rule.id,event_key,rule.explanation,observation.id) on conflict do nothing returning id into review_case;
      if review_case is not null then
        insert into public.notifications(user_id,title,body,target_type,target_id)
        select a.agronomist_id,'Labor por revisar',rule.title,'task',review_case from public.assignments a
          join public.profiles p on p.id=a.agronomist_id where a.crop_id=p_crop_id and coalesce((p.notification_preferences->>'reviews')::boolean,true);
      end if;
      continue;
    end if;
    sources=sources || jsonb_build_array(jsonb_build_object('rule',rule.id,'event',event_key));
    if exists (select 1 from public.tasks t join public.field_rules previous on previous.id=t.field_rule_id
        where t.crop_id=p_crop_id and previous.rule_key=rule.rule_key and t.field_event_key=event_key and t.status in ('completed','skipped')) then continue; end if;
    insert into public.tasks(crop_id,owner_id,category,title,notes,due_at,field_rule_id,field_event_key)
    values(p_crop_id,parcel.owner_id,rule.category,rule.title,rule.explanation,
      ((event_on+rule.offset_days) + coalesce(rule.work_time,time '00:00')) at time zone 'America/Lima',rule.id,event_key)
      on conflict(crop_id,field_rule_id,field_event_key) do update set field_obsolete=false where public.tasks.field_obsolete;
  end loop;
  update public.tasks t set field_obsolete=true where t.crop_id=p_crop_id and t.field_rule_id is not null and t.status in ('pending','partial')
    and not t.field_obsolete and not sources @> jsonb_build_array(jsonb_build_object('rule',t.field_rule_id,'event',t.field_event_key));
  return jsonb_build_object('missing',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from jsonb_array_elements(missing) item),
    'review_count',(select count(*) from public.field_review_cases where crop_id=p_crop_id));
end;
$$;

-- 202612140001_guide_reactions.sql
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

alter table public.library_entries
  add column sections jsonb not null default '[]'::jsonb
  check (jsonb_typeof(sections) = 'array' and jsonb_array_length(sections) <= 20);

-- Respect the same crop visibility policies as the individual evaluations.
create view public.guidance_folders with (security_invoker = true) as
select g.crop_id, c.name, c.location_label, count(*) as evaluations,
       max(g.created_at) as latest
from public.parcel_guidance g
join public.crops c on c.id = g.crop_id
group by g.crop_id, c.name, c.location_label;

revoke all on public.guidance_folders from public, anon;
grant select on public.guidance_folders to authenticated;

create index parcel_guidance_history_idx on public.parcel_guidance(crop_id, created_at desc, id desc);

-- Originals are staged by the API only. Link them under the grower's session.
update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'application/geo+json')
where id='agrocic-soil' and not ('application/geo+json'=any(allowed_mime_types));

-- The submission channel accepts all growers, without changing laboratory entitlements.
create or replace function private.check_soil_upload() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and private.is_farmer() and not private.is_premium_farmer()
    and not coalesce(new.owner_id=auth.uid() and new.created_by=auth.uid() and new.origin='upload'
      and new.review_status='pending' and new.sample_type='own'
      and new.original_path like ('farmer/'||auth.uid()::text||'/'||new.crop_id::text||'/%'),false) then
    raise exception 'Los análisis propios requieren Premium' using errcode='42501';
  end if;
  return new;
end $$;

create function public.submit_parcel_analysis(p_crop uuid,p_path text,p_date date,p_source text,p_fields jsonb)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  if not private.owns_crop(p_crop) or not exists(select 1 from public.crops where id=p_crop and archived_at is null)
    or p_path not like ('farmer/'||auth.uid()::text||'/'||p_crop::text||'/%')
    or not exists(select 1 from storage.objects where bucket_id='agrocic-soil' and name=p_path)
    or private.soil_file_in_use(p_path) then
    raise exception 'Archivo o parcela no autorizados' using errcode='42501';
  end if;
  if p_date>(now() at time zone 'America/Lima')::date or length(p_source)>180
    or jsonb_typeof(p_fields)<>'array' or jsonb_array_length(p_fields)>200 then
    raise exception 'Revisa la fecha, fuente y mediciones' using errcode='22023';
  end if;
  insert into public.soil_analyses(crop_id,owner_id,created_by,original_path,source,sampled_on,sample_code,
    origin,sample_type,review_status,proposed_parameters)
  values(p_crop,auth.uid(),auth.uid(),p_path,p_source,p_date,'AG-'||left(gen_random_uuid()::text,8),
    'upload','own','pending',p_fields) returning * into saved;
  return saved;
end $$;
revoke all on function public.submit_parcel_analysis(uuid,text,date,text,jsonb) from public,anon;
grant execute on function public.submit_parcel_analysis(uuid,text,date,text,jsonb) to authenticated;

-- A new revision supersedes the recommendation. Only the server writes calculated results.
create table public.coffee_programs (
  analysis_id uuid primary key references public.soil_analyses on delete cascade,
  revision integer not null,
  crop_id uuid not null references public.crops on delete cascade,
  approved_by uuid not null references public.profiles,
  approved_at timestamptz not null default now(),
  settings jsonb not null, program jsonb not null
);
alter table public.coffee_programs enable row level security;
revoke all on public.coffee_programs from public,anon,authenticated;
grant select,insert,update,delete on public.coffee_programs to service_role;
create function private.notify_coffee_program() returns trigger language plpgsql security definer set search_path='' as $program$
begin
  perform private.notify_soil_workspace(coalesce(new.crop_id,old.crop_id),auth.uid(),false);
  return null;
end $program$;
create trigger coffee_program_notice after insert or update or delete on public.coffee_programs
  for each row execute function private.notify_coffee_program();

-- Never schedule an old regional dose over a current validated parcel report.
create or replace function private.current_own_field_plan(p_crop_id uuid,p_method_id uuid)
returns public.agronomic_calculations language sql stable security definer set search_path='' as $$
  select run.* from public.agronomic_calculations run
  join public.crops crop on crop.id=run.crop_id
  join public.agronomic_formula_versions method on method.id=run.formula_version_id
  join public.soil_analyses sample on sample.id::text=run.input_snapshot->'source'->>'id'
  where run.crop_id=p_crop_id and run.formula_version_id=p_method_id and run.status='calculated'
    and run.id=(select latest.id from public.agronomic_calculations latest where latest.crop_id=p_crop_id
      and latest.status='calculated' order by latest.created_at desc,latest.id desc limit 1)
    and crop.archived_at is null and method.crop_type_id=crop.crop_type_id
    and method.status='approved' and method.superseded_at is null
    and method.managed_definition->>'references' is not null
    and (coalesce(jsonb_array_length(method.managed_definition->'stages'),0)=0
      or method.managed_definition->'stages' ? crop.stage)
    and not exists(select 1 from public.soil_analyses own where own.crop_id=p_crop_id
      and own.review_status='validated' and own.sample_type='own' and own.retired_at is null
      and own.sampled_on<=(now() at time zone 'America/Lima')::date
      and own.sampled_on+interval '24 months'>=(now() at time zone 'America/Lima')::date)
    and sample.sampled_on+interval '12 months'>=(now() at time zone 'America/Lima')::date
    and (run.input_snapshot#>>'{source,distance_km}')::numeric between 0 and 10
    and (run.input_snapshot#>>'{source,difference_m}')::numeric between 0 and 100
    and sample.sample_type='reference' and sample.owner_id is null
    and sample.review_status='validated' and sample.reference_authorized_at is not null and sample.retired_at is null
    and sample.revision::text=run.input_snapshot->'source'->>'revision'
    and ((run.input_snapshot->'source'->>'type'='reference')
      or (run.input_snapshot->'source'->>'type'='weak_reference' and
        method.managed_definition#>>'{references,weak_behavior}'='warn_and_calculate'))
    and (current_timestamp at time zone 'America/Lima')::date - sample.sampled_on
      between 0 and (method.managed_definition#>>'{references,max_age_days}')::integer
    and run.input_snapshot->'parcel'=jsonb_build_object('latitude',crop.latitude,'longitude',crop.longitude,
      'altitude_m',crop.soil_altitude_m,'stage',crop.stage)
    and run.plan_revision=(select v.revision from public.plans p
      join lateral (select pv.revision from public.plan_versions pv where pv.plan_id=p.id order by pv.revision desc limit 1) v on true
      where p.crop_id=p_crop_id order by p.updated_at desc,p.id limit 1)
    and not exists(select 1 from public.activities a where a.crop_id=p_crop_id and a.category='fertilization'
      and a.status in ('completed','partial','skipped') and a.created_at>run.created_at)
  order by run.created_at desc,run.id desc limit 1;
$$;

alter table public.profiles add constraint profiles_phone_format
  check (phone is null or phone = '' or (
    phone ~ '^[+]?[0-9 ()-]+$'
    and length(regexp_replace(phone, '[^0-9]', '', 'g')) between 7 and 15
  ));

alter table public.profiles
  drop constraint profiles_phone_format,
  add constraint profiles_phone_format check (phone is null or phone = '' or phone ~ '^[0-9]{9}$');

-- Private provenance for the AgroCIC knowledge bundle; only authorized staff may import.
alter table public.library_entries add column knowledge_import_key text unique
  check (knowledge_import_key is null or knowledge_import_key ~ '^drive-cafe-[a-z0-9_-]{1,100}$');

create table public.knowledge_import_packages (
 id uuid primary key default gen_random_uuid(),
 package_id text not null check (char_length(package_id) between 1 and 100),
 sha256 text not null unique check (sha256 ~ '^[a-f0-9]{64}$'),
 manifest jsonb not null check (jsonb_typeof(manifest)='object' and octet_length(manifest::text)<=1048576),
 counts jsonb not null check (jsonb_typeof(counts)='object'),
 imported_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
alter table public.knowledge_import_packages enable row level security;
revoke all on public.knowledge_import_packages from public,anon,authenticated;
grant select on public.knowledge_import_packages to authenticated;
create policy admin_read_knowledge_imports on public.knowledge_import_packages for select to authenticated using(private.is_admin());

create function public.import_agrocic_knowledge(p_package_id text,p_sha256 text,p_manifest jsonb,p_counts jsonb,p_guides jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  crop_uuid uuid; package_uuid uuid; added integer; total integer;
begin
  if not private.is_admin() then raise exception 'Solo administración puede importar conocimiento.' using errcode='42501'; end if;
  if p_package_id !~ '^[a-z0-9_-]{1,100}$' or p_sha256 !~ '^[a-f0-9]{64}$'
      or jsonb_typeof(p_manifest) is distinct from 'object' or octet_length(p_manifest::text)>1048576
      or jsonb_typeof(p_guides) is distinct from 'array' then
    raise exception 'Paquete inválido.' using errcode='22023';
  end if;
  total:=jsonb_array_length(p_guides);
  if total<1 or total>100 then raise exception 'Cantidad de guías inválida.' using errcode='22023'; end if;
  select id into crop_uuid from public.crop_types where slug='cafe';
  if crop_uuid is null then raise exception 'No existe el cultivo café.' using errcode='22023'; end if;
  insert into public.knowledge_import_packages(package_id,sha256,manifest,counts,imported_by)
    values(p_package_id,p_sha256,p_manifest,p_counts,auth.uid())
    on conflict(sha256) do nothing returning id into package_uuid;
  if package_uuid is null then
    select id into package_uuid from public.knowledge_import_packages where sha256=p_sha256;
    return jsonb_build_object('id',package_uuid,'added',0,'reused',total);
  end if;
  insert into public.library_entries(knowledge_import_key,title,category,crop_type_id,stages,classification,symptoms,sections,body,source,published,reviewed_at)
  select g.import_key,g.title,g.category,crop_uuid,coalesce(g.stages,'{}'),coalesce(g.classification,''),coalesce(g.symptoms,''),coalesce(g.sections,'[]'::jsonb),g.body,g.source,false,null
  from jsonb_to_recordset(p_guides) as g(import_key text,title text,category text,stages text[],classification text,symptoms text,sections jsonb,body text,source text)
  where g.import_key ~ '^drive-cafe-[a-z0-9_-]{1,100}$'
  on conflict(knowledge_import_key) do nothing;
  get diagnostics added=row_count;
  return jsonb_build_object('id',package_uuid,'added',added,'reused',total-added);
end;
$$;
revoke all on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) to authenticated;

-- The dated Drive snapshot is the sole agronomic knowledge authority.
-- Retire unsupported legacy knowledge without deleting crops, reports, completed tasks,
-- soil analyses, plans, historical calculations, course progress, or source files.
create table private.drive_legacy_activation_history (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  snapshot jsonb not null
);
revoke all on private.drive_legacy_activation_history from public,anon,authenticated;
insert into private.drive_legacy_activation_history(snapshot) select jsonb_build_object(
 'library_entries',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.library_entries t where published),
 'rules',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.agronomic_rules t where active),
 'field_rules',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.field_rules t where approved_at is not null and superseded_at is null),
 'pending_tasks',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.tasks t where field_rule_id is not null and status in ('pending','partial') and not field_obsolete),
 'formulas',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.agronomic_formula_versions t where status='approved' and superseded_at is null),
 'courses',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.courses t where published)
);

alter table public.library_entries add column official_drive_package_id uuid references public.knowledge_import_packages(id);
update public.library_entries set published=false where published;
alter table public.library_entries add constraint only_official_drive_guides check (not published or official_drive_package_id is not null);

update public.agronomic_rules set active=false where active;
alter table public.agronomic_rules add constraint legacy_agronomic_rules_disabled check (not active);
update public.field_rules set superseded_at=now() where approved_at is not null and superseded_at is null;
alter table public.field_rules add constraint legacy_field_rules_disabled check (approved_at is null or superseded_at is not null);
update public.tasks set field_obsolete=true where field_rule_id is not null and status in ('pending','partial') and not field_obsolete;
update public.agronomic_formula_versions set superseded_at=now() where status='approved' and superseded_at is null;
alter table public.agronomic_formula_versions add constraint legacy_formulas_disabled check (status<>'approved' or superseded_at is not null);
alter table public.coffee_programs add column retired_at timestamptz not null default now();
-- Previous educational catalog was not sourced from Drive. Keep progress and content private.
update public.courses set published=false where published;
alter table public.courses add constraint legacy_courses_disabled check (not published);

-- Keep text and images separate: approved text may be published by the official import;
-- images retain the separate rights-confirmation flow. New versions require a new verified snapshot.
create function private.protect_official_guide() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.official_drive_package_id is not null and
   (new.official_drive_package_id,new.knowledge_import_key,new.title,new.category,new.classification,new.crop_type_id,new.stages,new.symptoms,new.sections,new.body,new.source)
   is distinct from
   (old.official_drive_package_id,old.knowledge_import_key,old.title,old.category,old.classification,old.crop_type_id,old.stages,old.symptoms,old.sections,old.body,old.source)
 then raise exception 'La ficha oficial se cambia únicamente desde una nueva versión verificada de Drive.' using errcode='22023'; end if;
 if new.official_drive_package_id is not null and not exists(
   select 1 from public.knowledge_import_packages where id=new.official_drive_package_id and sha256='808554b83977e9373670366c39452530a2ceb08bc747986285d06f9f95851dcf')
 then raise exception 'Paquete oficial de Drive requerido.' using errcode='22023'; end if;
 return new;
end $$;
create trigger protect_official_guide before insert or update on public.library_entries for each row execute function private.protect_official_guide();

create or replace function public.import_agrocic_knowledge(p_package_id text,p_sha256 text,p_manifest jsonb,p_counts jsonb,p_guides jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  crop_uuid uuid; package_uuid uuid; added integer; total integer;
begin
  if not private.is_admin() then raise exception 'Solo administración puede importar conocimiento.' using errcode='42501'; end if;
  if p_package_id <> 'agrocic-cafe-knowledge-draft' or p_sha256 <> '808554b83977e9373670366c39452530a2ceb08bc747986285d06f9f95851dcf'
      or jsonb_typeof(p_manifest) is distinct from 'object' or octet_length(p_manifest::text)>1048576
      or jsonb_typeof(p_guides) is distinct from 'array' then
    raise exception 'Paquete inválido.' using errcode='22023';
  end if;
  total:=jsonb_array_length(p_guides);
  if total<1 or total>100 then raise exception 'Cantidad de guías inválida.' using errcode='22023'; end if;
  select id into crop_uuid from public.crop_types where slug='cafe';
  if crop_uuid is null then raise exception 'No existe el cultivo café.' using errcode='22023'; end if;
  insert into public.knowledge_import_packages(package_id,sha256,manifest,counts,imported_by)
    values(p_package_id,p_sha256,p_manifest,p_counts,auth.uid())
    on conflict(sha256) do nothing returning id into package_uuid;
  if package_uuid is null then
    select id into package_uuid from public.knowledge_import_packages where sha256=p_sha256;
  end if;
  insert into public.library_entries(knowledge_import_key,title,category,crop_type_id,stages,classification,symptoms,sections,body,source,published,reviewed_at,official_drive_package_id)
  select g.import_key,g.title,g.category,crop_uuid,coalesce(g.stages,'{}'),coalesce(g.classification,''),coalesce(g.symptoms,''),coalesce(g.sections,'[]'::jsonb),g.body,g.source,coalesce(g.published,false),case when g.published then now() else null end,package_uuid
  from jsonb_to_recordset(p_guides) as g(import_key text,title text,category text,stages text[],classification text,symptoms text,sections jsonb,body text,source text,published boolean)
  where g.import_key in ('drive-cafe-mal_rosado','drive-cafe-ojo_de_gallo','drive-cafe-antracnosis','drive-cafe-muerte_descendente','drive-cafe-roya_amarilla','drive-cafe-aranero','drive-cafe-cercospora','drive-cafe-minador_hoja','drive-cafe-pie_negro','drive-cafe-mal_hilachas','drive-cafe-fumagina','drive-cafe-queresas')
  on conflict(knowledge_import_key) do update set
    title=excluded.title,category=excluded.category,crop_type_id=excluded.crop_type_id,stages=excluded.stages,classification=excluded.classification,
    symptoms=excluded.symptoms,sections=excluded.sections,body=excluded.body,source=excluded.source,published=excluded.published,
    reviewed_at=excluded.reviewed_at,official_drive_package_id=excluded.official_drive_package_id,image_path=null,image=null,gallery_paths='{}'
    where public.library_entries.official_drive_package_id is null;
  get diagnostics added=row_count;
  return jsonb_build_object('id',package_uuid,'added',added,'reused',total-added);
end;
$$;
revoke all on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.import_agrocic_knowledge(text,text,jsonb,jsonb,jsonb) to authenticated;

-- Original agronomic assets stay private in the AgroCIC Supabase project.
insert into storage.buckets(id,name,public,file_size_limit)
 values('agrocic-drive-originals','agrocic-drive-originals',false,52428800)
 on conflict(id) do nothing;
do $$ begin
 if not exists(select 1 from storage.buckets where id='agrocic-drive-originals' and public=false)
 then raise exception 'The official Drive bucket must remain private'; end if;
end $$;
create table public.official_drive_assets (
 relative_path text primary key check(length(relative_path) between 1 and 500 and relative_path !~ '(^|/)\.\.(/|$)'),
 package_id uuid not null references public.knowledge_import_packages(id),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 filename text not null,
 folder text not null,
 size bigint not null check(size between 1 and 52428800),
 mime_type text not null,
 eligible_soil boolean not null default false,
 source_file_id text,
 guide_key text check(guide_key is null or guide_key ~ '^drive-cafe-[a-z0-9_-]{1,100}$'),
 phenological_stage text,
 created_at timestamptz not null default now(),
 unique(guide_key,source_file_id)
);
alter table public.official_drive_assets enable row level security;
revoke all on public.official_drive_assets from public,anon,authenticated;
grant select on public.official_drive_assets to authenticated,service_role;
create policy admin_read_official_drive_assets on public.official_drive_assets
 for select to authenticated using(private.is_admin());
create policy admin_read_official_drive_objects on storage.objects
 for select to authenticated using(bucket_id='agrocic-drive-originals' and private.is_admin()
   and exists(select 1 from public.official_drive_assets a where 'official-drive-objects/'||a.sha256=name));


-- Premium agronomic assistance, separate from automatic plan calculation and soil review.
create table public.agronomist_requests (
 id uuid primary key default gen_random_uuid(),
 crop_id uuid not null,
 owner_id uuid not null,
 agronomist_id uuid references public.profiles(id) on delete set null,
 status text not null default 'pending' check(status in ('pending','assigned','resolved')),
 message text not null check(char_length(trim(message)) between 1 and 2000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 resolved_at timestamptz,
 foreign key(crop_id,owner_id) references public.crops(id,owner_id) on delete cascade
);
create unique index one_open_agronomist_request_per_crop on public.agronomist_requests(crop_id) where status in ('pending','assigned');
create index agronomist_request_assignee on public.agronomist_requests(agronomist_id,status);
alter table public.agronomist_requests enable row level security;
revoke all on public.agronomist_requests from public,anon,authenticated;
-- Access is exclusively via the authenticated scoped RPCs below.

create function public.list_agronomist_requests(p_crop uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r)||jsonb_build_object('crop_name',c.name,'owner_name',o.full_name,'agronomist_name',a.full_name) order by r.created_at desc),'[]'::jsonb)
 from public.agronomist_requests r join public.crops c on c.id=r.crop_id join public.profiles o on o.id=r.owner_id
 left join public.profiles a on a.id=r.agronomist_id
 where (p_crop is null or r.crop_id=p_crop) and c.archived_at is null and exists(
  select 1 from public.profiles actor where actor.id=auth.uid() and actor.account_status='active' and (
   actor.role='admin' or r.owner_id=actor.id or (actor.role='agronomist' and r.agronomist_id=actor.id and exists(
    select 1 from public.assignments x where x.crop_id=r.crop_id and x.agronomist_id=actor.id))));
$$;

create function public.request_agronomist(p_crop uuid,p_message text default null) returns public.agronomist_requests
language plpgsql security definer set search_path='' as $$
declare saved public.agronomist_requests; target_crop public.crops; assignee uuid; message_text text;
begin
 if not private.is_premium_farmer() or not private.owns_crop(p_crop) then
  raise exception 'La asistencia agronomica requiere una cuenta Premium activa y una parcela propia.' using errcode='42501';
 end if;
 select * into target_crop from public.crops where id=p_crop and owner_id=auth.uid() and archived_at is null for update;
 if not found then raise exception 'Parcela no disponible.' using errcode='42501'; end if;
 select * into saved from public.agronomist_requests where crop_id=p_crop and status in ('pending','assigned');
 if found then return saved; end if;
 message_text=coalesce(nullif(trim(p_message),''),'Solicito asistencia de un agronomo para mi parcela.');
 if char_length(message_text)>2000 then raise exception 'Mensaje demasiado largo.' using errcode='22023'; end if;
 select x.agronomist_id into assignee from public.assignments x join public.profiles p on p.id=x.agronomist_id
 where x.crop_id=p_crop and p.role='agronomist' and p.account_status='active' order by x.created_at,x.id limit 1;
 insert into public.agronomist_requests(crop_id,owner_id,agronomist_id,status,message)
 values(p_crop,auth.uid(),assignee,case when assignee is null then 'pending' else 'assigned' end,message_text) returning * into saved;
 insert into public.case_messages(crop_id,author_id,body) values(p_crop,auth.uid(),message_text);
 insert into public.notifications(user_id,title,body,target_type,target_id)
 select id,'Solicitud de asistencia agronomica','Hay una nueva solicitud Premium en el panel de soporte.','agronomist_request',saved.id
 from public.profiles where account_status='active' and (role='admin' or id=assignee);
 return saved;
end $$;

create function public.list_support_agronomists() returns jsonb
language sql stable security definer set search_path='' as $$
 select case when private.is_admin() then coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name) order by p.full_name,p.id),'[]'::jsonb) else '[]'::jsonb end
 from public.profiles p where p.role='agronomist' and p.account_status='active';
$$;

create function public.assign_agronomist_request(p_id uuid,p_agronomist uuid) returns public.agronomist_requests
language plpgsql security definer set search_path='' as $$
declare saved public.agronomist_requests; previous uuid;
begin
 if not private.is_admin() or not exists(select 1 from public.profiles where id=p_agronomist and role='agronomist' and account_status='active') then
  raise exception 'Asignacion no autorizada.' using errcode='42501'; end if;
 select r.* into saved from public.agronomist_requests r join public.crops c on c.id=r.crop_id
 where r.id=p_id and r.status in ('pending','assigned') and c.archived_at is null for update of r;
 if not found then raise exception 'Solicitud no disponible.' using errcode='P0002'; end if;
 previous=saved.agronomist_id;
 insert into public.assignments(crop_id,agronomist_id) values(saved.crop_id,p_agronomist) on conflict(crop_id,agronomist_id) do nothing;
 if previous=p_agronomist and saved.status='assigned' then return saved; end if;
 update public.agronomist_requests set agronomist_id=p_agronomist,status='assigned',updated_at=now() where id=p_id returning * into saved;
 insert into public.notifications(user_id,title,body,target_type,target_id) values
 (p_agronomist,'Nueva solicitud asignada','Tienes una solicitud Premium para atender en el panel de soporte.','agronomist_request',saved.id),
 (saved.owner_id,'Agronomo asignado','Ya tienes una persona asignada para atender tu solicitud.','agronomist_request',saved.id);
 return saved;
end $$;

create function public.resolve_agronomist_request(p_id uuid) returns public.agronomist_requests
language plpgsql security definer set search_path='' as $$
declare saved public.agronomist_requests;
begin
 select * into saved from public.agronomist_requests where id=p_id for update;
 if not found then raise exception 'Solicitud no disponible.' using errcode='P0002'; end if;
 if not (private.is_admin() or (saved.agronomist_id=auth.uid() and exists(select 1 from public.profiles p join public.assignments a on a.agronomist_id=p.id where p.id=auth.uid() and p.role='agronomist' and p.account_status='active' and a.crop_id=saved.crop_id))) then
  raise exception 'Atencion no autorizada.' using errcode='42501'; end if;
 if saved.status='resolved' then return saved; end if;
 update public.agronomist_requests set status='resolved',resolved_at=now(),updated_at=now() where id=p_id returning * into saved;
 insert into public.notifications(user_id,title,body,target_type,target_id) values(saved.owner_id,'Solicitud atendida','Consulta las respuestas del equipo agronomico en Aplicar.','agronomist_request',saved.id);
 return saved;
end $$;

revoke all on function public.list_agronomist_requests(uuid),public.request_agronomist(uuid,text),public.list_support_agronomists(),public.assign_agronomist_request(uuid,uuid),public.resolve_agronomist_request(uuid) from public,anon;
grant execute on function public.list_agronomist_requests(uuid),public.request_agronomist(uuid,text),public.list_support_agronomists(),public.assign_agronomist_request(uuid,uuid),public.resolve_agronomist_request(uuid) to authenticated;

-- Idempotent retries for the same pending farmer upload. Distinct updated documents retain history.
create function public.submit_parcel_analysis_once(p_crop uuid,p_path text,p_date date,p_source text,p_fields jsonb,p_digest text)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
 if not private.owns_crop(p_crop) or p_digest !~ '^[0-9a-f]{64}$' then
  raise exception 'Archivo o parcela no autorizados.' using errcode='42501'; end if;
 perform 1 from public.crops where id=p_crop and owner_id=auth.uid() and archived_at is null for update;
 if not found then raise exception 'Parcela no disponible.' using errcode='42501'; end if;
 select * into saved from public.soil_analyses where crop_id=p_crop and owner_id=auth.uid() and origin='upload' and sample_type='own' and review_status='pending' and retired_at is null and source_sha256=p_digest order by created_at desc limit 1;
 if found then return saved; end if;
 saved=public.submit_parcel_analysis(p_crop,p_path,p_date,p_source,p_fields);
 update public.soil_analyses set source_sha256=p_digest where id=saved.id returning * into saved;
 return saved;
end $$;
revoke all on function public.submit_parcel_analysis_once(uuid,text,date,text,jsonb,text) from public,anon;
grant execute on function public.submit_parcel_analysis_once(uuid,text,date,text,jsonb,text) to authenticated;


-- Convert outstanding legacy plan review requests to saved inputs.
-- The existing plan snapshot trigger preserves the change; sections, notes, soil and prior reviews stay intact.
with pending as (
 select p.id,p.status from public.plans p join public.crops c on c.id=p.crop_id
 where p.status='review_requested' and c.archived_at is null
), changed as (
 update public.plans p set status='draft' from pending where p.id=pending.id returning p.id,p.crop_id
)
insert into public.audit_log(actor_id,action,entity_id,details)
select null,'plan.automatic_evaluation_enabled',id,jsonb_build_object('crop_id',crop_id,'from','review_requested','to','draft') from changed;

-- Prevent old clients from reintroducing manual plan reviews. Existing reviewed history is not modified.
create or replace function public.request_plan_review(p_plan_id uuid) returns public.plans
language plpgsql security definer set search_path='' as $$
declare p public.plans;
begin
 select * into p from public.plans where id=p_plan_id and owner_id=auth.uid();
 if not found or not private.owns_crop(p.crop_id) then raise exception 'Plan no autorizado' using errcode='42501'; end if;
 raise exception 'El plan se evalua automaticamente; consulta la recomendacion.' using errcode='23514';
end $$;

-- RESPUESTA 1-3.docx, 28/12/2026: date is not required for official regional references.
-- Only the verified ownerless official sources qualify. No source records or authorizations are modified.
create or replace function public.review_soil_sample(p_id uuid,p_revision int,p_fields jsonb,p_notes text,p_action text)
returns public.soil_analyses language plpgsql security definer set search_path='' as $$
declare saved public.soil_analyses;
begin
  select * into saved from public.soil_analyses where id=p_id for update;
  if not found or not private.can_manage_soil(saved.crop_id,saved.created_by) then raise exception 'Muestra no autorizada' using errcode='42501'; end if;
  if saved.revision<>p_revision then raise exception 'La muestra cambió. Vuelve a consultarla.' using errcode='40001'; end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Indica la justificación' using errcode='22023'; end if;
  if p_action='validate' then
    if not exists(select 1 from jsonb_array_elements(p_fields) f where jsonb_typeof(f->'value')='number'
      and coalesce(f->>'kind','reported')<>'interpretation') or exists(select 1 from jsonb_array_elements(p_fields) f
      where nullif(trim(f->>'label'),'') is null or nullif(trim(f->>'unit'),'') is null or nullif(trim(f->>'table'),'') is null
      or coalesce(jsonb_typeof(f->'value'),'null') not in ('number','string','null')) then
      raise exception 'Registra resultados numéricos con unidad y origen de la tabla' using errcode='22023';
    end if;
    update public.soil_analyses set review_status='validated',validated_parameters=p_fields,validated_by=auth.uid(),validated_at=now(),
      review_notes=p_notes,reference_authorized_at=null,reference_authorized_by=null where id=p_id returning * into saved;
  elsif p_action='enable' then
    if saved.sample_type<>'reference' or saved.review_status<>'validated' or saved.latitude is null or saved.longitude is null or saved.altitude_m is null
      or (saved.sampled_on is null and not (saved.owner_id is null and saved.crop_id is null and coalesce(saved.source_sha256,'') in ('059a50e05a54cddd32effe2c726118efe507c14af0a84fe3be167efb693b0cd6', '11a16f80f4a76421186f615f0f40e9398524ea664fabfc0004c1ea61a7e07e00', '177217c29e53016eb9bcdb336842f6b7339c197a45150bac5372479ed4521752', '17b8bfb0bd3f125c3a459401e209562fdb677bb798b4beaaf679b36be438ab89', '2ced71dff0e22152e1deb920810e8f16feef482061e3f33b789bc31e2dd8386b', '364dd9ecb1350406c72e630b429fd54bc59c450b5fa3a898cd11b5da3314b343', '3883a01861ad741fd404e794138b21792ecbf235a211bb0b52268b5c1d5e0655', '3f6ebdc4c0de28b689bfd945c3cd10495ee3edaf84052405c2143db09aefec7c', '47a0a650c576aee896cf1d95e7ce523bc906ebc8bcb5c8cb70eea9fda2b172cb', '592628e4802ae07c4a12cff54c8110d6e92ff5845cb331672dc0d892222e76b8', '809daa701c431f53c7fbfe484d17e4e78c5f95c313bfc5cd29b9d4e5e4f6a08f', '90dffe3be376ba362e1a43574535b1710aa6a36f08e8abbd5b3553bca8f52956', '9895f451502e99a8093a3bf0a5949fbaab2dc56574b81a7028d6b596f702498f', '9d470558e662beb0da9f1f8ee1a73c6b48f38cfcc4e37a2bd18003173af9cc6d', 'a0cac69918a88df9cea7c019e3be71c94691b5f99275d4d9d51667f8fe5839a6', 'a4458d6116289eea22aef86a91389052b72774d8a2f81ad019b41c04c2aa8438', 'a8d5dad28a6d66db10b69aff009d59502919ce65db66f5fc9a0774fb0621d506', 'b825af941c30120be31bee3c021ef32ec16c93f1898bf48c5aa1b6d97a26c8f3', 'ba0863f88146fa5e2d2590ffb801d3abb798c98fbbeeb15ad7f1faa6620dfaba', 'd788e472a6bdce4005b76ea04bd43af46e01b9628e5604271b4cd6522a2125e9', 'ee373c6f9bc320e86740275593f2d61a1cae15b91336e319b2537d794510a9db', 'f5cf10f131b8b7fcc12cde3f9c340ce99ed0043a26fce70206703eb8800e2ff9', 'f9f06f707fa7a6b6866839ee0e77a76f8429c270d0c030243860c7fabe3f96c5'))) or (saved.owner_id is not null and saved.reference_consent_at is null) then
      raise exception 'Para habilitar la referencia verifica revisión, coordenadas, altitud, consentimiento si corresponde y fecha cuando no provenga de una fuente oficial sin propietario' using errcode='22023';
    end if;
    update public.soil_analyses set reference_authorized_at=now(),reference_authorized_by=auth.uid(),retired_at=null,
      review_notes=p_notes where id=p_id returning * into saved;
  elsif p_action='retire' then
    update public.soil_analyses set retired_at=now(),review_notes=p_notes where id=p_id returning * into saved;
  else raise exception 'Acción de revisión inválida' using errcode='22023';
  end if;
  return saved;
end $$;

commit;
