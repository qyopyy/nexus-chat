-- Allow a TestFlight public link for the Apple TV app.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.testflight_links'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%app%'
  loop
    execute format('alter table public.testflight_links drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.testflight_links
  add constraint testflight_links_app_check
  check (app in ('nexus', 'wump', 'browser', 'link', 'tv'));

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.testflight_signups'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%nexus%'
  loop
    execute format('alter table public.testflight_signups drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.testflight_signups
  add constraint testflight_signups_app_check
  check (app in ('nexus', 'wump', 'browser', 'link', 'tv'));
