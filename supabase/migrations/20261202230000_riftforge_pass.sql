-- Riftforge Pass progress, quest counters, and weapon upgrade ranks.
-- Premium is bought in the game. This does not grant it to anyone.

alter table public.riftforge_accounts
  add column if not exists pass_xp int not null default 0 check (pass_xp >= 0 and pass_xp <= 1000000),
  add column if not exists pass_premium boolean not null default false,
  add column if not exists quest jsonb not null default '{}'::jsonb,
  add column if not exists weapon_ranks jsonb not null default '{}'::jsonb;

alter table public.riftforge_mod_log drop constraint if exists riftforge_mod_log_kind_check;
alter table public.riftforge_mod_log add constraint riftforge_mod_log_kind_check
  check (kind in ('afk', 'timeout', 'tempban', 'ban', 'unban', 'grant', 'help'));

drop function if exists public.riftforge_save(int, int, int, int, text, text, text, text, text[], text[], text[], text[]);

create or replace function public.riftforge_save(
  p_money int, p_elixir int, p_xp int, p_level int,
  p_skin text, p_character text, p_banner text, p_weapon text,
  p_skins text[], p_characters text[], p_banners text[], p_weapons text[],
  p_pass_xp int, p_pass_premium boolean, p_quest jsonb, p_weapon_ranks jsonb
) returns public.riftforge_accounts
language plpgsql security definer set search_path = '' as $$
declare
  row public.riftforge_accounts;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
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
    pass_xp = least(1000000, greatest(0, coalesce(p_pass_xp, pass_xp))),
    pass_premium = pass_premium or coalesce(p_pass_premium, false),
    quest = case when jsonb_typeof(p_quest) = 'object' then p_quest else quest end,
    weapon_ranks = case when jsonb_typeof(p_weapon_ranks) = 'object' then p_weapon_ranks else weapon_ranks end,
    updated_at = now()
  where user_id = auth.uid()
  returning * into row;
  return row;
end;
$$;

grant execute on function public.riftforge_save(int, int, int, int, text, text, text, text, text[], text[], text[], text[], int, boolean, jsonb, jsonb) to authenticated;

create or replace function public.riftforge_help(p_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  body text := left(btrim(coalesce(p_text, '')), 280);
  name text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(body) < 4 then raise exception 'Write a short note'; end if;
  if not exists (select 1 from public.riftforge_accounts where user_id = auth.uid() and pass_premium) then
    raise exception 'Riftforge Pass Premium includes enhanced help';
  end if;
  select username into name from public.profiles where id = auth.uid();
  insert into public.riftforge_mod_log (user_id, username, kind, detail, actor_id)
  values (auth.uid(), coalesce(name, 'player'), 'help', body, auth.uid());
end;
$$;

grant execute on function public.riftforge_help(text) to authenticated;
