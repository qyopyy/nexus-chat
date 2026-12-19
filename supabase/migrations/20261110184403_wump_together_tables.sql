alter table public.bump_presence
  add column if not exists activity text,
  add column if not exists place_status text;

alter table public.bump_presence drop constraint if exists bump_presence_activity_check;
alter table public.bump_presence
  add constraint bump_presence_activity_check
  check (activity is null or activity in ('still', 'walk', 'bike', 'drive'));

alter table public.bump_presence drop constraint if exists bump_presence_place_status_check;
alter table public.bump_presence
  add constraint bump_presence_place_status_check
  check (place_status is null or place_status in ('home', 'work', 'school'));

alter table public.user_privacy
  add column if not exists wump_record_trail boolean not null default false,
  add column if not exists wump_share_trail boolean not null default false,
  add column if not exists wump_onboarded_at timestamptz;

alter table public.wump_saved_places
  add column if not exists role text,
  add column if not exists alert_arrive boolean not null default false,
  add column if not exists alert_leave boolean not null default false,
  add column if not exists share_moves boolean not null default false,
  add column if not exists alert_radius_m integer not null default 150;

alter table public.wump_saved_places drop constraint if exists wump_saved_places_role_check;
alter table public.wump_saved_places
  add constraint wump_saved_places_role_check
  check (role is null or role in ('home', 'work', 'school'));

alter table public.wump_saved_places drop constraint if exists wump_saved_places_alert_radius_check;
alter table public.wump_saved_places
  add constraint wump_saved_places_alert_radius_check
  check (alert_radius_m between 80 and 800);

create unique index if not exists wump_saved_places_role_uidx
  on public.wump_saved_places (user_id, role)
  where role is not null;

create index if not exists wump_saved_places_alerts_idx
  on public.wump_saved_places (user_id)
  where alert_arrive or alert_leave;
