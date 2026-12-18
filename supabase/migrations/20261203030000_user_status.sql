
create table if not exists public.user_status (
  user_id uuid primary key references auth.users (id) on delete cascade,
  emoji text not null default '' check (char_length(emoji) <= 8),
  text text not null default '' check (char_length(text) <= 80),
  clear_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.user_status enable row level security;
drop policy if exists user_status_read on public.user_status;
drop policy if exists user_status_insert on public.user_status;
drop policy if exists user_status_update on public.user_status;
drop policy if exists user_status_delete on public.user_status;
drop policy if exists user_status_read on public.user_status;
create policy user_status_read on public.user_status for select to authenticated using (true);
drop policy if exists user_status_insert on public.user_status;
create policy user_status_insert on public.user_status for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists user_status_update on public.user_status;
create policy user_status_update on public.user_status for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists user_status_delete on public.user_status;
create policy user_status_delete on public.user_status for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on table public.user_status from anon, public;
grant select, insert, update, delete on public.user_status to authenticated;
