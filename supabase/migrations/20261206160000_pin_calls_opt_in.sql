begin;
alter table public.user_privacy add column if not exists pin_calls_enabled boolean not null default false;
grant select, insert, update (pin_calls_enabled, server_call_join) on public.user_privacy to authenticated;

create or replace function public.pin_calls_enabled(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_privacy where user_id=p_user and pin_calls_enabled)
$$;
revoke all on function public.pin_calls_enabled(uuid) from public, anon, authenticated;

create or replace function public.pin_call_create(p_source uuid, p_server uuid, p_pin text, p_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); room uuid;
begin
 if not public.pin_calls_enabled(u) then raise exception 'Enable PIN-protected calls in Privacy settings first'; end if;
 if u is null or public.is_banned() or (p_source is not null and not public.is_conversation_member(p_source))
   or (p_server is not null and not public.pin_call_server_member(p_server,u))
   then raise exception 'Call unavailable'; end if;
 if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'Use a four-digit PIN'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if (select count(*) from public.pin_call_rooms where host_id=u and expires_at>now())>=5 then raise exception 'Close an open PIN room first'; end if;
 insert into public.conversations(kind,name,created_by) values('group',coalesce(nullif(left(trim(p_name),64),''),'Group call'),u) returning id into room;
 insert into public.conversation_members(conversation_id,user_id) values(room,u);
 insert into public.pin_call_rooms(id,host_id,source_id,server_id,server_room,pin_hash) values(room,u,p_source,p_server,p_server is not null,extensions.crypt(p_pin,extensions.gen_salt('bf')));
 return room;
end $$;

create or replace function public.pin_call_invite(p_room uuid, p_username text) returns void
language plpgsql security definer set search_path='' as $$
declare r public.pin_call_rooms; target uuid;
begin
 select * into r from public.pin_call_rooms where id=p_room and host_id=auth.uid() and expires_at>now() for update;
 if not found or not public.pin_calls_enabled(auth.uid()) or public.is_banned() or r.server_room then raise exception 'Room unavailable'; end if;
 select id into target from public.profiles where lower(username)=lower(trim(leading '@' from trim(p_username)));
 if not public.pin_calls_enabled(target) then raise exception 'This account is unavailable for PIN calls'; end if;
 if target is null or target=r.host_id or public.is_blocked_between(target,r.host_id)
   or not (exists(select 1 from public.friendships where status='accepted' and
      ((requester_id=target and addressee_id=r.host_id) or (addressee_id=target and requester_id=r.host_id)))
    or (public.is_conversation_member(r.source_id) and exists(select 1 from public.conversation_members m where m.conversation_id=r.source_id and m.user_id=target))
   ) then raise exception 'Choose a friend or a member of the original group chat'; end if;
 insert into public.pin_call_guests(room_id,user_id,invited) values(p_room,target,true) on conflict do nothing;
end $$;

create or replace function public.pin_call_visible(r public.pin_call_rooms) returns boolean
language sql stable security definer set search_path='' as $$
 select public.pin_calls_enabled(auth.uid()) and public.pin_calls_enabled(r.host_id) and r.host_id is not null and r.expires_at>now() and not public.is_banned() and
 (r.host_id=auth.uid() or (not public.is_blocked_between(auth.uid(),r.host_id) and
 case when not r.server_room then exists(select 1 from public.pin_call_guests g where g.room_id=r.id and g.user_id=auth.uid() and g.invited)
 else public.pin_call_server_member(r.server_id,auth.uid()) and public.pin_call_server_member(r.server_id,r.host_id) end))
$$;
commit;
