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
