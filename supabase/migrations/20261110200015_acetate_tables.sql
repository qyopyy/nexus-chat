insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'acetate',
  'acetate',
  false,
  1073741824,
  array[
    'audio/mpeg','audio/mp3','audio/mp4','audio/aac','audio/wav','audio/x-wav','audio/wave','audio/flac','audio/x-flac',
    'audio/ogg','audio/webm','audio/opus',
    'image/jpeg','image/png','image/webp'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 1073741824,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.acetate_projects (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  kind          text not null default 'project' check (kind in ('project','album','playlist')),
  title         text not null default 'Untitled cut' check (char_length(title) between 1 and 140),
  note          text check (note is null or char_length(note) <= 2000),
  artwork_path  text check (artwork_path is null or char_length(artwork_path) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists acetate_projects_owner_idx on public.acetate_projects (owner_id, updated_at desc);

create table if not exists public.acetate_tracks (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 200),
  note          text check (note is null or char_length(note) <= 2000),
  artwork_path  text check (artwork_path is null or char_length(artwork_path) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists acetate_tracks_owner_idx on public.acetate_tracks (owner_id, updated_at desc);

create table if not exists public.acetate_memberships (
  project_id    uuid not null references public.acetate_projects (id) on delete cascade,
  track_id      uuid not null references public.acetate_tracks (id) on delete cascade,
  position      int not null default 1 check (position between 1 and 5000),
  created_at    timestamptz not null default now(),
  primary key (project_id, track_id)
);
create index if not exists acetate_memberships_track_idx on public.acetate_memberships (track_id);

create table if not exists public.acetate_versions (
  id            uuid primary key default gen_random_uuid(),
  track_id      uuid not null references public.acetate_tracks (id) on delete cascade,
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  label         text check (label is null or char_length(label) <= 80),
  version       int not null check (version between 1 and 10000),
  path          text not null check (char_length(path) between 8 and 500),
  mime          text check (mime is null or char_length(mime) <= 120),
  bytes         bigint not null check (bytes > 0),
  duration      real check (duration is null or (duration >= 0 and duration < 86400)),
  peaks         jsonb,
  created_at    timestamptz not null default now(),
  unique (track_id, version),
  unique (path)
);
create index if not exists acetate_versions_track_idx on public.acetate_versions (track_id, version desc);

create table if not exists public.acetate_comments (
  id            uuid primary key default gen_random_uuid(),
  track_id      uuid not null references public.acetate_tracks (id) on delete cascade,
  version_id    uuid references public.acetate_versions (id) on delete set null,
  share_id      uuid,
  author_id     uuid references public.profiles (id) on delete set null,
  guest_name    text check (guest_name is null or char_length(guest_name) between 1 and 40),
  who           text,
  at_seconds    double precision not null check (at_seconds >= 0 and at_seconds < 86400),
  body          text not null check (char_length(body) between 1 and 500),
  created_at    timestamptz not null default now()
);
create index if not exists acetate_comments_track_idx on public.acetate_comments (track_id, at_seconds, created_at);

create table if not exists public.acetate_shares (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  kind            text not null check (kind in ('track','project')),
  track_id        uuid references public.acetate_tracks (id) on delete cascade,
  project_id      uuid references public.acetate_projects (id) on delete cascade,
  token           text not null unique default encode(extensions.gen_random_bytes(16), 'hex')
                    check (char_length(token) between 16 and 64),
  listing         text not null default 'unlisted' check (listing in ('public','unlisted')),
  pass_hash       text,
  expires_at      timestamptz,
  revoked         boolean not null default false,
  allow_download  boolean not null default false,
  views           int not null default 0 check (views >= 0),
  created_at      timestamptz not null default now(),
  constraint acetate_shares_target check (
    (kind = 'track' and track_id is not null and project_id is null)
    or (kind = 'project' and project_id is not null and track_id is null)
  )
);
create index if not exists acetate_shares_owner_idx on public.acetate_shares (owner_id, created_at desc);
create index if not exists acetate_shares_track_idx on public.acetate_shares (track_id) where not revoked;
create index if not exists acetate_shares_project_idx on public.acetate_shares (project_id) where not revoked;

alter table public.acetate_comments
  drop constraint if exists acetate_comments_share_fk;
alter table public.acetate_comments
  add constraint acetate_comments_share_fk foreign key (share_id) references public.acetate_shares (id) on delete set null;

create table if not exists public.acetate_entitlements (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  tier         text not null default 'free' check (tier in ('free','premium')),
  source       text not null default 'none' check (source in ('none','admin','checkout')),
  lifetime     boolean not null default false,
  granted_by   uuid references public.profiles (id) on delete set null,
  granted_at   timestamptz,
  expires_at   timestamptz,
  updated_at   timestamptz not null default now()
);

create table if not exists public.acetate_admin_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid not null references public.profiles (id) on delete cascade,
  target_id   uuid not null references public.profiles (id) on delete cascade,
  action      text not null check (action in ('grant','revoke')),
  created_at  timestamptz not null default now()
);
create index if not exists acetate_admin_log_created_idx on public.acetate_admin_log (created_at desc);

create table if not exists public.acetate_reservations (
  path        text primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  bytes       bigint not null check (bytes > 0 and bytes <= 1073741824),
  kind        text not null check (kind in ('audio','art')),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists acetate_reservations_user_idx on public.acetate_reservations (user_id, expires_at);

create table if not exists public.acetate_stored (
  path      text primary key,
  owner_id  uuid not null references public.profiles (id) on delete cascade,
  bytes     bigint not null check (bytes > 0),
  created_at timestamptz not null default now()
);
create index if not exists acetate_stored_owner_idx on public.acetate_stored (owner_id);

alter table public.acetate_projects enable row level security;
alter table public.acetate_tracks enable row level security;
alter table public.acetate_memberships enable row level security;
alter table public.acetate_versions enable row level security;
alter table public.acetate_comments enable row level security;
alter table public.acetate_shares enable row level security;
alter table public.acetate_entitlements enable row level security;
alter table public.acetate_admin_log enable row level security;
alter table public.acetate_reservations enable row level security;
alter table public.acetate_stored enable row level security;

revoke all on public.acetate_reservations from anon, authenticated;
revoke all on public.acetate_stored from anon, authenticated;
revoke all on public.acetate_admin_log from anon, authenticated;
