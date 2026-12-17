-- Optional switches for timed pings and promotional alerts.
-- Not applied by this change. The app stores the same choices on the phone
-- and stops local hourly pings and release alerts immediately.

alter table public.notification_prefs
  add column if not exists hourly_alerts boolean not null default true,
  add column if not exists promos boolean not null default true;

comment on column public.notification_prefs.hourly_alerts is
  'When false, timed nearby and hourly pings stay off.';
comment on column public.notification_prefs.promos is
  'When false, promotional and release alerts stay off.';
