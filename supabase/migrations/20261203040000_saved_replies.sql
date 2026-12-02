
create table if not exists public.saved_replies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists saved_replies_user_idx on public.saved_replies (user_id, created_at desc);

alter table public.saved_replies enable row level security;
drop policy if exists saved_replies_own on public.saved_replies;
create policy saved_replies_own on public.saved_replies
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on table public.saved_replies from anon, public;
grant select, insert, update, delete on public.saved_replies to authenticated;

