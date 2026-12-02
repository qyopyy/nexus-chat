-- Riftforge accounts, creator codes, and staff grants. Game invites may name this game.

alter table public.game_invites drop constraint if exists game_invites_game_check;
alter table public.game_invites add constraint game_invites_game_check
  check (game in ('streets', 'geo', 'four', 'flappy', 'classicstrike', 'globalstrike', 'beat', 'heroes', 'riftforge'));

create table if not exists public.riftforge_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  money int not null default 250 check (money >= 0 and money <= 1000000),
  elixir int not null default 0 check (elixir >= 0 and elixir <= 1000000),
  xp int not null default 0 check (xp >= 0),
  level int not null default 1 check (level between 1 and 200),
  skin text not null default 'nexus',
  character_id text not null default 'warden',
  banner text not null default 'dawn',
  weapon text not null default 'arc',
  unlocked_skins text[] not null default array['nexus']::text[],
  unlocked_characters text[] not null default array['warden']::text[],
  unlocked_banners text[] not null default array['dawn']::text[],
  unlocked_weapons text[] not null default array['arc']::text[],
  supporting text,
  updated_at timestamptz not null default now()
);

create table if not exists public.riftforge_codes (
  code text primary key check (code ~ '^[a-z0-9]{3,16}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  uses int not null default 0 check (uses >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists riftforge_codes_owner on public.riftforge_codes (owner_id);

alter table public.riftforge_accounts enable row level security;
alter table public.riftforge_codes enable row level security;

drop policy if exists "riftforge read own" on public.riftforge_accounts;
create policy "riftforge read own" on public.riftforge_accounts for select to authenticated
  using (user_id = (select auth.uid()) or public.my_rank() >= 3);
drop policy if exists "riftforge codes read" on public.riftforge_codes;
create policy "riftforge codes read" on public.riftforge_codes for select to authenticated
  using (true);

create or replace function public.riftforge_touch()
returns public.riftforge_accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  row public.riftforge_accounts;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  insert into public.riftforge_accounts (user_id) values (auth.uid())
  on conflict (user_id) do nothing;
  select * into row from public.riftforge_accounts where user_id = auth.uid();
  return row;
end;
$$;

create or replace function public.riftforge_save(
  p_money int, p_elixir int, p_xp int, p_level int,
  p_skin text, p_character text, p_banner text, p_weapon text,
  p_skins text[], p_characters text[], p_banners text[], p_weapons text[]
) returns public.riftforge_accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  row public.riftforge_accounts;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  perform public.riftforge_touch();
  update public.riftforge_accounts set
    money = least(1000000, greatest(0, coalesce(p_money, money))),
    elixir = least(1000000, greatest(0, coalesce(p_elixir, elixir))),
    xp = least(1000000, greatest(0, coalesce(p_xp, xp))),
    level = least(200, greatest(1, coalesce(p_level, level))),
    skin = coalesce(nullif(p_skin, ''), skin),
    character_id = coalesce(nullif(p_character, ''), character_id),
    banner = coalesce(nullif(p_banner, ''), banner),
    weapon = coalesce(nullif(p_weapon, ''), weapon),
    unlocked_skins = coalesce(p_skins, unlocked_skins),
    unlocked_characters = coalesce(p_characters, unlocked_characters),
    unlocked_banners = coalesce(p_banners, unlocked_banners),
    unlocked_weapons = coalesce(p_weapons, unlocked_weapons),
    updated_at = now()
  where user_id = auth.uid()
  returning * into row;
  return row;
end;
$$;

create or replace function public.riftforge_grant(
  p_username text,
  p_money int,
  p_elixir int,
  p_level int,
  p_xp int,
  p_unlock_all boolean
) returns public.riftforge_accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
  row public.riftforge_accounts;
begin
  if public.my_rank() < 3 then
    raise exception 'Only an admin can edit another account';
  end if;
  select id into who from public.profiles
  where lower(username) = lower(btrim(replace(coalesce(p_username, ''), '@', '')))
  limit 1;
  if who is null then
    raise exception 'No Nexus account with that username';
  end if;
  insert into public.riftforge_accounts (user_id) values (who) on conflict (user_id) do nothing;
  update public.riftforge_accounts set
    money = least(1000000, greatest(0, money + coalesce(p_money, 0))),
    elixir = least(1000000, greatest(0, elixir + coalesce(p_elixir, 0))),
    level = case when p_level is null then level else least(200, greatest(1, p_level)) end,
    xp = case when p_xp is null then xp else least(1000000, greatest(0, p_xp)) end,
    unlocked_skins = case when p_unlock_all then array['nexus','ember','void','gold','frost'] else unlocked_skins end,
    unlocked_characters = case when p_unlock_all then array['warden','ember','shade','gold','frost'] else unlocked_characters end,
    unlocked_banners = case when p_unlock_all then array['dawn','voidgate','goldstandard','founder'] else unlocked_banners end,
    unlocked_weapons = case when p_unlock_all then array['arc','nova','bow'] else unlocked_weapons end,
    updated_at = now()
  where user_id = who
  returning * into row;
  return row;
end;
$$;

create or replace function public.riftforge_set_code(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := lower(btrim(coalesce(p_code, '')));
begin
  if public.my_rank() < 1 then
    raise exception 'Creator codes are for VIP, moderators, admins and the founder';
  end if;
  if clean !~ '^[a-z0-9]{3,16}$' then
    raise exception 'Use 3 to 16 letters or numbers';
  end if;
  if clean = 'qyopy' and auth.uid() is distinct from (
    select owner_id from public.riftforge_codes where code = 'qyopy'
  ) and exists (select 1 from public.riftforge_codes where code = 'qyopy') then
    raise exception 'That code is already taken';
  end if;
  delete from public.riftforge_codes where owner_id = auth.uid() and code <> clean;
  insert into public.riftforge_codes (code, owner_id) values (clean, auth.uid())
  on conflict (code) do update set owner_id = public.riftforge_codes.owner_id
  where public.riftforge_codes.owner_id = auth.uid();
  if not exists (select 1 from public.riftforge_codes where code = clean and owner_id = auth.uid()) then
    raise exception 'That code is already taken';
  end if;
  return clean;
end;
$$;

create or replace function public.riftforge_support(p_code text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := lower(btrim(coalesce(p_code, '')));
  uses int;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if not exists (select 1 from public.riftforge_codes where code = clean) then
    raise exception 'No creator code with that name';
  end if;
  perform public.riftforge_touch();
  update public.riftforge_accounts set supporting = clean, elixir = least(1000000, elixir + 25), updated_at = now()
  where user_id = auth.uid();
  update public.riftforge_codes set uses = uses + 1 where code = clean returning uses into uses;
  return uses;
end;
$$;

insert into public.riftforge_codes (code, owner_id)
select 'qyopy', id from public.profiles
where lower(username) in ('qyopy', 'qyopyy') or site_role = 'owner'
order by case lower(username) when 'qyopy' then 0 when 'qyopyy' then 1 else 2 end, created_at
limit 1
on conflict (code) do nothing;

grant execute on function public.riftforge_touch() to authenticated;
grant execute on function public.riftforge_save(int, int, int, int, text, text, text, text, text[], text[], text[], text[]) to authenticated;
grant execute on function public.riftforge_grant(text, int, int, int, int, boolean) to authenticated;
grant execute on function public.riftforge_set_code(text) to authenticated;
grant execute on function public.riftforge_support(text) to authenticated;
