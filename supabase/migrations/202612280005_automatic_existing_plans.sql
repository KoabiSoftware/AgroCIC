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
