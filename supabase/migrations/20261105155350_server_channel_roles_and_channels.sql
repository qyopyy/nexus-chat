create or replace function public.space_create_role(
  p_space uuid, p_name text, p_color text default '#99aab5', p_perms jsonb default '{}'::jsonb
) returns public.space_roles language plpgsql security definer set search_path = '' as $$
declare row public.space_roles;
begin
  if not public.is_space_staff(p_space) then raise exception 'Staff only'; end if;
  insert into public.space_roles (space_id, name, color, position, perms)
  values (p_space, left(trim(p_name), 40), coalesce(nullif(trim(p_color), ''), '#99aab5'),
    coalesce((select max(position) + 1 from public.space_roles where space_id = p_space), 1), coalesce(p_perms, '{}'::jsonb))
  returning * into row;
  return row;
end;
$$;

create or replace function public.space_update_role(
  p_role uuid, p_name text default null, p_color text default null, p_perms jsonb default null, p_position int default null
) returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select space_id into sid from public.space_roles where id = p_role;
  if sid is null then raise exception 'Role not found'; end if;
  if not public.is_space_staff(sid) then raise exception 'Staff only'; end if;
  update public.space_roles set
    name = coalesce(nullif(trim(p_name), ''), name),
    color = coalesce(nullif(trim(p_color), ''), color),
    perms = coalesce(p_perms, perms),
    position = coalesce(p_position, position)
  where id = p_role;
end;
$$;

create or replace function public.space_delete_role(p_role uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select space_id into sid from public.space_roles where id = p_role;
  if sid is null then raise exception 'Role not found'; end if;
  if not public.is_space_staff(sid) then raise exception 'Staff only'; end if;
  delete from public.space_roles where id = p_role;
end;
$$;

create or replace function public.space_assign_role(p_space uuid, p_user uuid, p_role uuid, p_on boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_space_staff(p_space) then raise exception 'Staff only'; end if;
  if not exists (select 1 from public.space_roles where id = p_role and space_id = p_space) then
    raise exception 'Role not in this server';
  end if;
  if p_on then
    insert into public.space_member_roles (space_id, user_id, role_id) values (p_space, p_user, p_role) on conflict do nothing;
  else
    delete from public.space_member_roles where space_id = p_space and user_id = p_user and role_id = p_role;
  end if;
end;
$$;

create or replace function public.create_channel(
  p_space uuid, p_name text, p_kind text,
  p_private boolean default false, p_password text default null, p_topic text default null, p_nsfw boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid; hash text := null;
begin
  if not exists (
    select 1 from public.space_members
    where space_id = p_space and user_id = auth.uid() and role in ('owner', 'admin')
  ) then raise exception 'Only owners/admins can create channels'; end if;
  if p_kind not in ('text', 'voice') then raise exception 'bad kind'; end if;
  if coalesce(p_private, false) and nullif(trim(coalesce(p_password, '')), '') is not null then
    hash := extensions.crypt(trim(p_password), extensions.gen_salt('bf'));
  end if;
  insert into public.conversations (kind, name, space_id, position, created_by, is_private, password_hash, topic, nsfw)
  values (
    p_kind,
    case when p_kind = 'text' then lower(regexp_replace(trim(p_name), '\s+', '-', 'g')) else trim(p_name) end,
    p_space,
    coalesce((select max(position) + 1 from public.conversations where space_id = p_space and kind = p_kind), 0),
    auth.uid(),
    coalesce(p_private, false) or hash is not null,
    hash,
    nullif(left(trim(coalesce(p_topic, '')), 200), ''),
    coalesce(p_nsfw, false)
  ) returning id into cid;
  return cid;
end;
$$;

create or replace function public.unlock_channel(p_conv uuid, p_password text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into c from public.conversations where id = p_conv;
  if c.id is null then raise exception 'Channel not found'; end if;
  if c.space_id is null then raise exception 'Not a server channel'; end if;
  if not exists (select 1 from public.space_members where space_id = c.space_id and user_id = auth.uid()) then
    raise exception 'Join the server first';
  end if;
  if coalesce(c.password_hash, '') = '' then
    insert into public.space_channel_unlocks (conversation_id, user_id) values (p_conv, auth.uid()) on conflict do nothing;
    return true;
  end if;
  if extensions.crypt(trim(p_password), c.password_hash) <> c.password_hash then
    raise exception 'Wrong password';
  end if;
  insert into public.space_channel_unlocks (conversation_id, user_id) values (p_conv, auth.uid()) on conflict do nothing;
  return true;
end;
$$;

create or replace function public.space_set_channel(
  p_conv uuid, p_name text default null, p_topic text default null, p_nsfw boolean default null,
  p_private boolean default null, p_password text default null, p_clear_password boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype;
begin
  select * into c from public.conversations where id = p_conv;
  if c.id is null or c.space_id is null then raise exception 'Channel not found'; end if;
  if not public.is_space_staff(c.space_id) then raise exception 'Staff only'; end if;
  update public.conversations set
    name = case
      when p_name is null or trim(p_name) = '' then name
      when kind = 'text' then lower(regexp_replace(trim(p_name), '\s+', '-', 'g'))
      else left(trim(p_name), 40)
    end,
    topic = case when p_topic is null then topic else nullif(left(trim(p_topic), 200), '') end,
    nsfw = coalesce(p_nsfw, nsfw),
    is_private = coalesce(p_private, is_private),
    password_hash = case
      when p_clear_password then null
      when nullif(trim(coalesce(p_password, '')), '') is not null then extensions.crypt(trim(p_password), extensions.gen_salt('bf'))
      else password_hash
    end
  where id = p_conv;
  if p_clear_password or (p_private is not null and p_private = false) then
    delete from public.space_channel_unlocks where conversation_id = p_conv;
  end if;
end;
$$;

create or replace function public.space_delete_channel(p_conv uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype;
begin
  select * into c from public.conversations where id = p_conv;
  if c.id is null or c.space_id is null then raise exception 'Channel not found'; end if;
  if not public.is_space_staff(c.space_id) then raise exception 'Staff only'; end if;
  delete from public.conversations where id = p_conv;
end;
$$;

grant execute on function public.space_set_appearance(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.space_clear_media(uuid, text) to authenticated;
grant execute on function public.space_create_invite(uuid, text, int, int, text) to authenticated;
grant execute on function public.space_revoke_invite(uuid) to authenticated;
grant execute on function public.space_set_vanity(uuid, text) to authenticated;
grant execute on function public.space_create_role(uuid, text, text, jsonb) to authenticated;
grant execute on function public.space_update_role(uuid, text, text, jsonb, int) to authenticated;
grant execute on function public.space_delete_role(uuid) to authenticated;
grant execute on function public.space_assign_role(uuid, uuid, uuid, boolean) to authenticated;
grant execute on function public.create_channel(uuid, text, text, boolean, text, text, boolean) to authenticated;
grant execute on function public.unlock_channel(uuid, text) to authenticated;
grant execute on function public.space_set_channel(uuid, text, text, boolean, boolean, text, boolean) to authenticated;
grant execute on function public.space_delete_channel(uuid) to authenticated;
grant execute on function public.space_has_channel_access(uuid) to authenticated;
