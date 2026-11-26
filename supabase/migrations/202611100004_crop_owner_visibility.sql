-- A new owner row must be visible to INSERT ... RETURNING / PostgREST CTEs.
-- The STABLE lookup helper alone uses the statement's pre-insert snapshot.
-- Keep professional access unchanged and never expose another owner's crop.
alter policy crops_read on public.crops
using (owner_id = auth.uid() or private.can_read_crop(id));
