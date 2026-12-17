create table if not exists public.takedown_notices (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  platform      text not null check (platform in ('spotify','apple')),
  status        text not null default 'draft' check (status in ('draft','sent','resolved','rejected')),
  work_title    text not null check (char_length(work_title) between 1 and 300),
  work_artist   text check (char_length(work_artist) <= 300),
  isrc          text check (isrc is null or isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  upc           text check (upc is null or upc ~ '^[0-9]{8,14}$'),
  original_url  text check (char_length(original_url) <= 1000),
  infringing    text[] not null default '{}' check (cardinality(infringing) between 1 and 50),
  description   text not null check (char_length(description) between 10 and 5000),
  contact       jsonb not null default '{}'::jsonb,
  signature     text not null check (char_length(signature) between 2 and 200),
  shield_work   uuid references public.shield_works (id) on delete set null,
  note          text check (char_length(note) <= 2000),
  sent_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists takedown_owner_idx on public.takedown_notices (owner_id, created_at desc);
create index if not exists takedown_work_idx on public.takedown_notices (shield_work);
alter table public.takedown_notices enable row level security;
create policy "takedowns read" on public.takedown_notices for select to authenticated
  using (owner_id = (select auth.uid()) or public.my_rank() >= 3);
create policy "takedowns insert" on public.takedown_notices for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_banned());
create policy "takedowns update" on public.takedown_notices for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "takedowns remove" on public.takedown_notices for delete to authenticated
  using (owner_id = (select auth.uid()));
grant select, insert, update, delete on public.takedown_notices to authenticated;
