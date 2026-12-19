
create table if not exists public.username_aliases (
  username text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists username_aliases_user on public.username_aliases(user_id);
alter table public.username_aliases enable row level security;
revoke all on public.username_aliases from anon, authenticated;
grant select on public.username_aliases to authenticated;
create policy "aliases readable" on public.username_aliases for select to authenticated using (true);
alter publication supabase_realtime add table public.username_aliases;

-- who owns a username (main or extra)
create or replace function public.user_by_username(p_username text)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select id from public.profiles where username = lower(trim(both '@ ' from p_username))),
    (select user_id from public.username_aliases where username = lower(trim(both '@ ' from p_username))));
$$;
grant execute on function public.user_by_username(text) to authenticated;

create or replace function public.handle_taken(p_handle text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where username = lower(p_handle))
      or exists (select 1 from public.artist_pages where handle = lower(p_handle))
      or exists (select 1 from public.username_aliases where username = lower(p_handle));
$$;

create or replace function public.check_username_rules(v text)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if v !~ '^[a-z0-9_.]{3,24}$' then raise exception 'Usernames are 3–24 characters: letters, numbers, _ and .'; end if;
  if v ~ '^[._]|[._]$|\.\.' then raise exception 'A username can''t start or end with . or _, or have two dots in a row'; end if;
end $$;

create or replace function public.claim_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text := lower(trim(both '@ ' from coalesce(p_username, '')));
  lim int;
begin
  if auth.uid() is null or public.is_banned() then raise exception 'Sign in first'; end if;
  perform public.check_username_rules(v);
  if v in ('admin','nexus','support','help','official','moderator','staff','root','system','nexusbot','orderbot','musicbot','gram','nexusgram') and public.my_rank() < 3 then
    raise exception 'That username is reserved';
  end if;
  if public.handle_taken(v) then raise exception 'That username is taken'; end if;
  lim := case when public.my_tier() >= 1 then 10 else 5 end;
  if (select count(*) from public.username_aliases where user_id = auth.uid()) >= lim then
    raise exception 'You can have up to % extra usernames%', lim, case when lim = 5 then ' (10 with Premium)' else '' end;
  end if;
  insert into public.username_aliases (username, user_id) values (v, auth.uid());
  return v;
end $$;

create or replace function public.release_username(p_username text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.username_aliases where username = lower(trim(p_username)) and user_id = auth.uid();
end $$;

-- swap an extra username with the main one
create or replace function public.make_primary_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text := lower(trim(p_username)); old text;
begin
  if not exists (select 1 from public.username_aliases where username = v and user_id = auth.uid()) then
    raise exception 'Claim that username first';
  end if;
  select username into old from public.profiles where id = auth.uid();
  delete from public.username_aliases where username = v;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set username = v where id = auth.uid();
  perform set_config('nexus.admin_write', 'off', true);
  insert into public.username_aliases (username, user_id) values (old, auth.uid());
  return v;
end $$;
revoke execute on function public.claim_username(text), public.release_username(text), public.make_primary_username(text) from anon;

-- main-username change must not collide with someone's extra username
create or replace function public.change_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $function$
declare v text := lower(trim(coalesce(p_username, ''))); old text;
begin
  if auth.uid() is null or public.is_banned() then raise exception 'Sign in first'; end if;
  perform public.check_username_rules(v);
  if v in ('admin', 'nexus', 'support', 'help', 'official', 'moderator', 'staff', 'root', 'system', 'nexusbot', 'orderbot', 'musicbot', 'gram', 'nexusgram') and public.my_rank() < 3 then
    raise exception 'That username is reserved';
  end if;
  select username into old from public.profiles where id = auth.uid();
  if old = v then return v; end if;
  if exists (select 1 from public.username_aliases where username = v and user_id = auth.uid()) then
    return public.make_primary_username(v);
  end if;
  if exists (select 1 from public.profiles where username = v) or exists (select 1 from public.username_aliases where username = v) then raise exception 'That username is taken'; end if;
  if (select count(*) from public.username_changes where user_id = auth.uid() and at > now() - interval '7 days') >= 2 and public.my_rank() < 3 then
    raise exception 'You can change your username twice a week — try again later';
  end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set username = v where id = auth.uid();
  perform set_config('nexus.admin_write', 'off', true);
  insert into public.username_changes (user_id, old_name, new_name) values (auth.uid(), old, v);
  return v;
end;
$function$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  base text;
  candidate text;
  n int := 0;
  colors text[] := array['#5865F2','#3BA55D','#FAA61A','#ED4245','#EB459E','#2AABEE','#9B59B6','#1ABC9C'];
begin
  base := lower(regexp_replace(
    coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), split_part(new.email, '@', 1), 'user'),
    '[^a-zA-Z0-9_.]', '', 'g'));
  if char_length(base) < 2 then base := 'user' || substr(replace(new.id::text, '-', ''), 1, 6); end if;
  base := substr(base, 1, 28);
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate)
     or exists (select 1 from public.artist_pages where handle = candidate)
     or exists (select 1 from public.username_aliases where username = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;
  insert into public.profiles (id, username, display_name, avatar_color)
  values (new.id, candidate,
          coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), candidate),
          colors[1 + floor(random() * array_length(colors, 1))::int]);
  return new;
end;
$function$;

-- friend requests work with any of someone's usernames
create or replace function public.send_friend_request(p_username text)
returns text language plpgsql security definer set search_path = '' as $function$
declare
  me uuid := auth.uid();
  target uuid;
  existing public.friendships;
  pref text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  target := public.user_by_username(p_username);
  if target is null then raise exception 'No user with that username'; end if;
  if target = me then raise exception 'You cannot add yourself'; end if;

  select * into existing from public.friendships
  where least(requester_id, addressee_id) = least(me, target)
    and greatest(requester_id, addressee_id) = greatest(me, target);

  if existing.id is not null then
    if existing.status = 'accepted' then return 'already_friends'; end if;
    if existing.addressee_id = me then
      update public.friendships set status = 'accepted' where id = existing.id;
      return 'accepted';
    end if;
    return 'already_pending';
  end if;

  select friend_requests into pref from public.user_privacy where user_id = target;
  if pref = 'nobody' then raise exception 'This person isn''t accepting friend requests'; end if;
  if pref = 'mutuals' and not (
    public.shares_space(me, target) or exists (
      select 1 from public.friendships a join public.friendships b
        on (case when a.requester_id = me then a.addressee_id else a.requester_id end)
         = (case when b.requester_id = target then b.addressee_id else b.requester_id end)
      where a.status = 'accepted' and b.status = 'accepted'
        and me in (a.requester_id, a.addressee_id) and target in (b.requester_id, b.addressee_id))
  ) then
    raise exception 'This person only accepts requests from mutual friends or server members';
  end if;

  insert into public.friendships (requester_id, addressee_id) values (me, target);
  return 'sent';
end;
$function$;
