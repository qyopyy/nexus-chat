-- Shield 360 Claim Defense (v1.74.0): claims filed AGAINST a user's own songs.
-- WRITTEN BUT NOT APPLIED — the Claim Defense UI ships device-local
-- (localStorage, "nexus:shield-claims:v1") until Martin approves applying
-- this migration. Applying it is a no-op for the app until the client is
-- switched over; the table is owner-scoped exactly like takedown_notices.

create table if not exists public.shield_claims (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  shield_work   uuid references public.shield_works (id) on delete set null,
  work_title    text not null check (char_length(work_title) between 1 and 300),
  work_artist   text check (char_length(work_artist) <= 300),
  isrc          text check (isrc is null or isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  platform      text not null check (char_length(platform) between 1 and 40),
  platform_label text not null check (char_length(platform_label) between 1 and 80),
  claimant      text not null default '' check (char_length(claimant) <= 300),
  url           text not null default '' check (char_length(url) <= 1000),
  received_at   date not null,
  reason        text not null default '' check (char_length(reason) <= 2000),
  status        text not null default 'new' check (status in ('new','counter_sent','restored','upheld','closed')),
  deadline      date,
  note          text not null default '' check (char_length(note) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists shield_claims_owner_idx on public.shield_claims (owner_id, received_at desc);

alter table public.shield_claims enable row level security;

create policy "shield claims read" on public.shield_claims for select to authenticated
  using (owner_id = (select auth.uid()) or public.my_rank() >= 3);
create policy "shield claims insert" on public.shield_claims for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_banned());
create policy "shield claims update" on public.shield_claims for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "shield claims remove" on public.shield_claims for delete to authenticated
  using (owner_id = (select auth.uid()));

grant select, insert, update, delete on public.shield_claims to authenticated;
