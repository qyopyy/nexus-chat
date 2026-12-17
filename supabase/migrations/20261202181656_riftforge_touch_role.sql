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
