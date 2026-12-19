-- Walk XP, coins, and the owned outfit. Not applied by this change.
-- The character still saves on the phone and earns XP from real walking until this exists.

create table if not exists public.wump_walker (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  xp integer not null default 0 check (xp >= 0 and xp <= 10000000),
  coins integer not null default 0 check (coins >= 0 and coins <= 10000000),
  outfit text not null default 'plain' check (outfit in ('plain', 'cyan', 'magenta', 'gold')),
  updated_at timestamptz not null default now()
);

alter table public.wump_walker enable row level security;
alter table public.wump_walker force row level security;

drop policy if exists wump_walker_own on public.wump_walker;
create policy wump_walker_own on public.wump_walker
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.wump_walker from public, anon;
grant select, insert, update on table public.wump_walker to authenticated;

comment on table public.wump_walker is
  'XP and coins from real walking steps. Rank titles are derived from xp and are not account roles.';
