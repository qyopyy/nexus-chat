
create table if not exists public.link_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https://' and char_length(url) <= 2000),
  reason text not null check (char_length(btrim(reason)) between 1 and 280),
  created_at timestamptz not null default now()
);
create index if not exists link_reports_user_idx on public.link_reports (user_id, created_at desc);

alter table public.link_reports enable row level security;
drop policy if exists link_reports_own on public.link_reports;
create policy link_reports_own on public.link_reports
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on table public.link_reports from anon, public;
grant select, insert, update, delete on public.link_reports to authenticated;

