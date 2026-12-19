create or replace function public.set_isrc_config(p_prefix text, p_next int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_prefix !~ '^[A-Z]{2}[A-Z0-9]{3}$' then raise exception 'Prefix looks like QT6HV (country + registrant)'; end if;
  if public.isrc_prefix_blocked(p_prefix) then raise exception 'That prefix belongs to a major label or distributor — codes can only be issued by its owner'; end if;
  if p_next < 1 or p_next > 99999 then raise exception 'Next number is 1–99999'; end if;
  insert into public.dist_settings (key, value) values ('isrc_prefix', p_prefix), ('isrc_next', p_next::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into public.isrc_prefixes (prefix, label, members) values (p_prefix, 'Main prefix', true) on conflict (prefix) do nothing;
end;
$$;
