create or replace function public.first_user_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where site_role = 'owner' and id <> new.id) then
    perform set_config('nexus.admin_write', 'on', true);
    update public.profiles set site_role = 'owner' where id = new.id;
    perform set_config('nexus.admin_write', 'off', true);
  end if;
  return new;
end;
$$;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old text;
begin
  perform public.assert_can_moderate(p_user, 3);
  if p_user = auth.uid() then raise exception 'You cannot change your own role'; end if;
  if public.role_rank(p_role) >= public.my_rank() then raise exception 'You can only give roles below your own'; end if;
  if p_role not in ('admin', 'moderator', 'vip', 'member') then raise exception 'Unknown role'; end if;
  select site_role into old from public.profiles where id = p_user;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set site_role = p_role where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(p_user, 'set_role', jsonb_build_object('from', old, 'to', p_role));
end;
$$;

create or replace function public.admin_ban(p_user uuid, p_minutes int, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  if p_user = auth.uid() then raise exception 'You cannot ban yourself'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles
  set banned_until = case when p_minutes is null then 'infinity'::timestamptz else now() + make_interval(mins => p_minutes) end,
      ban_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(p_user, case when p_minutes is null then 'ban' else 'timeout' end,
    jsonb_build_object('minutes', p_minutes, 'reason', p_reason));
end;
$$;

create or replace function public.admin_unban(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set banned_until = null, ban_reason = null where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(p_user, 'unban');
end;
$$;
