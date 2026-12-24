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
