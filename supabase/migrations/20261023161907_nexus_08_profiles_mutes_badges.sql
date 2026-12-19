alter table public.profiles
  add column if not exists links jsonb not null default '[]'::jsonb
    check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 10),
  add column if not exists banner_url text check (char_length(banner_url) <= 600),
  add column if not exists profile_song text check (char_length(profile_song) <= 300),
  add column if not exists now_playing jsonb,
  add column if not exists forum_name text check (forum_name ~ '^[a-zA-Z0-9_.]{2,24}$'),
  add column if not exists member_no bigint,
  add column if not exists muted_until timestamptz,
  add column if not exists mute_reason text check (char_length(mute_reason) <= 200);

create unique index if not exists profiles_forum_name_idx on public.profiles (lower(forum_name));

create or replace function public.try_uuid(t text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return t::uuid;
exception when others then
  return null;
end;
$$;

create sequence if not exists public.member_no_seq;
with ordered as (
  select id, row_number() over (order by created_at, id) as rn
  from public.profiles where member_no is null
)
update public.profiles p
set member_no = o.rn + coalesce((select max(member_no) from public.profiles), 0)
from ordered o where o.id = p.id;
select setval('public.member_no_seq', greatest(coalesce((select max(member_no) from public.profiles), 0), 1), (select count(*) > 0 from public.profiles));
alter table public.profiles alter column member_no set default nextval('public.member_no_seq');
create unique index if not exists profiles_member_no_idx on public.profiles (member_no);

create or replace function public.protect_profile_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.site_role is distinct from old.site_role
     or new.banned_until is distinct from old.banned_until
     or new.ban_reason is distinct from old.ban_reason
     or new.muted_until is distinct from old.muted_until
     or new.mute_reason is distinct from old.mute_reason
     or new.member_no is distinct from old.member_no
     or new.username is distinct from old.username
     or new.id is distinct from old.id
     or new.created_at is distinct from old.created_at then
    raise exception 'You are not allowed to change that';
  end if;
  return new;
end;
$$;

create or replace function public.is_muted()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select muted_until > now() from public.profiles where id = (select auth.uid())), false);
$$;

alter policy "messages insert" on public.messages
  with check (author_id = (select auth.uid()) and public.is_conversation_member(conversation_id)
              and not public.is_banned() and not public.is_muted());

create or replace function public.admin_ban_until(p_user uuid, p_until timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  if p_user = auth.uid() then raise exception 'You cannot ban yourself'; end if;
  if p_until is not null and p_until <= now() then raise exception 'Pick a time in the future'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles
  set banned_until = coalesce(p_until, 'infinity'::timestamptz),
      ban_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(p_user, case when p_until is null then 'ban' else 'ban_until' end,
    jsonb_build_object('until', p_until, 'reason', p_reason));
end;
$$;

create or replace function public.admin_mute(p_user uuid, p_until timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  if p_user = auth.uid() then raise exception 'You cannot mute yourself'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles
  set muted_until = p_until,
      mute_reason = case when p_until is null then null else nullif(trim(coalesce(p_reason, '')), '') end
  where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(p_user, case when p_until is null then 'unmute' else 'mute' end,
    jsonb_build_object('until', p_until, 'reason', p_reason));
end;
$$;

insert into public.badges (key, name, icon, color, description, priority) values
  ('verified',     'Verified',     '✓',  '#FFFFFF', 'Verified notable person', 100),
  ('partner',      'Partner',      '🤝', '#5865F2', 'Official Nexus partner', 95),
  ('high_profile', 'High Profile', '💵', '#3BA55D', 'High-profile member', 90),
  ('vip',          'VIP',          '💎', '#EB459E', 'VIP member', 85),
  ('artist',       'Artist',       '🧑‍🎤', '#9B59B6', 'Recording artist', 80),
  ('admin',        'Admin',        '🛡️', '#ED4245', 'Nexus staff', 75),
  ('friend',       'Friend',       '🫶', '#FAA61A', 'Friend of Nexus', 70)
on conflict (key) do update
set name = excluded.name, icon = excluded.icon, color = excluded.color,
    description = excluded.description, priority = excluded.priority, archived_at = null;

revoke execute on all functions in schema public from anon;
