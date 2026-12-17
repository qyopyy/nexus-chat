-- Community bots, space installs, extra system bots
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', b.id, 'authenticated', 'authenticated', b.email, '',
       '{"provider":"bot","providers":["bot"]}'::jsonb,
       jsonb_build_object('username', b.username, 'display_name', b.display_name), now(), now()
from (values
  ('00000000-0000-4000-8000-00000000b004'::uuid, 'funbot@bots.nexus.invalid', 'funbot', 'Fun Bot'),
  ('00000000-0000-4000-8000-00000000b005'::uuid, 'triviabot@bots.nexus.invalid', 'triviabot', 'Trivia Bot'),
  ('00000000-0000-4000-8000-00000000b006'::uuid, 'spotifybot@bots.nexus.invalid', 'spotifybot', 'Spotify Bot')
) as b(id, email, username, display_name)
where not exists (select 1 from auth.users u where u.id = b.id);

update public.profiles set
  is_bot = true,
  avatar_color = case id
    when '00000000-0000-4000-8000-00000000b004' then '#FEE75C'
    when '00000000-0000-4000-8000-00000000b005' then '#57F287'
    when '00000000-0000-4000-8000-00000000b006' then '#1DB954'
    else avatar_color end,
  bio = case id
    when '00000000-0000-4000-8000-00000000b004' then 'Games & vibes: /joke /rps /fact /rate /ship /help'
    when '00000000-0000-4000-8000-00000000b005' then 'Trivia night: /trivia /answer'
    when '00000000-0000-4000-8000-00000000b006' then 'Spotify tracks: /spotify /track /album /artist'
    when '00000000-0000-4000-8000-00000000b003' then 'Music: /isrc /song /upc + Spotify /spotify /track'
    else bio end
where id in (
  '00000000-0000-4000-8000-00000000b003',
  '00000000-0000-4000-8000-00000000b004',
  '00000000-0000-4000-8000-00000000b005',
  '00000000-0000-4000-8000-00000000b006'
);

create table if not exists public.community_bots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null,
  name text not null check (char_length(name) between 2 and 64),
  description text not null default '' check (char_length(description) <= 280),
  avatar_url text,
  color text not null default '#5865F2',
  commands jsonb not null default '[]'::jsonb,
  webhook_token text not null default encode(gen_random_bytes(24), 'hex'),
  public boolean not null default true,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_bots_slug_ok check (slug ~ '^[a-z0-9][a-z0-9_-]{1,30}$'),
  constraint community_bots_slug_unique unique (slug)
);
create index if not exists community_bots_owner_idx on public.community_bots (owner_id);
create index if not exists community_bots_public_idx on public.community_bots (public, created_at desc);

alter table public.community_bots enable row level security;
drop policy if exists "community_bots read" on public.community_bots;
create policy "community_bots read" on public.community_bots for select to authenticated
  using (public = true or owner_id = auth.uid());
drop policy if exists "community_bots insert" on public.community_bots;
create policy "community_bots insert" on public.community_bots for insert to authenticated
  with check (owner_id = auth.uid() and not public.is_banned());
drop policy if exists "community_bots update" on public.community_bots;
create policy "community_bots update" on public.community_bots for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "community_bots delete" on public.community_bots;
create policy "community_bots delete" on public.community_bots for delete to authenticated
  using (owner_id = auth.uid() or public.my_rank() >= 3);

create table if not exists public.space_bot_installs (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  system_key text check (system_key is null or system_key in ('nexus','music','orders','fun','trivia','spotify')),
  community_bot_id uuid references public.community_bots (id) on delete cascade,
  installed_by uuid references public.profiles (id) on delete set null,
  installed_at timestamptz not null default now(),
  constraint space_bot_one_kind check (
    (system_key is not null and community_bot_id is null)
    or (system_key is null and community_bot_id is not null)
  )
);
create unique index if not exists space_bot_installs_sys_uq
  on public.space_bot_installs (space_id, system_key) where system_key is not null;
create unique index if not exists space_bot_installs_com_uq
  on public.space_bot_installs (space_id, community_bot_id) where community_bot_id is not null;
create index if not exists space_bot_installs_space_idx on public.space_bot_installs (space_id);

alter table public.space_bot_installs enable row level security;
drop policy if exists "space_bot_installs read" on public.space_bot_installs;
create policy "space_bot_installs read" on public.space_bot_installs for select to authenticated
  using (exists (select 1 from public.space_members sm where sm.space_id = space_bot_installs.space_id and sm.user_id = auth.uid()));
