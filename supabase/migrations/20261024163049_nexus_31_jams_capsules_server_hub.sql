-- helpers
create or replace function public.space_role(p_space uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.space_members where space_id = p_space and user_id = (select auth.uid())
$$;
create or replace function public.is_space_staff(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.space_role(p_space) in ('owner','admin'), false)
$$;
grant execute on function public.space_role(uuid), public.is_space_staff(uuid) to authenticated;

-- ---------------------------------------------------------------- Jams: a shared beat inside a chat
create table public.jams (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  pattern jsonb not null check (jsonb_typeof(pattern) = 'object' and octet_length(pattern::text) < 4000),
  bpm smallint not null default 120 check (bpm between 60 and 200),
  root smallint not null default 0 check (root between 0 and 11),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index jams_conv on public.jams (conversation_id);
alter table public.jams enable row level security;
create policy "jams read" on public.jams for select to authenticated using (public.is_conversation_member(conversation_id));
create policy "jams create" on public.jams for insert to authenticated with check (created_by = (select auth.uid()) and public.is_conversation_member(conversation_id));
create policy "jams edit" on public.jams for update to authenticated using (public.is_conversation_member(conversation_id));
revoke insert, update on public.jams from authenticated, anon;
grant select on public.jams to authenticated;
grant insert (conversation_id, created_by, pattern, bpm, root) on public.jams to authenticated;
grant update (pattern, bpm, root, updated_by, updated_at) on public.jams to authenticated;
alter publication supabase_realtime add table public.jams;

-- ---------------------------------------------------------------- Time capsules: sealed until a date
create table public.capsules (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  unlock_at timestamptz not null check (unlock_at > created_at and unlock_at < created_at + interval '5 years'),
  created_at timestamptz not null default now()
);
create index capsules_conv on public.capsules (conversation_id);
alter table public.capsules enable row level security;
-- recipients can only read the body once it's unlocked (the author always can)
create policy "capsules read" on public.capsules for select to authenticated
  using (public.is_conversation_member(conversation_id) and (author_id = (select auth.uid()) or unlock_at <= now()));
create policy "capsules create" on public.capsules for insert to authenticated
  with check (author_id = (select auth.uid()) and public.is_conversation_member(conversation_id));
revoke insert, update on public.capsules from authenticated, anon;
grant select on public.capsules to authenticated;
grant insert (conversation_id, author_id, body, unlock_at) on public.capsules to authenticated;
-- the sealed card needs the unlock time without the body
create or replace function public.capsule_info(p_id uuid) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('id', c.id, 'author_id', c.author_id, 'unlock_at', c.unlock_at, 'created_at', c.created_at,
    'body', case when c.author_id = (select auth.uid()) or c.unlock_at <= now() then c.body end)
  from public.capsules c where c.id = p_id and public.is_conversation_member(c.conversation_id)
$$;
grant execute on function public.capsule_info(uuid) to authenticated;

-- ---------------------------------------------------------------- server hub: welcome, rules, slow mode, events, XP
alter table public.spaces add column if not exists welcome text check (welcome is null or char_length(welcome) <= 1000);
alter table public.spaces add column if not exists rules text check (rules is null or char_length(rules) <= 3000);
alter table public.conversations add column if not exists slowmode integer not null default 0 check (slowmode between 0 and 21600);

create or replace function public.space_set_info(p_space uuid, p_welcome text, p_rules text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_space_staff(p_space) then raise exception 'Only the owner and admins can edit this'; end if;
  update public.spaces set welcome = nullif(btrim(left(p_welcome, 1000)), ''), rules = nullif(btrim(left(p_rules, 3000)), '') where id = p_space;
end $$;
create or replace function public.space_set_slowmode(p_conv uuid, p_seconds integer) returns void
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  select space_id into s from public.conversations where id = p_conv;
  if s is null or not public.is_space_staff(s) then raise exception 'Only the owner and admins can change slow mode'; end if;
  update public.conversations set slowmode = greatest(0, least(21600, p_seconds)) where id = p_conv;
end $$;
create or replace function public.space_set_role(p_space uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.space_role(p_space), '') <> 'owner' then raise exception 'Only the owner can change roles'; end if;
  if p_role not in ('admin','member') then raise exception 'Unknown role'; end if;
  update public.space_members set role = p_role where space_id = p_space and user_id = p_user and role <> 'owner';
end $$;
grant execute on function public.space_set_info(uuid, text, text), public.space_set_slowmode(uuid, integer), public.space_set_role(uuid, uuid, text) to authenticated;

-- slow mode enforcement (staff are exempt)
create or replace function public.enforce_slowmode() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sm integer; s uuid; last timestamptz;
begin
  select slowmode, space_id into sm, s from public.conversations where id = new.conversation_id;
  if coalesce(sm, 0) = 0 or s is null or new.bot_name is not null then return new; end if;
  if exists (select 1 from public.space_members where space_id = s and user_id = new.author_id and role in ('owner','admin')) then return new; end if;
  select max(created_at) into last from public.messages where conversation_id = new.conversation_id and author_id = new.author_id;
  if last is not null and last > now() - make_interval(secs => sm) then
    raise exception 'Slow mode is on — you can send another message in % s', ceil(extract(epoch from (last + make_interval(secs => sm) - now())));
  end if;
  return new;
end $$;
revoke execute on function public.enforce_slowmode() from public, anon, authenticated;
create trigger enforce_slowmode before insert on public.messages for each row execute function public.enforce_slowmode();

-- events + RSVPs
create table public.space_events (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  location text check (location is null or char_length(location) <= 200),
  starts_at timestamptz not null,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create index space_events_space on public.space_events (space_id, starts_at);
alter table public.space_events enable row level security;
create policy "events read" on public.space_events for select to authenticated using (public.is_space_member(space_id));
create policy "events create" on public.space_events for insert to authenticated with check (created_by = (select auth.uid()) and public.is_space_staff(space_id));
create policy "events delete" on public.space_events for delete to authenticated using (created_by = (select auth.uid()) or public.is_space_staff(space_id));
revoke insert, update on public.space_events from authenticated, anon;
grant select, delete on public.space_events to authenticated;
grant insert (space_id, created_by, title, description, location, starts_at, ends_at) on public.space_events to authenticated;

create table public.space_event_rsvps (
  event_id uuid not null references public.space_events(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  status text not null check (status in ('going','maybe')),
  primary key (event_id, user_id)
);
alter table public.space_event_rsvps enable row level security;
create policy "rsvp read" on public.space_event_rsvps for select to authenticated using (exists (select 1 from public.space_events e where e.id = event_id and public.is_space_member(e.space_id)));
create policy "rsvp own" on public.space_event_rsvps for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.space_events e where e.id = event_id and public.is_space_member(e.space_id)));
create policy "rsvp change" on public.space_event_rsvps for update to authenticated using (user_id = (select auth.uid()));
create policy "rsvp remove" on public.space_event_rsvps for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.space_event_rsvps from authenticated, anon;
grant select, delete on public.space_event_rsvps to authenticated;
grant insert (event_id, user_id, status) on public.space_event_rsvps to authenticated;
grant update (status) on public.space_event_rsvps to authenticated;

-- XP: chatting in a server earns 8–15 XP at most once a minute
create table public.space_xp (
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  xp integer not null default 0,
  messages integer not null default 0,
  last_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
alter table public.space_xp enable row level security;
create policy "xp read" on public.space_xp for select to authenticated using (public.is_space_member(space_id));
revoke insert, update, delete on public.space_xp from authenticated, anon;
grant select on public.space_xp to authenticated;

create or replace function public.award_xp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  if new.bot_name is not null then return new; end if;
  select space_id into s from public.conversations where id = new.conversation_id;
  if s is null then return new; end if;
  insert into public.space_xp as x (space_id, user_id, xp, messages, last_at)
  values (s, new.author_id, 8 + floor(random() * 8)::int, 1, now())
  on conflict (space_id, user_id) do update
    set messages = x.messages + 1,
        xp = x.xp + case when x.last_at < now() - interval '60 seconds' then 8 + floor(random() * 8)::int else 0 end,
        last_at = case when x.last_at < now() - interval '60 seconds' then now() else x.last_at end;
  return new;
end $$;
revoke execute on function public.award_xp() from public, anon, authenticated;
create trigger award_xp after insert on public.messages for each row execute function public.award_xp();
