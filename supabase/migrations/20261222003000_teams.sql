-- Nexus Teams (1.40.0): small crews with roles, a 4-digit vanity invite
-- code (nexusproject.cc/team/<code>) and invite DMs, plus per-server
-- settings for Spaces. Teams are NOT Spaces: a team is a lightweight crew
-- (owner/admin/member) layered over profiles, DMs and profile badges.
--
-- Writes go through security-definer RPCs that re-check roles, blocks
-- (user_blocks, both directions) and DM privacy (user_privacy.dm_from)
-- server-side. send_team_invites caps a batch at 25 recipients and only
-- ever messages people the sender could already DM (friends / shared-space
-- members via get_or_create_dm's own checks) — never strangers.
-- Idempotent. Apply in the Supabase SQL editor (or supabase db push).
-- Until applied, the app answers "setup pending" and keeps teams on-device.
--
-- 2026-12-26: the admin checks are null-safe. team_role() is NULL for someone
-- who is not in the team, and `NULL not in ('owner', 'admin')` is NULL, which
-- an IF treats as false — so a non-member used to pass every "Team admins
-- only" check (rename, announce, kick, promote, new code, send invites).
-- Each check now coalesces the role to '' first.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  icon_color text not null default '#5865F2',
  icon_emoji text not null default '🏆',
  owner_id uuid not null references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[0-9]{4}$'),
  announcement text check (announcement is null or char_length(announcement) <= 500),
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index if not exists team_members_user_idx on public.team_members (user_id);

create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (team_id, to_id)
);
create index if not exists team_invites_to_idx on public.team_invites (to_id, status);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;

-- Teams are readable by their members and owner; membership rows are
-- readable by any signed-in user (same visibility as space_members — this
-- is what lets profiles show team badges). All writes go through RPCs.
drop policy if exists "teams member read" on public.teams;
create policy "teams member read" on public.teams
  for select to authenticated
  using (
    owner_id = auth.uid()
    or exists (select 1 from public.team_members m where m.team_id = id and m.user_id = auth.uid())
  );

drop policy if exists "team_members readable" on public.team_members;
create policy "team_members readable" on public.team_members
  for select to authenticated using (true);

drop policy if exists "team_invites own read" on public.team_invites;
create policy "team_invites own read" on public.team_invites
  for select to authenticated
  using (
    to_id = auth.uid()
    or from_id = auth.uid()
    or exists (
      select 1 from public.team_members m
      where m.team_id = team_invites.team_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
    )
  );

-- ------------------------------------------------------------ server settings
-- Per-space join/member permission prefs for the Server Settings tab.
-- Readable by space members; writable by the owner or space admins.
create table if not exists public.space_settings (
  space_id uuid primary key references public.spaces (id) on delete cascade,
  members_can_invite boolean not null default true,
  join_mode text not null default 'link' check (join_mode in ('link', 'approval')),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.space_settings enable row level security;

drop policy if exists "space_settings member read" on public.space_settings;
create policy "space_settings member read" on public.space_settings
  for select to authenticated
  using (exists (select 1 from public.space_members m where m.space_id = space_settings.space_id and m.user_id = auth.uid()));

drop policy if exists "space_settings staff write" on public.space_settings;
create policy "space_settings staff write" on public.space_settings
  for all to authenticated
  using (
    exists (select 1 from public.spaces s where s.id = space_settings.space_id and s.owner_id = auth.uid())
    or exists (select 1 from public.space_members m where m.space_id = space_settings.space_id and m.user_id = auth.uid() and m.role in ('owner', 'admin'))
  )
  with check (
    exists (select 1 from public.spaces s where s.id = space_settings.space_id and s.owner_id = auth.uid())
    or exists (select 1 from public.space_members m where m.space_id = space_settings.space_id and m.user_id = auth.uid() and m.role in ('owner', 'admin'))
  );

-- ------------------------------------------------------------------ helpers

create or replace function public.team_role(p_team uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.teams t where t.id = p_team and t.owner_id = auth.uid()) then 'owner'
    else (select m.role from public.team_members m where m.team_id = p_team and m.user_id = auth.uid())
  end;
$$;

create or replace function public.team_new_code()
returns text language plpgsql security definer set search_path = '' as $$
declare candidate text; tries int := 0;
begin
  loop
    candidate := lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when not exists (select 1 from public.teams where code = candidate);
    tries := tries + 1;
    if tries > 60 then raise exception 'Could not mint a free team code — try again'; end if;
  end loop;
  return candidate;
end;
$$;
revoke all on function public.team_new_code() from public;

-- Public preview for the /team/<code> landing page and the in-chat invite
-- card. Minimal fields only — never member lists or owner ids.
create or replace function public.team_preview_by_code(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.teams;
begin
  if p_code is null or p_code !~ '^[0-9]{4}$' then return null; end if;
  select * into t from public.teams where code = p_code;
  if t.id is null then return null; end if;
  return jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'icon_color', t.icon_color,
    'icon_emoji', t.icon_emoji,
    'code', t.code,
    'member_count', (select count(*) from public.team_members m where m.team_id = t.id)
  );
end;
$$;
grant execute on function public.team_preview_by_code(text) to anon, authenticated, service_role;

-- --------------------------------------------------------------------- RPCs

create or replace function public.create_team(p_name text, p_icon_color text default null, p_icon_emoji text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t public.teams;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if (select count(*) from public.team_members m join public.teams x on x.id = m.team_id where m.user_id = me and x.owner_id = me) >= 10 then
    raise exception 'You can own up to 10 teams';
  end if;
  insert into public.teams (name, icon_color, icon_emoji, owner_id, code)
  values (
    left(trim(coalesce(p_name, '')), 60),
    coalesce(nullif(p_icon_color, ''), '#5865F2'),
    left(coalesce(nullif(p_icon_emoji, ''), '🏆'), 8),
    me,
    public.team_new_code()
  )
  returning * into t;
  if t.name = '' then raise exception 'Give your team a name'; end if;
  insert into public.team_members (team_id, user_id, role) values (t.id, me, 'owner');
  return jsonb_build_object('id', t.id, 'name', t.name, 'icon_color', t.icon_color, 'icon_emoji', t.icon_emoji,
    'owner_id', t.owner_id, 'code', t.code, 'announcement', t.announcement, 'created_at', t.created_at, 'member_count', 1);
end;
$$;

create or replace function public.join_team_by_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t public.teams;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_code is null or p_code !~ '^[0-9]{4}$' then raise exception 'That team code is not valid'; end if;
  select * into t from public.teams where code = p_code;
  if t.id is null then raise exception 'No team with that code'; end if;
  if exists (select 1 from public.user_blocks b
             where (b.blocker_id = t.owner_id and b.blocked_id = me)
                or (b.blocker_id = me and b.blocked_id = t.owner_id)) then
    raise exception 'You cannot join this team';
  end if;
  insert into public.team_members (team_id, user_id, role) values (t.id, me, 'member')
  on conflict (team_id, user_id) do nothing;
  update public.team_invites set status = 'accepted' where team_id = t.id and to_id = me and status = 'pending';
  return jsonb_build_object('id', t.id, 'name', t.name, 'icon_color', t.icon_color, 'icon_emoji', t.icon_emoji,
    'owner_id', t.owner_id, 'code', t.code, 'announcement', t.announcement, 'created_at', t.created_at,
    'member_count', (select count(*) from public.team_members m where m.team_id = t.id));
end;
$$;

create or replace function public.regenerate_team_code(p_team uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare new_code text;
begin
  if coalesce(public.team_role(p_team), '') not in ('owner', 'admin') then raise exception 'Team admins only'; end if;
  new_code := public.team_new_code();
  update public.teams set code = new_code where id = p_team;
  return new_code;
end;
$$;

create or replace function public.set_team_role(p_team uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare my_role text := coalesce(public.team_role(p_team), '');
begin
  if my_role not in ('owner', 'admin') then raise exception 'Team admins only'; end if;
  if p_role not in ('admin', 'member') then raise exception 'Bad role'; end if;
  if p_user = (select owner_id from public.teams where id = p_team) then raise exception 'The owner keeps the owner role'; end if;
  if my_role = 'admin' and (select role from public.team_members where team_id = p_team and user_id = p_user) = 'admin' then
    raise exception 'Only the owner can change another admin';
  end if;
  update public.team_members set role = p_role where team_id = p_team and user_id = p_user;
end;
$$;

create or replace function public.kick_team_member(p_team uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare my_role text := coalesce(public.team_role(p_team), '');
begin
  if my_role not in ('owner', 'admin') then raise exception 'Team admins only'; end if;
  if p_user = (select owner_id from public.teams where id = p_team) then raise exception 'The owner cannot be removed'; end if;
  if my_role = 'admin' and (select role from public.team_members where team_id = p_team and user_id = p_user) = 'admin' then
    raise exception 'Only the owner can remove another admin';
  end if;
  delete from public.team_members where team_id = p_team and user_id = p_user;
  delete from public.team_invites where team_id = p_team and to_id = p_user and status = 'pending';
end;
$$;

create or replace function public.leave_team(p_team uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select owner_id from public.teams where id = p_team) = auth.uid() then
    raise exception 'Owners cannot leave — delete the team or hand it over first';
  end if;
  delete from public.team_members where team_id = p_team and user_id = auth.uid();
end;
$$;

create or replace function public.delete_team(p_team uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select owner_id from public.teams where id = p_team) is distinct from auth.uid() then
    raise exception 'Only the team owner can delete it';
  end if;
  delete from public.teams where id = p_team;
end;
$$;

create or replace function public.set_team_announcement(p_team uuid, p_text text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.team_role(p_team), '') not in ('owner', 'admin') then raise exception 'Team admins only'; end if;
  update public.teams set announcement = nullif(left(trim(coalesce(p_text, '')), 500), '') where id = p_team;
end;
$$;

create or replace function public.set_team_details(p_team uuid, p_name text, p_icon_color text, p_icon_emoji text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.team_role(p_team), '') not in ('owner', 'admin') then raise exception 'Team admins only'; end if;
  update public.teams set
    name = coalesce(nullif(left(trim(coalesce(p_name, '')), 60), ''), name),
    icon_color = coalesce(nullif(p_icon_color, ''), icon_color),
    icon_emoji = coalesce(nullif(left(p_icon_emoji, 8), ''), icon_emoji)
  where id = p_team;
end;
$$;

-- Send invite DMs to up to 25 people at once. Every recipient is checked:
-- not already a member, no pending invite, no block in either direction,
-- and their DM privacy allows it ('nobody' never; 'friends' only for real
-- friends). The DM itself goes through get_or_create_dm, which additionally
-- requires friendship or a shared space. Returns per-reason counts.
create or replace function public.send_team_invites(p_team uuid, p_to_ids uuid[], p_origin text default 'https://nexusproject.cc')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t public.teams;
  target uuid;
  conv uuid;
  sent int := 0; skipped_member int := 0; skipped_invited int := 0; skipped_blocked int := 0; skipped_dm int := 0;
  dm_pref text;
  msg text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if coalesce(public.team_role(p_team), '') not in ('owner', 'admin') then raise exception 'Team admins only'; end if;
  select * into t from public.teams where id = p_team;
  if t.id is null then raise exception 'Team not found'; end if;
  if p_to_ids is null or array_length(p_to_ids, 1) is null then raise exception 'Pick at least one person'; end if;
  if array_length(p_to_ids, 1) > 25 then raise exception 'Up to 25 people per send'; end if;

  msg := '🏆 You''re invited to join the Nexus Team "' || t.name || '"!' || E'\n'
      || 'Tap Join on the card below — or enter code ' || t.code || ' in Apps → Teams.' || E'\n'
      || coalesce(nullif(p_origin, ''), 'https://nexusproject.cc') || '/team/' || t.code
      || ' [[team:' || t.id::text || ':' || t.code || ']]';

  foreach target in array p_to_ids loop
    if target = me then continue; end if;
    if exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = target) then
      skipped_member := skipped_member + 1; continue;
    end if;
    if exists (select 1 from public.team_invites i where i.team_id = t.id and i.to_id = target and i.status = 'pending') then
      skipped_invited := skipped_invited + 1; continue;
    end if;
    if exists (select 1 from public.user_blocks b
               where (b.blocker_id = me and b.blocked_id = target)
                  or (b.blocker_id = target and b.blocked_id = me)) then
      skipped_blocked := skipped_blocked + 1; continue;
    end if;
    select dm_from into dm_pref from public.user_privacy where user_id = target;
    if dm_pref = 'nobody' then skipped_dm := skipped_dm + 1; continue; end if;
    if dm_pref = 'friends' and not public.are_friends(me, target) then skipped_dm := skipped_dm + 1; continue; end if;

    begin
      conv := public.get_or_create_dm(target);
    exception when others then
      skipped_dm := skipped_dm + 1; continue;
    end;

    insert into public.team_invites (team_id, from_id, to_id, status) values (t.id, me, target, 'pending')
    on conflict (team_id, to_id) do update set status = 'pending', from_id = me, created_at = now();
    insert into public.messages (conversation_id, author_id, content) values (conv, me, msg);
    sent := sent + 1;
  end loop;

  return jsonb_build_object('sent', sent, 'member', skipped_member, 'invited', skipped_invited,
    'blocked', skipped_blocked, 'dm_closed', skipped_dm);
end;
$$;

revoke all on function public.team_role(uuid) from public;
revoke all on function public.create_team(text, text, text) from public;
revoke all on function public.join_team_by_code(text) from public;
revoke all on function public.regenerate_team_code(uuid) from public;
revoke all on function public.set_team_role(uuid, uuid, text) from public;
revoke all on function public.kick_team_member(uuid, uuid) from public;
revoke all on function public.leave_team(uuid) from public;
revoke all on function public.delete_team(uuid) from public;
revoke all on function public.set_team_announcement(uuid, text) from public;
revoke all on function public.set_team_details(uuid, text, text, text) from public;
revoke all on function public.send_team_invites(uuid, uuid[], text) from public;
grant execute on function public.create_team(text, text, text) to authenticated, service_role;
grant execute on function public.join_team_by_code(text) to authenticated, service_role;
grant execute on function public.regenerate_team_code(uuid) to authenticated, service_role;
grant execute on function public.set_team_role(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.kick_team_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.leave_team(uuid) to authenticated, service_role;
grant execute on function public.delete_team(uuid) to authenticated, service_role;
grant execute on function public.set_team_announcement(uuid, text) to authenticated, service_role;
grant execute on function public.set_team_details(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.send_team_invites(uuid, uuid[], text) to authenticated, service_role;
