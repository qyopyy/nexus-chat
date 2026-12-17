alter table public.live_streams add column if not exists like_count int not null default 0;
alter table public.live_streams add column if not exists chat_on boolean not null default true;
alter table public.live_chat add column if not exists deleted_at timestamptz;
alter table public.live_chat add column if not exists deleted_by uuid;

create table if not exists public.live_likes (
  stream_id uuid not null references public.live_streams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (stream_id, user_id)
);
create table if not exists public.live_mods (
  host_id uuid not null references public.profiles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (host_id, user_id)
);
create table if not exists public.live_bans (
  host_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  banned_by uuid,
  reason text check (reason is null or char_length(reason) <= 200),
  until timestamptz,
  created_at timestamptz not null default now(),
  primary key (host_id, user_id)
);
create table if not exists public.live_mod_log (
  id bigserial primary key,
  stream_id uuid,
  actor_id uuid,
  action text not null,
  target_user uuid,
  message_body text,
  created_at timestamptz not null default now()
);

alter table public.live_likes enable row level security;
alter table public.live_mods enable row level security;
alter table public.live_bans enable row level security;
alter table public.live_mod_log enable row level security;
revoke all on public.live_likes, public.live_mods, public.live_bans, public.live_mod_log from anon, authenticated;
grant select on public.live_likes to authenticated;
grant select on public.live_mods to authenticated;
drop policy if exists live_likes_read on public.live_likes;
create policy live_likes_read on public.live_likes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists live_mods_read on public.live_mods;
create policy live_mods_read on public.live_mods for select to authenticated using (true);

create or replace function public.live_is_banned(p_host uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.live_bans b
    where b.user_id = p_user and b.host_id in (p_host, '00000000-0000-0000-0000-000000000000'::uuid)
      and (b.until is null or b.until > now())
  );
$$;
revoke all on function public.live_is_banned(uuid, uuid) from public, anon, authenticated;

create or replace function public.live_can_moderate(p_stream uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.host_id = (select auth.uid())
        or exists (select 1 from public.live_mods m where m.host_id = s.host_id and m.user_id = (select auth.uid()))
        or public.my_rank() >= 2
    from public.live_streams s where s.id = p_stream
  ), false);
$$;
revoke all on function public.live_can_moderate(uuid) from public, anon;
grant execute on function public.live_can_moderate(uuid) to authenticated;

create or replace function public.live_can_chat(p_stream uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.status = 'live'
       and (s.chat_on or public.live_can_moderate(p_stream))
       and not public.live_is_banned(s.host_id, (select auth.uid()))
       and coalesce((select p.banned_until is null or p.banned_until < now() from public.profiles p where p.id = (select auth.uid())), true)
    from public.live_streams s where s.id = p_stream
  ), false);
$$;
revoke all on function public.live_can_chat(uuid) from public, anon;
grant execute on function public.live_can_chat(uuid) to authenticated;

drop policy if exists live_chat_insert on public.live_chat;
create policy live_chat_insert on public.live_chat for insert to authenticated
  with check (author_id = (select auth.uid()) and public.live_can_chat(stream_id));

create or replace function public.live_toggle_like(p_stream uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare liked boolean; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.live_streams where id = p_stream and status = 'live') then raise exception 'This stream has ended'; end if;
  if exists (select 1 from public.live_likes where stream_id = p_stream and user_id = auth.uid()) then
    delete from public.live_likes where stream_id = p_stream and user_id = auth.uid();
    liked := false;
  else
    insert into public.live_likes (stream_id, user_id) values (p_stream, auth.uid());
    liked := true;
  end if;
  update public.live_streams set like_count = (select count(*) from public.live_likes where stream_id = p_stream) where id = p_stream returning like_count into n;
  return jsonb_build_object('liked', liked, 'count', n);
end;
$$;

create or replace function public.live_public(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'likes', s.like_count,
    'started_at', s.started_at, 'host', coalesce(p.display_name, p.username), 'host_username', p.username)
  from public.live_streams s join public.profiles p on p.id = s.host_id where s.id = p_id;
$$;
revoke all on function public.live_public(uuid) from public;
grant execute on function public.live_public(uuid) to anon, authenticated;

create or replace function public.live_delete_msg(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.live_chat;
begin
  select * into m from public.live_chat where id = p_id;
  if not found then raise exception 'Message not found'; end if;
  if m.author_id <> auth.uid() and not public.live_can_moderate(m.stream_id) then raise exception 'Not allowed'; end if;
  insert into public.live_mod_log (stream_id, actor_id, action, target_user, message_body) values (m.stream_id, auth.uid(), 'delete_message', m.author_id, m.body);
  update public.live_chat set body = '[message removed]', deleted_at = now(), deleted_by = auth.uid() where id = p_id;
end;
$$;

create or replace function public.live_ban(p_stream uuid, p_user uuid, p_minutes int default null, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if not public.live_can_moderate(p_stream) then raise exception 'Not allowed'; end if;
  select host_id into h from public.live_streams where id = p_stream;
  if p_user = h then raise exception 'You can''t ban the host'; end if;
  if (select public.role_rank(site_role) from public.profiles where id = p_user) >= 2 and public.my_rank() < 3 then raise exception 'You can''t ban staff'; end if;
  insert into public.live_bans (host_id, user_id, banned_by, reason, until)
  values (h, p_user, auth.uid(), left(p_reason, 200), case when p_minutes is null then null else now() + make_interval(mins => p_minutes) end)
  on conflict (host_id, user_id) do update set banned_by = excluded.banned_by, reason = excluded.reason, until = excluded.until, created_at = now();
  insert into public.live_mod_log (stream_id, actor_id, action, target_user) values (p_stream, auth.uid(), case when p_minutes is null then 'ban' else 'timeout' end, p_user);
end;
$$;

create or replace function public.live_unban(p_stream uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if not public.live_can_moderate(p_stream) then raise exception 'Not allowed'; end if;
  select host_id into h from public.live_streams where id = p_stream;
  delete from public.live_bans where host_id = h and user_id = p_user;
  insert into public.live_mod_log (stream_id, actor_id, action, target_user) values (p_stream, auth.uid(), 'unban', p_user);
end;
$$;

create or replace function public.live_set_mod(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_user = auth.uid() then raise exception 'You are already the host'; end if;
  if p_on then
    insert into public.live_mods (host_id, user_id) values (auth.uid(), p_user) on conflict do nothing;
  else
    delete from public.live_mods where host_id = auth.uid() and user_id = p_user;
  end if;
end;
$$;

create or replace function public.live_set_chat(p_stream uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.live_can_moderate(p_stream) then raise exception 'Not allowed'; end if;
  update public.live_streams set chat_on = p_on where id = p_stream;
end;
$$;

create or replace function public.admin_live_streams(p_limit int default 40)
returns table (id uuid, title text, status text, host_id uuid, host text, started_at timestamptz, ended_at timestamptz, viewer_peak int, likes int, messages bigint, chat_on boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query
  select s.id, s.title, s.status, s.host_id, coalesce(p.display_name, p.username), s.started_at, s.ended_at, s.viewer_peak, s.like_count,
         (select count(*) from public.live_chat c where c.stream_id = s.id), s.chat_on
  from public.live_streams s join public.profiles p on p.id = s.host_id
  order by (s.status = 'live') desc, s.started_at desc limit least(greatest(p_limit, 1), 200);
end;
$$;

create or replace function public.admin_live_chat(p_stream uuid, p_limit int default 150)
returns table (id bigint, author_id uuid, author text, body text, created_at timestamptz, deleted_at timestamptz, banned boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query
  select c.id, c.author_id, coalesce(p.display_name, p.username), c.body, c.created_at, c.deleted_at,
         public.live_is_banned((select host_id from public.live_streams where id = p_stream), c.author_id)
  from public.live_chat c join public.profiles p on p.id = c.author_id
  where c.stream_id = p_stream order by c.id desc limit least(greatest(p_limit, 1), 500);
end;
$$;

create or replace function public.admin_live_ban(p_user uuid, p_minutes int default null, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if (select public.role_rank(site_role) from public.profiles where id = p_user) >= 3 then raise exception 'You can''t ban an admin'; end if;
  insert into public.live_bans (host_id, user_id, banned_by, reason, until)
  values ('00000000-0000-0000-0000-000000000000', p_user, auth.uid(), left(p_reason, 200), case when p_minutes is null then null else now() + make_interval(mins => p_minutes) end)
  on conflict (host_id, user_id) do update set banned_by = excluded.banned_by, reason = excluded.reason, until = excluded.until, created_at = now();
  perform public.log_admin(p_user, 'live_ban', jsonb_build_object('minutes', p_minutes));
end;
$$;

create or replace function public.admin_live_unban(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  delete from public.live_bans where host_id = '00000000-0000-0000-0000-000000000000' and user_id = p_user;
  perform public.log_admin(p_user, 'live_unban', '{}'::jsonb);
end;
$$;

create or replace function public.admin_live_bans()
returns table (user_id uuid, username text, reason text, until timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query select b.user_id, p.username, b.reason, b.until, b.created_at
  from public.live_bans b join public.profiles p on p.id = b.user_id
  where b.host_id = '00000000-0000-0000-0000-000000000000' and (b.until is null or b.until > now()) order by b.created_at desc;
end;
$$;

revoke all on function public.live_toggle_like(uuid), public.live_delete_msg(bigint), public.live_ban(uuid, uuid, int, text), public.live_unban(uuid, uuid),
  public.live_set_mod(uuid, boolean), public.live_set_chat(uuid, boolean), public.admin_live_streams(int), public.admin_live_chat(uuid, int),
  public.admin_live_ban(uuid, int, text), public.admin_live_unban(uuid), public.admin_live_bans() from public, anon;
grant execute on function public.live_toggle_like(uuid), public.live_delete_msg(bigint), public.live_ban(uuid, uuid, int, text), public.live_unban(uuid, uuid),
  public.live_set_mod(uuid, boolean), public.live_set_chat(uuid, boolean), public.admin_live_streams(int), public.admin_live_chat(uuid, int),
  public.admin_live_ban(uuid, int, text), public.admin_live_unban(uuid), public.admin_live_bans() to authenticated;
