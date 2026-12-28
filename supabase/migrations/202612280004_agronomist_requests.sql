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
