create table if not exists public.badges (
  id          uuid primary key default gen_random_uuid(),
  key         text unique,
  name        text not null check (char_length(name) between 1 and 32),
  icon        text not null check (char_length(icon) between 1 and 16),
  color       text not null default '#5865F2',
  description text check (char_length(description) <= 120),
  priority    int not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.user_badges (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  badge_id   uuid not null references public.badges (id) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
create index if not exists user_badges_badge_idx on public.user_badges (badge_id);
create index if not exists user_badges_granted_by_idx on public.user_badges (granted_by);

insert into public.badges (key, name, icon, color, description, priority) values
  ('verified',  'Verified',        '✔️', '#2AABEE', 'Verified account', 90),
  ('developer', 'Developer',       '⚙️', '#5865F2', 'Builds Nexus', 80),
  ('partner',   'Partner',         '🤝', '#3BA55D', 'Official partner', 70),
  ('artist',    'Artist',          '🎤', '#9B59B6', 'Recording artist', 60),
  ('producer',  'Producer',        '🎹', '#1ABC9C', 'Music producer', 55),
  ('booster',   'Booster',         '🚀', '#FF73FA', 'Supports the community', 50),
  ('early',     'Early Supporter', '🌟', '#FAA61A', 'Here since the beginning', 40),
  ('bughunter', 'Bug Hunter',      '🐛', '#3BA55D', 'Reported a bug', 30),
  ('og',        'OG',              '🔥', '#ED4245', 'Original member', 20)
on conflict (key) do nothing;

alter table public.badges enable row level security;
alter table public.user_badges enable row level security;
create policy "badges readable" on public.badges for select to authenticated using (true);
create policy "user_badges readable" on public.user_badges for select to authenticated using (true);

create table if not exists public.admin_actions (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles (id) on delete set null,
  target_id  uuid references public.profiles (id) on delete set null,
  action     text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists admin_actions_created_idx on public.admin_actions (created_at desc);
create index if not exists admin_actions_actor_idx on public.admin_actions (actor_id);
create index if not exists admin_actions_target_idx on public.admin_actions (target_id);
alter table public.admin_actions enable row level security;
create policy "staff read audit" on public.admin_actions for select to authenticated using ((select public.my_rank()) >= 2);

create or replace function public.log_admin(p_target uuid, p_action text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_actions (actor_id, target_id, action, detail) values (auth.uid(), p_target, p_action, p_detail);
$$;

create or replace function public.assert_can_moderate(p_target uuid, need int)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  mine int := public.my_rank();
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if mine < need then raise exception 'You do not have permission to do that'; end if;
  if p_target is not null and p_target <> auth.uid() and public.rank_of(p_target) >= mine then
    raise exception 'You can only manage members ranked below you';
  end if;
end;
$$;

do $$
begin
  begin
    alter publication supabase_realtime add table public.user_badges;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.badges;
  exception when duplicate_object then null;
  end;
end $$;
