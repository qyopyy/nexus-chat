create or replace function public.riftforge_grant(p_username text, p_money int, p_elixir int, p_level int, p_xp int, p_unlock_all boolean)
returns public.riftforge_accounts language plpgsql security definer set search_path = '' as $$
declare who uuid; row public.riftforge_accounts;
begin
  if public.my_rank() < 3 then raise exception 'Only staff can edit another account'; end if;
  if (coalesce(p_money, 0) <> 0 or coalesce(p_elixir, 0) <> 0 or coalesce(p_unlock_all, false)) and public.my_rank() < 4 then
    raise exception 'Only the founder or an owner can change money, elixir, or grant every skin';
  end if;
  select id into who from public.profiles where lower(username) = lower(btrim(replace(coalesce(p_username, ''), '@', ''))) limit 1;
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
  where user_id = who returning * into row;
  return row;
end;
$$;
