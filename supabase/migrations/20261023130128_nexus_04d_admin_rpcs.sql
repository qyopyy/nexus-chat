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
  perform public.log_admin(p_user, 'set_role', jsonb_build_object('from', old, 'to', p_role));
end;
$$;

create or replace function public.admin_grant_badge(p_user uuid, p_badge uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(null, 3);
  insert into public.user_badges (user_id, badge_id, granted_by) values (p_user, p_badge, auth.uid())
  on conflict do nothing;
  perform public.log_admin(p_user, 'grant_badge', jsonb_build_object('badge', (select name from public.badges where id = p_badge)));
end;
$$;

create or replace function public.admin_create_badge(p_name text, p_icon text, p_color text, p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  bid uuid;
begin
  perform public.assert_can_moderate(null, 3);
  insert into public.badges (name, icon, color, description, priority)
  values (trim(p_name), trim(p_icon), p_color, nullif(trim(coalesce(p_description, '')), ''), 10)
  returning id into bid;
  perform public.log_admin(null, 'create_badge', jsonb_build_object('badge', p_name));
  return bid;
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
  perform public.log_admin(p_user, 'unban');
end;
$$;

create or replace function public.admin_reset_profile(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  update public.profiles
  set avatar_url = null, custom_status = null, bio = null, avatar_decoration = null
  where id = p_user;
  perform public.log_admin(p_user, 'reset_profile');
end;
$$;

create or replace function public.mod_delete_message(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
begin
  select author_id into author from public.messages where id = p_id;
  if author is null then raise exception 'Message not found'; end if;
  if author <> auth.uid() then
    perform public.assert_can_moderate(author, 2);
    perform public.log_admin(author, 'delete_message', jsonb_build_object('message', p_id));
  end if;
  update public.messages set deleted_at = now() where id = p_id;
end;
$$;

create or replace function public.admin_list_users(p_search text default '', p_limit int default 100)
returns table (
  id uuid, username text, display_name text, avatar_color text, avatar_url text,
  site_role text, banned_until timestamptz, ban_reason text, created_at timestamptz,
  email text, message_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  return query
  select p.id, p.username, p.display_name, p.avatar_color, p.avatar_url, p.site_role, p.banned_until, p.ban_reason, p.created_at,
         case when public.my_rank() >= 3 then u.email::text else null end,
         (select count(*) from public.messages m where m.author_id = p.id)
  from public.profiles p
  left join auth.users u on u.id = p.id
  where coalesce(p_search, '') = ''
     or p.username ilike '%' || p_search || '%'
     or p.display_name ilike '%' || p_search || '%'
  order by public.role_rank(p.site_role) desc, p.created_at
  limit least(greatest(p_limit, 1), 500);
end;
$$;

create or replace function public.admin_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'new_users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'messages', (select count(*) from public.messages),
    'messages_24h', (select count(*) from public.messages where created_at > now() - interval '24 hours'),
    'spaces', (select count(*) from public.spaces),
    'banned', (select count(*) from public.profiles where banned_until > now()),
    'staff', (select count(*) from public.profiles where public.role_rank(site_role) >= 2)
  );
end;
$$;

create policy "messages insert" on public.messages for insert to authenticated
  with check (author_id = (select auth.uid()) and public.is_conversation_member(conversation_id) and not public.is_banned());
create policy "reactions insert" on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_conversation_member(conversation_id) and not public.is_banned());
create policy "call_events insert" on public.call_events for insert to authenticated
  with check (caller_id = (select auth.uid()) and public.is_conversation_member(conversation_id) and not public.is_banned());

create or replace function public.can_access_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then return false; end if;
  if p_topic = 'online' then return true; end if;
  if public.is_banned() then return false; end if;
  if p_topic like 'call:%' or p_topic like 'chat:%' then
    begin
      v_id := split_part(p_topic, ':', 2)::uuid;
    exception when others then
      return false;
    end;
    return public.is_conversation_member(v_id);
  end if;
  return false;
end;
$$;
