-- Optional, expiring share of one item's place. Not applied to the live database.
-- The viewer never reads nexus_items directly. A function returns only the place fields
-- while the share is active. This is not Apple Find My or iCloud.

create table if not exists public.nexus_item_shares (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.nexus_items (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now(),
  constraint nexus_item_shares_not_self check (owner_id <> viewer_id),
  constraint nexus_item_shares_future check (expires_at > created_at)
);

create index if not exists nexus_item_shares_owner_idx on public.nexus_item_shares (owner_id, item_id);
create index if not exists nexus_item_shares_viewer_idx on public.nexus_item_shares (viewer_id) where revoked = false;

alter table public.nexus_item_shares enable row level security;

drop policy if exists nexus_item_shares_owner on public.nexus_item_shares;
create policy nexus_item_shares_owner on public.nexus_item_shares
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.nexus_items i
      where i.id = item_id and i.user_id = (select auth.uid())
    )
  );

drop policy if exists nexus_item_shares_viewer_read on public.nexus_item_shares;
create policy nexus_item_shares_viewer_read on public.nexus_item_shares
  for select to authenticated
  using (viewer_id = (select auth.uid()));

create or replace function public.nexus_shared_item_places()
returns table (
  share_id uuid,
  name text,
  kind text,
  lat double precision,
  lng double precision,
  place text,
  seen_at timestamptz,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, i.name, i.kind, i.lat, i.lng, i.place, i.seen_at, s.expires_at
  from public.nexus_item_shares s
  join public.nexus_items i on i.id = s.item_id and i.user_id = s.owner_id
  where s.viewer_id = (select auth.uid())
    and s.revoked = false
    and s.expires_at > now();
$$;

revoke all on function public.nexus_shared_item_places() from public;
grant execute on function public.nexus_shared_item_places() to authenticated;
