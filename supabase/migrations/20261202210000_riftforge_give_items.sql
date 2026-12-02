alter table public.riftforge_mod_log drop constraint if exists riftforge_mod_log_kind_check;
alter table public.riftforge_mod_log add constraint riftforge_mod_log_kind_check
  check (kind in ('afk', 'timeout', 'tempban', 'ban', 'unban', 'grant'));

create or replace function public.riftforge_give_items(p_username text, p_characters text[], p_weapons text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
  name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
begin
  if public.my_rank() < 3 then
    raise exception 'Only an admin can edit another inventory';
  end if;
  select id into who from public.profiles where lower(username) = name limit 1;
  if who is null then
    raise exception 'No Nexus account with that username';
  end if;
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

grant execute on function public.riftforge_give_items(text, text[], text[]) to authenticated;
