create table if not exists public.wump_trail_points (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  activity text,
  recorded_at timestamptz not null default now(),
  check (lat between -90 and 90),
  check (lng between -180 and 180),
  check (activity is null or activity in ('still', 'walk', 'bike', 'drive'))
);
create index if not exists wump_trail_points_user_idx on public.wump_trail_points (user_id, recorded_at desc);

create table if not exists public.wump_place_inside (
  user_id uuid not null references public.profiles (id) on delete cascade,
  place_id uuid not null references public.wump_saved_places (id) on delete cascade,
  inside boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

create table if not exists public.wump_place_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  place_id uuid references public.wump_saved_places (id) on delete set null,
  place_name text not null,
  kind text not null check (kind in ('arrive', 'leave')),
  created_at timestamptz not null default now()
);
create index if not exists wump_place_events_user_idx on public.wump_place_events (user_id, created_at desc);

create table if not exists public.wump_nudges (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('wave', 'poke', 'heart', 'hurry', 'coffee', 'here')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  check (from_id <> to_id)
);
create index if not exists wump_nudges_to_idx on public.wump_nudges (to_id, created_at desc);
create index if not exists wump_nudges_from_pair_idx on public.wump_nudges (from_id, to_id, created_at desc);

create table if not exists public.wump_meetups (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text check (note is null or char_length(note) <= 280),
  place_name text check (place_name is null or char_length(place_name) <= 160),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '6 hours'),
  created_at timestamptz not null default now(),
  check (expires_at > starts_at)
);
create index if not exists wump_meetups_host_idx on public.wump_meetups (host_id, expires_at desc);

create table if not exists public.wump_meetup_rsvps (
  meetup_id uuid not null references public.wump_meetups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'going', 'maybe', 'no')),
  eta_min smallint check (eta_min is null or (eta_min between 0 and 1440)),
  updated_at timestamptz not null default now(),
  primary key (meetup_id, user_id)
);
create index if not exists wump_meetup_rsvps_user_idx on public.wump_meetup_rsvps (user_id, meetup_id);

alter table public.wump_trail_points enable row level security;
alter table public.wump_place_inside enable row level security;
alter table public.wump_place_events enable row level security;
alter table public.wump_nudges enable row level security;
alter table public.wump_meetups enable row level security;
alter table public.wump_meetup_rsvps enable row level security;

revoke all on public.wump_trail_points from anon, public;
revoke all on public.wump_place_inside from anon, public;
revoke all on public.wump_place_events from anon, public;
revoke all on public.wump_nudges from anon, public;
revoke all on public.wump_meetups from anon, public;
revoke all on public.wump_meetup_rsvps from anon, public;

drop policy if exists wump_trail_points_own on public.wump_trail_points;
create policy wump_trail_points_own on public.wump_trail_points for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists wump_place_inside_own on public.wump_place_inside;
create policy wump_place_inside_own on public.wump_place_inside for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists wump_place_events_own on public.wump_place_events;
create policy wump_place_events_own on public.wump_place_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists wump_nudges_select on public.wump_nudges;
create policy wump_nudges_select on public.wump_nudges for select to authenticated using (from_id = (select auth.uid()) or to_id = (select auth.uid()));
drop policy if exists wump_nudges_seen on public.wump_nudges;
create policy wump_nudges_seen on public.wump_nudges for update to authenticated using (to_id = (select auth.uid())) with check (to_id = (select auth.uid()));

create or replace function public.wump_in_meetup(p_meetup uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    exists (select 1 from public.wump_meetups m where m.id = p_meetup and m.host_id = (select auth.uid()))
    or exists (select 1 from public.wump_meetup_rsvps r where r.meetup_id = p_meetup and r.user_id = (select auth.uid()))
  );
$$;
revoke all on function public.wump_in_meetup(uuid) from public, anon;
grant execute on function public.wump_in_meetup(uuid) to authenticated;

drop policy if exists wump_meetups_select on public.wump_meetups;
create policy wump_meetups_select on public.wump_meetups for select to authenticated using ((select public.wump_in_meetup(id)));
drop policy if exists wump_meetup_rsvps_select on public.wump_meetup_rsvps;
create policy wump_meetup_rsvps_select on public.wump_meetup_rsvps for select to authenticated using ((select public.wump_in_meetup(meetup_id)));

grant select on public.wump_trail_points to authenticated;
grant select on public.wump_place_inside to authenticated;
grant select on public.wump_place_events to authenticated;
grant select on public.wump_meetups to authenticated;
grant select on public.wump_meetup_rsvps to authenticated;
grant select, update (seen_at) on public.wump_nudges to authenticated;
