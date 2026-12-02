
create table if not exists public.project_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  accent text not null default 'teal' check (accent in ('teal', 'gold', 'violet', 'rose')),
  quiet_start smallint not null default 22 check (quiet_start between 0 and 23),
  quiet_end smallint not null default 7 check (quiet_end between 0 and 23),
  digest_email boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.project_prefs enable row level security;
drop policy if exists project_prefs_own on public.project_prefs;
create policy project_prefs_own on public.project_prefs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on table public.project_prefs from anon, public;
grant select, insert, update, delete on public.project_prefs to authenticated;

