create table public.parcel_weather_readings (
  location text primary key,
  reading jsonb not null
);

alter table public.parcel_weather_readings enable row level security;
revoke all on public.parcel_weather_readings from public, anon, authenticated;
grant select, insert, update on public.parcel_weather_readings to service_role;
