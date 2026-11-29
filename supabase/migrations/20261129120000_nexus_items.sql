-- Nexus Phone Link: items & accessories (AirPods, keys, bag, any device) with a last-known place.
-- Additive. Only the account owner can see or change their rows.

create table if not exists public.nexus_items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40),
  kind         text not null default 'other' check (kind in (
    'airpods', 'earbuds', 'headphones', 'watch', 'keys', 'wallet', 'bag', 'bike', 'car',
    'laptop', 'tablet', 'phone', 'camera', 'tag', 'other'
  )),
  note         text check (note is null or char_length(note) <= 200),
  linked_device_id text check (linked_device_id is null or char_length(linked_device_id) between 8 and 64),
  lat          double precision check (lat is null or lat between -90 and 90),
  lng          double precision check (lng is null or lng between -180 and 180),
  accuracy_m   real check (accuracy_m is null or accuracy_m >= 0),
  place        text check (place is null or char_length(place) <= 160),
  seen_at      timestamptz,
  seen_by      text check (seen_by is null or char_length(seen_by) <= 40),
  battery_l    smallint check (battery_l is null or battery_l between 0 and 100),
  battery_r    smallint check (battery_r is null or battery_r between 0 and 100),
  battery_c    smallint check (battery_c is null or battery_c between 0 and 100),
  battery_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists nexus_items_user_idx on public.nexus_items (user_id, created_at desc);

alter table public.nexus_items enable row level security;

drop policy if exists nexus_items_own on public.nexus_items;
create policy nexus_items_own on public.nexus_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

do $$
begin
  alter publication supabase_realtime add table public.nexus_items;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
