
create table if not exists public.project_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (action in ('prefs', 'bookmark', 'status', 'reply', 'label', 'later', 'mute', 'report')),
  detail text not null default '' check (char_length(detail) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists project_audit_user_idx on public.project_audit (user_id, created_at desc);

alter table public.project_audit enable row level security;
drop policy if exists project_audit_own on public.project_audit;
create policy project_audit_own on public.project_audit
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on table public.project_audit from anon, public;
grant select, insert, update, delete on public.project_audit to authenticated;

