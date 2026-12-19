-- Tesla Fleet API tokens. The browser talks to our API; this row is readable only by its owner.

create table if not exists public.tesla_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  scope text not null default '',
  region text not null check (region in ('na', 'eu', 'cn')),
  updated_at timestamptz not null default now()
);

alter table public.tesla_accounts enable row level security;

revoke all on public.tesla_accounts from public, anon;
grant select, insert, update, delete on public.tesla_accounts to authenticated;

drop policy if exists tesla_accounts_select on public.tesla_accounts;
drop policy if exists tesla_accounts_insert on public.tesla_accounts;
drop policy if exists tesla_accounts_update on public.tesla_accounts;
drop policy if exists tesla_accounts_delete on public.tesla_accounts;

create policy tesla_accounts_select on public.tesla_accounts
  for select to authenticated using (user_id = (select auth.uid()));
create policy tesla_accounts_insert on public.tesla_accounts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy tesla_accounts_update on public.tesla_accounts
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tesla_accounts_delete on public.tesla_accounts
  for delete to authenticated using (user_id = (select auth.uid()));
