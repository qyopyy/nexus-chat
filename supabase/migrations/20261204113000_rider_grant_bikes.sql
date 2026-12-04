-- Extend the existing staff bike catalog. Replacing the function preserves its grants.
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
  if skin is not null and skin !~ '^(stock|comet|sun|ghost|kite|courier|wisp|mantis|ride-([1-9]|[1-4][0-9]|50))$' then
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
