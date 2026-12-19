
-- Spotify links (server-side tokens; never readable by clients)
create table if not exists public.music_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  provider text not null default 'spotify' check (provider in ('spotify')),
  refresh_token text not null,
  access_token text,
  expires_at timestamptz,
  account_name text,
  account_avatar text,
  product text,
  share boolean not null default true,
  fail_count int not null default 0,
  last_poll timestamptz,
  created_at timestamptz not null default now()
);
alter table public.music_links enable row level security;
revoke all on public.music_links from anon, authenticated;

create or replace function public.my_music_link()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when l.user_id is null then null else jsonb_build_object(
    'provider', l.provider, 'name', l.account_name, 'avatar', l.account_avatar,
    'product', l.product, 'share', l.share, 'since', l.created_at) end
  from (select 1) x left join public.music_links l on l.user_id = auth.uid();
$$;
revoke execute on function public.my_music_link() from anon;

create or replace function public.set_music_share(p_share boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.music_links set share = p_share, last_poll = null where user_id = auth.uid();
  if not p_share then update public.profiles set now_playing = null where id = auth.uid(); end if;
end $$;
revoke execute on function public.set_music_share(boolean) from anon;

-- Privacy settings (readable by everyone signed in so the UI can respect them)
create table if not exists public.user_privacy (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  dm_from text not null default 'everyone' check (dm_from in ('everyone','friends','nobody')),
  friend_requests text not null default 'everyone' check (friend_requests in ('everyone','mutuals','nobody')),
  game_invites boolean not null default true,
  show_stats boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.user_privacy enable row level security;
revoke all on public.user_privacy from anon, authenticated;
grant select on public.user_privacy to authenticated;
grant insert (user_id, dm_from, friend_requests, game_invites, show_stats, updated_at) on public.user_privacy to authenticated;
grant update (dm_from, friend_requests, game_invites, show_stats, updated_at) on public.user_privacy to authenticated;
create policy "privacy read" on public.user_privacy for select to authenticated using (true);
create policy "privacy insert own" on public.user_privacy for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "privacy update own" on public.user_privacy for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- enforce: new DMs
create or replace function public.get_or_create_dm(p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $function$
declare
  me uuid := auth.uid();
  conv uuid;
  pref text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_user = me then raise exception 'cannot DM yourself'; end if;
  select c.id into conv
  from public.conversations c
  join public.conversation_members a on a.conversation_id = c.id and a.user_id = me
  join public.conversation_members b on b.conversation_id = c.id and b.user_id = p_user
  where c.kind = 'dm'
  limit 1;
  if conv is not null then return conv; end if;
  if not (public.are_friends(me, p_user) or public.shares_space(me, p_user)) then
    raise exception 'You can only message friends or people in your spaces';
  end if;
  select dm_from into pref from public.user_privacy where user_id = p_user;
  if pref = 'nobody' then raise exception 'This person isn''t accepting new direct messages'; end if;
  if pref = 'friends' and not public.are_friends(me, p_user) then
    raise exception 'This person only accepts direct messages from friends';
  end if;
  insert into public.conversations (kind, created_by) values ('dm', me) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv, me), (conv, p_user);
  return conv;
end;
$function$;

-- enforce: friend requests
create or replace function public.send_friend_request(p_username text)
returns text language plpgsql security definer set search_path = '' as $function$
declare
  me uuid := auth.uid();
  target uuid;
  existing public.friendships;
  pref text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select id into target from public.profiles where username = lower(trim(p_username));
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

-- enforce: game invites
create or replace function public.check_game_invite_pref()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.user_privacy where user_id = new.to_id and not game_invites) then
    raise exception 'This friend has game invites turned off';
  end if;
  return new;
end $$;
drop trigger if exists game_invite_pref on public.game_invites;
create trigger game_invite_pref before insert on public.game_invites for each row execute function public.check_game_invite_pref();
