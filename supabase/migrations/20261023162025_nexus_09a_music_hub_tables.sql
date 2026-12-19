create table if not exists public.artist_pages (
  id          uuid primary key default gen_random_uuid(),
  spotify_id  text unique,
  handle      text not null unique check (handle ~ '^[a-z0-9_.]{2,32}$'),
  name        text not null check (char_length(name) between 1 and 80),
  image_url   text check (char_length(image_url) <= 600),
  bio         text check (char_length(bio) <= 500),
  owner_id    uuid references public.profiles (id) on delete set null,
  verified    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists artist_pages_owner_idx on public.artist_pages (owner_id);

create table if not exists public.artist_claims (
  id               uuid primary key default gen_random_uuid(),
  spotify_id       text not null,
  artist_name      text not null check (char_length(artist_name) between 1 and 80),
  artist_image     text check (char_length(artist_image) <= 600),
  requested_handle text not null check (requested_handle ~ '^[a-z0-9_.]{2,32}$'),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  proof            text check (char_length(proof) <= 1000),
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by      uuid references public.profiles (id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists artist_claims_user_idx on public.artist_claims (user_id);
create index if not exists artist_claims_reviewer_idx on public.artist_claims (reviewed_by);
create index if not exists artist_claims_status_idx on public.artist_claims (status, created_at desc);

create table if not exists public.artist_posts (
  id          uuid primary key default gen_random_uuid(),
  page_id     uuid not null references public.artist_pages (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  content     text not null default '' check (char_length(content) <= 4000),
  media_url   text check (char_length(media_url) <= 600),
  media_type  text check (char_length(media_type) <= 100),
  link_url    text check (char_length(link_url) <= 600),
  deleted_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists artist_posts_page_idx on public.artist_posts (page_id, created_at desc);
create index if not exists artist_posts_author_idx on public.artist_posts (author_id);

create table if not exists public.artist_post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.artist_posts (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  content     text not null check (char_length(content) between 1 and 2000),
  deleted_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists artist_comments_post_idx on public.artist_post_comments (post_id, created_at);
create index if not exists artist_comments_author_idx on public.artist_post_comments (author_id);

create table if not exists public.artist_watch (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  spotify_id  text not null,
  name        text not null check (char_length(name) <= 120),
  image_url   text check (char_length(image_url) <= 600),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (user_id, spotify_id)
);

alter table public.spaces add column if not exists music_enabled boolean not null default true;

create table if not exists public.space_tracks (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references public.spaces (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  artist      text check (char_length(artist) <= 200),
  url         text not null check (char_length(url) <= 600),
  kind        text not null default 'upload' check (kind in ('upload', 'spotify')),
  duration    real,
  added_by    uuid references public.profiles (id) on delete set null,
  removed_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists space_tracks_space_idx on public.space_tracks (space_id, created_at);
create index if not exists space_tracks_added_idx on public.space_tracks (added_by);

create table if not exists public.space_player (
  space_id    uuid primary key references public.spaces (id) on delete cascade,
  track_id    uuid references public.space_tracks (id) on delete set null,
  is_playing  boolean not null default false,
  position    real not null default 0,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);
create index if not exists space_player_track_idx on public.space_player (track_id);
create index if not exists space_player_by_idx on public.space_player (updated_by);

create table if not exists public.vault_config (
  id         int primary key check (id = 1),
  pass_hash  text not null,
  updated_at timestamptz not null default now()
);

alter table public.artist_pages enable row level security;
alter table public.artist_claims enable row level security;
alter table public.artist_posts enable row level security;
alter table public.artist_post_comments enable row level security;
alter table public.artist_watch enable row level security;
alter table public.space_tracks enable row level security;
alter table public.space_player enable row level security;
alter table public.vault_config enable row level security;
