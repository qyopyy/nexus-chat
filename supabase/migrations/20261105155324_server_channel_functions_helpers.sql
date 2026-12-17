create or replace function public.space_has_channel_access(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    join public.space_members sm on sm.space_id = c.space_id and sm.user_id = auth.uid()
    where c.id = p_conv
      and (
        coalesce(c.is_private, false) = false
        or coalesce(c.password_hash, '') = ''
        or sm.role in ('owner', 'admin')
        or exists (
          select 1 from public.space_channel_unlocks u
          where u.conversation_id = p_conv and u.user_id = auth.uid()
        )
      )
  ) or exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conv and cm.user_id = auth.uid()
  );
$$;

create or replace function public.is_conversation_member(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conv and user_id = (select auth.uid())
  ) or exists (
    select 1 from public.conversations c
    join public.space_members sm on sm.space_id = c.space_id
    where c.id = p_conv and sm.user_id = (select auth.uid())
      and (
        coalesce(c.is_private, false) = false
        or coalesce(c.password_hash, '') = ''
        or sm.role in ('owner', 'admin')
        or exists (
          select 1 from public.space_channel_unlocks u
          where u.conversation_id = p_conv and u.user_id = (select auth.uid())
        )
      )
  );
$$;

create or replace function public.space_set_appearance(
  p_space uuid, p_icon_url text default null, p_banner_url text default null, p_background_url text default null,
  p_icon_color text default null, p_description text default null, p_name text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_space_staff(p_space) then raise exception 'Staff only'; end if;
  update public.spaces set
    icon_url = coalesce(p_icon_url, icon_url),
    banner_url = coalesce(p_banner_url, banner_url),
    background_url = coalesce(p_background_url, background_url),
    icon_color = coalesce(nullif(trim(p_icon_color), ''), icon_color),
    description = case when p_description is null then description else left(trim(p_description), 300) end,
    name = case when p_name is null or trim(p_name) = '' then name else left(trim(p_name), 64) end
  where id = p_space;
end;
$$;

create or replace function public.space_clear_media(p_space uuid, p_which text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_space_staff(p_space) then raise exception 'Staff only'; end if;
  if p_which = 'icon' then update public.spaces set icon_url = null where id = p_space;
  elsif p_which = 'banner' then update public.spaces set banner_url = null where id = p_space;
  elsif p_which = 'background' then update public.spaces set background_url = null where id = p_space;
  else raise exception 'bad which';
  end if;
end;
$$;

create or replace function public.space_create_invite(
  p_space uuid, p_label text default null, p_max_uses int default null, p_expires_hours int default null, p_code text default null
) returns public.space_invites language plpgsql security definer set search_path = '' as $$
declare row public.space_invites; code text;
begin
  if not public.is_space_staff(p_space) then raise exception 'Staff only'; end if;
  code := coalesce(nullif(lower(trim(p_code)), ''), substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  if code !~ '^[a-z0-9-]{3,32}$' then raise exception 'Invite code must be 3–32 letters, numbers or dashes'; end if;
  insert into public.space_invites (space_id, code, label, created_by, max_uses, expires_at)
  values (p_space, code, nullif(left(trim(coalesce(p_label, '')), 40), ''), auth.uid(), p_max_uses,
    case when p_expires_hours is null or p_expires_hours <= 0 then null else now() + make_interval(hours => p_expires_hours) end)
  returning * into row;
  return row;
end;
$$;

create or replace function public.space_revoke_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select space_id into sid from public.space_invites where id = p_invite;
  if sid is null then raise exception 'Invite not found'; end if;
  if not public.is_space_staff(sid) then raise exception 'Staff only'; end if;
  update public.space_invites set revoked_at = now() where id = p_invite and revoked_at is null;
end;
$$;

create or replace function public.space_set_vanity(p_space uuid, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare c text := nullif(lower(trim(p_code)), '');
begin
  if public.space_role(p_space) <> 'owner' then raise exception 'Owner only'; end if;
  if c is not null and c !~ '^[a-z0-9-]{3,32}$' then raise exception 'Vanity must be 3–32 letters, numbers or dashes'; end if;
  update public.spaces set vanity_code = c where id = p_space;
exception when unique_violation then raise exception 'That vanity code is taken';
end;
$$;

create or replace function public.join_space(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid; inv public.space_invites%rowtype; raw text := lower(trim(coalesce(p_code, '')));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  raw := split_part(raw, '/', array_length(string_to_array(raw, '/'), 1));
  select id into sid from public.spaces where invite_code = raw or vanity_code = raw limit 1;
  if sid is null then
    select * into inv from public.space_invites where code = raw and revoked_at is null limit 1;
    if inv.id is null then raise exception 'Invite code not found'; end if;
    if inv.expires_at is not null and inv.expires_at < now() then raise exception 'This invite has expired'; end if;
    if inv.max_uses is not null and inv.uses >= inv.max_uses then raise exception 'This invite has been used up'; end if;
    sid := inv.space_id;
    update public.space_invites set uses = uses + 1 where id = inv.id;
  end if;
  insert into public.space_members (space_id, user_id) values (sid, auth.uid()) on conflict do nothing;
  return sid;
end;
$$;
