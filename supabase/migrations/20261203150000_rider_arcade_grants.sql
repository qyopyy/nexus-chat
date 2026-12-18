-- Staff grants for Synth Rider: coins, elixirs, premium pass, motors, skins, and XP boost runs.
-- Players can still read only their own row. Writes stay in security definer functions.

alter table public.rider_profiles
  add column if not exists grant_coins bigint not null default 0,
  add column if not exists grant_elixirs bigint not null default 0,
  add column if not exists premium_pass boolean not null default false,
  add column if not exists xp_boost integer not null default 0,
  add column if not exists motors text[] not null default '{}',
  add column if not exists skins text[] not null default '{}';

alter table public.rider_profiles drop constraint if exists rider_profiles_xp_boost_nonneg;
alter table public.rider_profiles
  add constraint rider_profiles_xp_boost_nonneg check (xp_boost >= 0);

drop function if exists public.rider_me();

create or replace function public.rider_me()
returns table (
  pass boolean,
  verified boolean,
  premium_pass boolean,
  grant_coins bigint,
  grant_elixirs bigint,
  xp_boost integer,
  motors text[],
  skins text[]
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return query select false, false, false, 0::bigint, 0::bigint, 0, '{}'::text[], '{}'::text[];
    return;
  end if;
  return query
    select
      coalesce(r.pass, false),
      coalesce(r.verified, false),
      coalesce(r.premium_pass, false),
      coalesce(r.grant_coins, 0),
      coalesce(r.grant_elixirs, 0),
      coalesce(r.xp_boost, 0),
      coalesce(r.motors, '{}'::text[]),
      coalesce(r.skins, '{}'::text[])
    from (select auth.uid() as id) me
    left join public.rider_profiles r on r.user_id = me.id;
end;
$$;

create or replace function public.rider_mark_premium()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in';
  end if;
  insert into public.rider_profiles (user_id, pass, premium_pass)
  values (auth.uid(), true, true)
  on conflict (user_id) do update
    set pass = true, premium_pass = true, updated_at = now();
end;
$$;

create or replace function public.rider_staff_grant(
  p_username text,
  p_coins bigint,
  p_elixirs bigint,
  p_premium boolean,
  p_motor text,
  p_skin text,
  p_xp_boost integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
  motor text := nullif(trim(coalesce(p_motor, '')), '');
  skin text := nullif(trim(coalesce(p_skin, '')), '');
begin
  if public.my_rank() < 3 then
    raise exception 'Founders and admins only';
  end if;
  if coalesce(p_coins, 0) < 0 or coalesce(p_elixirs, 0) < 0 or coalesce(p_xp_boost, 0) < 0 then
    raise exception 'Amount must be zero or more';
  end if;
  if p_coins > 1000000000000 or p_elixirs > 1000000000000 or p_xp_boost > 1000000000 then
    raise exception 'Amount is too large';
  end if;
  if motor is not null and motor !~ '^(pulse|torque|overdrive|gyro|nitro|founder|motor-([1-9]|[1-4][0-9]|50))$' then
    raise exception 'Unknown motor';
  end if;
  if skin is not null and skin !~ '^(stock|comet|sun|ghost|ride-([1-9]|[1-4][0-9]|50))$' then
    raise exception 'Unknown skin';
  end if;
  select id into who from public.profiles where lower(username) = lower(trim(coalesce(p_username, '')));
  if who is null then
    raise exception 'No account with that username';
  end if;
  insert into public.rider_profiles (user_id, grant_coins, grant_elixirs, premium_pass, xp_boost, motors, skins)
  values (
    who,
    coalesce(p_coins, 0),
    coalesce(p_elixirs, 0),
    coalesce(p_premium, false),
    coalesce(p_xp_boost, 0),
    case when motor is null then '{}'::text[] else array[motor] end,
    case when skin is null then '{}'::text[] else array[skin] end
  )
  on conflict (user_id) do update set
    grant_coins = public.rider_profiles.grant_coins + coalesce(p_coins, 0),
    grant_elixirs = public.rider_profiles.grant_elixirs + coalesce(p_elixirs, 0),
    premium_pass = coalesce(p_premium, public.rider_profiles.premium_pass),
    xp_boost = public.rider_profiles.xp_boost + coalesce(p_xp_boost, 0),
    motors = case
      when motor is null or motor = any(public.rider_profiles.motors) then public.rider_profiles.motors
      else public.rider_profiles.motors || array[motor]
    end,
    skins = case
      when skin is null or skin = any(public.rider_profiles.skins) then public.rider_profiles.skins
      else public.rider_profiles.skins || array[skin]
    end,
    updated_at = now();
  perform public.log_admin(who, 'rider_staff_grant', jsonb_build_object(
    'coins', p_coins, 'elixirs', p_elixirs, 'premium', p_premium, 'motor', motor, 'skin', skin, 'xp_boost', p_xp_boost
  ));
end;
$$;

revoke all on function public.rider_me() from public, anon;
revoke all on function public.rider_mark_premium() from public, anon;
revoke all on function public.rider_staff_grant(text, bigint, bigint, boolean, text, text, integer) from public, anon;
grant execute on function public.rider_me() to authenticated;
grant execute on function public.rider_mark_premium() to authenticated;
grant execute on function public.rider_staff_grant(text, bigint, bigint, boolean, text, text, integer) to authenticated;
