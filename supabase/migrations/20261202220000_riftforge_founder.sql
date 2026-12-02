-- Founder sits above owner. Only founder and owner may grant every skin or edit money and elixir.

alter table public.profiles drop constraint if exists profiles_site_role_check;
alter table public.profiles add constraint profiles_site_role_check
  check (site_role in ('founder', 'owner', 'admin', 'moderator', 'vip', 'member'));

create or replace function public.role_rank(r text)
returns int language sql immutable set search_path = '' as $$
  select case r
    when 'founder' then 5
    when 'owner' then 4
    when 'admin' then 3
    when 'moderator' then 2
    when 'vip' then 1
    else 0
  end;
$$;

create or replace function public.first_user_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where site_role in ('owner', 'founder') and id <> new.id) then
    perform set_config('nexus.admin_write', 'on', true);
    update public.profiles set site_role = 'owner' where id = new.id;
    perform set_config('nexus.admin_write', 'off', true);
  end if;
  return new;
end;
$$;

-- The existing owner account becomes Founder. Inventory is not touched.
update public.profiles set site_role = 'founder' where lower(username) = 'qyopy';

alter table public.riftforge_accounts
  add column if not exists game_role text not null default 'player';

alter table public.riftforge_accounts drop constraint if exists riftforge_accounts_game_role_check;
alter table public.riftforge_accounts add constraint riftforge_accounts_game_role_check
  check (game_role in ('player', 'vip', 'moderator', 'admin', 'owner', 'founder'));

create or replace function public.riftforge_grant(
  p_username text, p_money int, p_elixir int, p_level int, p_xp int, p_unlock_all boolean
) returns public.riftforge_accounts
language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
  row public.riftforge_accounts;
begin
  if public.my_rank() < 3 then
    raise exception 'Only staff can edit another account';
  end if;
  if (coalesce(p_money, 0) <> 0 or coalesce(p_elixir, 0) <> 0 or coalesce(p_unlock_all, false)) and public.my_rank() < 4 then
    raise exception 'Only the founder or an owner can change money, elixir, or grant every skin';
  end if;
  select id into who from public.profiles
  where lower(username) = lower(btrim(replace(coalesce(p_username, ''), '@', '')))
  limit 1;
  if who is null then raise exception 'No Nexus account with that username'; end if;
  insert into public.riftforge_accounts (user_id) values (who) on conflict (user_id) do nothing;
  update public.riftforge_accounts set
    money = least(1000000, greatest(0, money + coalesce(p_money, 0))),
    elixir = least(1000000, greatest(0, elixir + coalesce(p_elixir, 0))),
    level = case when p_level is null then level else least(200, greatest(1, p_level)) end,
    xp = case when p_xp is null then xp else least(1000000, greatest(0, p_xp)) end,
    unlocked_skins = case when p_unlock_all then array['nexus','ember','void','gold','frost'] else unlocked_skins end,
    unlocked_banners = case when p_unlock_all then array['dawn','voidgate','goldstandard','founder'] else unlocked_banners end,
    updated_at = now()
  where user_id = who
  returning * into row;
  return row;
end;
$$;

create or replace function public.riftforge_give_items(p_username text, p_characters text[], p_weapons text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
  name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
begin
  if public.my_rank() < 4 then
    raise exception 'Only the founder or an owner can grant skins';
  end if;
  select id into who from public.profiles where lower(username) = name limit 1;
  if who is null then raise exception 'No Nexus account with that username'; end if;
  insert into public.riftforge_accounts (user_id) values (who) on conflict (user_id) do nothing;
  update public.riftforge_accounts set
    unlocked_characters = (
      select coalesce(array_agg(distinct item), array['warden']::text[])
      from unnest(unlocked_characters || coalesce(p_characters, array[]::text[])) as item
      where item ~ '^[a-z0-9]{2,32}$'
    ),
    unlocked_weapons = (
      select coalesce(array_agg(distinct item), array['arc']::text[])
      from unnest(unlocked_weapons || coalesce(p_weapons, array[]::text[])) as item
      where item ~ '^[a-z0-9]{2,32}$'
    ),
    updated_at = now()
  where user_id = who;
  insert into public.riftforge_mod_log (user_id, username, kind, detail, actor_id)
  values (who, name, 'grant', 'Added character or weapon skins to the inventory.', auth.uid());
end;
$$;

create or replace function public.riftforge_set_game_role(p_username text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
  name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
begin
  if public.my_rank() < 3 then raise exception 'Only staff can set an in-game role'; end if;
  if p_role not in ('player', 'vip', 'moderator', 'admin', 'owner', 'founder') then
    raise exception 'Unknown role';
  end if;
  if p_role in ('owner', 'founder') and public.my_rank() < 4 then
    raise exception 'Only the founder or an owner can give that role';
  end if;
  select id into who from public.profiles where lower(username) = name limit 1;
  if who is null then raise exception 'No Nexus account with that username'; end if;
  insert into public.riftforge_accounts (user_id) values (who) on conflict (user_id) do nothing;
  update public.riftforge_accounts set game_role = p_role, updated_at = now() where user_id = who;
  insert into public.riftforge_mod_log (user_id, username, kind, detail, actor_id)
  values (who, name, 'grant', 'In-game role set to ' || p_role, auth.uid());
end;
$$;

grant execute on function public.riftforge_set_game_role(text, text) to authenticated;

-- A new game account copies the site role. It does not grant skins.
create or replace function public.riftforge_touch()
returns public.riftforge_accounts language plpgsql security definer set search_path = '' as $$
declare
  row public.riftforge_accounts;
  seat text := 'player';
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select case when site_role in ('vip', 'moderator', 'admin', 'owner', 'founder') then site_role else 'player' end
    into seat from public.profiles where id = auth.uid();
  insert into public.riftforge_accounts (user_id, game_role) values (auth.uid(), coalesce(seat, 'player'))
  on conflict (user_id) do nothing;
  select * into row from public.riftforge_accounts where user_id = auth.uid();
  return row;
end;
$$;
