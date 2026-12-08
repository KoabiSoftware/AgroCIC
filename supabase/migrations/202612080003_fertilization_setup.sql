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
