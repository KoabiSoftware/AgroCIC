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
commit;
