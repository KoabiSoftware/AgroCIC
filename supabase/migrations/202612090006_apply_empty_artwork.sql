update public.landing_settings
set images='{"empty_apply":"apply-care.webp"}'::jsonb || images
where id;
