create table if not exists public.dist_artists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 100),
  spotify_id  text check (char_length(spotify_id) <= 60),
  apple_id    text check (char_length(apple_id) <= 60),
  bio         text check (char_length(bio) <= 2000),
  tunearo_id  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists dist_artists_owner_idx on public.dist_artists (owner_id);

create table if not exists public.dist_releases (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null references public.profiles (id) on delete cascade,
  title                text not null check (char_length(title) between 1 and 200),
  primary_artist_name  text not null check (char_length(primary_artist_name) between 1 and 200),
  artist_ids           uuid[] not null default '{}',
  release_type         text not null default 'Single' check (release_type in ('Single', 'EP', 'Album')),
  primary_genre        text not null default 'Hip-Hop/Rap' check (char_length(primary_genre) <= 60),
  secondary_genre      text check (char_length(secondary_genre) <= 60),
  release_date         date not null default (current_date + 14),
  label_name           text not null default 'Audia Music Recordings' check (char_length(label_name) <= 120),
  language             text default 'English' check (char_length(language) <= 40),
  explicit             boolean not null default false,
  copyright_year       int check (copyright_year between 1900 and 2100),
  copyright_holder     text check (char_length(copyright_holder) <= 200),
  territories_include  text not null default 'WORLD' check (char_length(territories_include) <= 1000),
  territories_exclude  text check (char_length(territories_exclude) <= 1000),
  artwork_path         text check (char_length(artwork_path) <= 400),
  upc                  text check (char_length(upc) <= 20),
  status               text not null default 'draft' check (status in
                         ('draft','in_review','changes_requested','sending','pending','approved','rejected','live','takedown_requested','taken_down','error')),
  staff_note           text check (char_length(staff_note) <= 2000),
  rejection_reason     text,
  last_error           text,
  tunearo_id           uuid,
  submitted_at         timestamptz,
  reviewed_by          uuid references public.profiles (id) on delete set null,
  sent_at              timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists dist_releases_owner_idx on public.dist_releases (owner_id, created_at desc);
create index if not exists dist_releases_status_idx on public.dist_releases (status);
create index if not exists dist_releases_reviewer_idx on public.dist_releases (reviewed_by);
create unique index if not exists dist_releases_tunearo_idx on public.dist_releases (tunearo_id);

create table if not exists public.dist_tracks (
  id                    uuid primary key default gen_random_uuid(),
  release_id            uuid not null references public.dist_releases (id) on delete cascade,
  position              int not null default 1 check (position between 1 and 100),
  title                 text not null check (char_length(title) between 1 and 200),
  primary_artist_name   text check (char_length(primary_artist_name) <= 200),
  featured_artist_names text check (char_length(featured_artist_names) <= 300),
  explicit              boolean not null default false,
  isrc                  text check (isrc is null or isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  language              text check (char_length(language) <= 40),
  lyrics                text check (char_length(lyrics) <= 20000),
  composer              text check (char_length(composer) <= 300),
  producer              text check (char_length(producer) <= 300),
  songwriter            text check (char_length(songwriter) <= 300),
  lyricist              text check (char_length(lyricist) <= 300),
  mixer                 text check (char_length(mixer) <= 300),
  mastering_engineer    text check (char_length(mastering_engineer) <= 300),
  publisher             text check (char_length(publisher) <= 300),
  remixer               text check (char_length(remixer) <= 300),
  audio_path            text check (char_length(audio_path) <= 400),
  audio_name            text check (char_length(audio_name) <= 300),
  audio_bytes           bigint,
  duration              real,
  tunearo_track_id      uuid,
  audio_sent            boolean not null default false,
  created_at            timestamptz not null default now()
);
create index if not exists dist_tracks_release_idx on public.dist_tracks (release_id, position);

create table if not exists public.dist_events (
  id           bigint generated always as identity primary key,
  event        text not null,
  tunearo_id   uuid,
  payload      jsonb not null,
  received_at  timestamptz not null default now()
);
create table if not exists public.dist_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

alter table public.dist_artists enable row level security;
alter table public.dist_releases enable row level security;
alter table public.dist_tracks enable row level security;
alter table public.dist_events enable row level security;
alter table public.dist_settings enable row level security;

create or replace function public.release_editable(p_release uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dist_releases r
                 where r.id = p_release and r.owner_id = (select auth.uid())
                   and r.status in ('draft', 'changes_requested', 'rejected'));
$$;

create or replace function public.release_visible(p_release uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dist_releases r
                 where r.id = p_release and (r.owner_id = (select auth.uid()) or public.my_rank() >= 3));
$$;

create policy "dist artists read" on public.dist_artists for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.my_rank()) >= 3);
create policy "dist artists insert" on public.dist_artists for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_banned());
create policy "dist artists update" on public.dist_artists for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "dist releases read" on public.dist_releases for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.my_rank()) >= 3);
create policy "dist releases insert" on public.dist_releases for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'draft' and tunearo_id is null and not public.is_banned());
create policy "dist releases update" on public.dist_releases for update to authenticated
  using (owner_id = (select auth.uid()) and status in ('draft', 'changes_requested', 'rejected'))
  with check (owner_id = (select auth.uid()) and status in ('draft', 'changes_requested', 'rejected'));
create policy "dist releases remove" on public.dist_releases for delete to authenticated
  using (owner_id = (select auth.uid()) and status in ('draft', 'changes_requested') and tunearo_id is null);

create or replace function public.protect_release_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.status is distinct from old.status
     or new.tunearo_id is distinct from old.tunearo_id
     or new.owner_id is distinct from old.owner_id
     or new.reviewed_by is distinct from old.reviewed_by
     or new.sent_at is distinct from old.sent_at
     or new.rejection_reason is distinct from old.rejection_reason
     or new.staff_note is distinct from old.staff_note then
    raise exception 'Use the release actions to change its status';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger protect_release before update on public.dist_releases
  for each row execute function public.protect_release_columns();

create policy "dist tracks read" on public.dist_tracks for select to authenticated using (public.release_visible(release_id));
create policy "dist tracks insert" on public.dist_tracks for insert to authenticated with check (public.release_editable(release_id));
create policy "dist tracks update" on public.dist_tracks for update to authenticated
  using (public.release_editable(release_id)) with check (public.release_editable(release_id));
create policy "dist tracks remove" on public.dist_tracks for delete to authenticated using (public.release_editable(release_id));

create or replace function public.submit_release(p_release uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.dist_releases;
  n int;
begin
  select * into r from public.dist_releases where id = p_release;
  if r.id is null or r.owner_id <> auth.uid() then raise exception 'Release not found'; end if;
  if r.status not in ('draft', 'changes_requested', 'rejected') then raise exception 'This release is already submitted'; end if;
  if r.artwork_path is null then raise exception 'Add cover artwork (3000×3000 JPG or PNG)'; end if;
  select count(*) into n from public.dist_tracks where release_id = p_release;
  if n = 0 then raise exception 'Add at least one track'; end if;
  if exists (select 1 from public.dist_tracks where release_id = p_release and audio_path is null) then
    raise exception 'Every track needs a WAV or FLAC file';
  end if;
  if r.release_type = 'Single' and n > 3 then raise exception 'A single can have up to 3 tracks — choose EP or Album'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases set status = 'in_review', submitted_at = now(), updated_at = now() where id = p_release;
  perform set_config('nexus.admin_write', 'off', true);
end;
$$;

create or replace function public.withdraw_release(p_release uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.dist_releases where id = p_release and owner_id = auth.uid() and status = 'in_review') then
    raise exception 'Only releases waiting for review can be withdrawn';
  end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases set status = case when tunearo_id is null then 'draft' else 'rejected' end, updated_at = now() where id = p_release;
  perform set_config('nexus.admin_write', 'off', true);
end;
$$;

create or replace function public.review_release(p_release uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.dist_releases;
begin
  perform public.assert_can_moderate(null, 3);
  select * into r from public.dist_releases where id = p_release;
  if r.id is null then raise exception 'Release not found'; end if;
  if r.status not in ('in_review', 'error') then raise exception 'Release is not waiting for review'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases set status = 'changes_requested', staff_note = nullif(trim(coalesce(p_note, '')), ''),
    reviewed_by = auth.uid(), updated_at = now() where id = p_release;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(r.owner_id, 'release_changes', jsonb_build_object('release', r.title));
end;
$$;
