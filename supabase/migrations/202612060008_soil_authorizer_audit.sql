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
