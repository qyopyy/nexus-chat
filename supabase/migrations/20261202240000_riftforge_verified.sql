-- In-game blue check. Only staff can set it. Saving an account does not change it.

alter table public.riftforge_accounts
  add column if not exists verified boolean not null default false;

create or replace function public.riftforge_set_verified(p_username text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
  name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
begin
  if public.my_rank() < 3 then raise exception 'Only staff can set the in-game check'; end if;
  select id into who from public.profiles where lower(username) = name limit 1;
  if who is null then raise exception 'No Nexus account with that username'; end if;
  insert into public.riftforge_accounts (user_id) values (who) on conflict (user_id) do nothing;
  update public.riftforge_accounts set verified = coalesce(p_on, false), updated_at = now() where user_id = who;
  insert into public.riftforge_mod_log (user_id, username, kind, detail, actor_id)
  values (who, name, 'grant', case when coalesce(p_on, false) then 'In-game check added.' else 'In-game check removed.' end, auth.uid());
end;
$$;

grant execute on function public.riftforge_set_verified(text, boolean) to authenticated;
