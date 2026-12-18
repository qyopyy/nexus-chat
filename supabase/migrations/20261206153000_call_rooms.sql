-- Each room gets a fresh group and signaling topic. Joining never grants access to the originating chat.
begin;
alter table public.user_privacy add column if not exists server_call_join boolean not null default false;
alter table public.user_privacy add column if not exists pin_calls_enabled boolean not null default false;
grant select, insert, update (pin_calls_enabled, server_call_join) on public.user_privacy to authenticated;

create table if not exists public.pin_call_rooms (
  id uuid primary key references public.conversations on delete cascade,
  host_id uuid references public.profiles on delete set null,
  source_id uuid references public.conversations on delete set null,
  server_id uuid references public.spaces on delete set null,
  server_room boolean not null,
  pin_hash text not null,
  expires_at timestamptz not null default (now() + interval '4 hours')
);
create table if not exists public.pin_call_guests (
  room_id uuid not null references public.pin_call_rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  invited boolean not null default false,
  admitted boolean not null default false,
  failures integer not null default 0,
  retry_at timestamptz,
  primary key(room_id,user_id)
);
create index if not exists pin_call_hosts on public.pin_call_rooms(host_id,expires_at);
alter table public.pin_call_rooms enable row level security;
alter table public.pin_call_guests enable row level security;
revoke all on public.pin_call_rooms, public.pin_call_guests from public, anon, authenticated;

create or replace function public.pin_calls_enabled(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_privacy where user_id=p_user and pin_calls_enabled)
$$;
revoke all on function public.pin_calls_enabled(uuid) from public, anon, authenticated;

create or replace function public.pin_call_server_member(p_space uuid, p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.space_members m where m.space_id=p_space and m.user_id=p_user)
 and coalesce((select p.server_call_join from public.user_privacy p where p.user_id=p_user),false)
$$;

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

create or replace function public.pin_call_list() returns table(id uuid,name text,host text,owned boolean,server_name text,admitted boolean)
language sql stable security definer set search_path='' as $$
 select r.id,c.name,p.username,r.host_id=auth.uid(),s.name,r.host_id=auth.uid() or coalesce(g.admitted,false)
 from public.pin_call_rooms r join public.conversations c on c.id=r.id join public.profiles p on p.id=r.host_id
 left join public.spaces s on s.id=r.server_id left join public.pin_call_guests g on g.room_id=r.id and g.user_id=auth.uid()
 where public.pin_call_visible(r) order by r.expires_at desc
$$;

create or replace function public.pin_call_join(p_room uuid,p_pin text) returns text
language plpgsql security definer set search_path='' as $$
declare r public.pin_call_rooms; g public.pin_call_guests; u uuid:=auth.uid();
begin
 select * into r from public.pin_call_rooms where id=p_room for share;
 if not found or not public.pin_call_visible(r) then return 'Room unavailable'; end if;
 if u=r.host_id then return 'ok'; end if;
 insert into public.pin_call_guests(room_id,user_id) values(r.id,u) on conflict do nothing;
 select * into g from public.pin_call_guests where room_id=r.id and user_id=u for update;
 if not g.admitted then
   if g.retry_at>now() then return 'Too many attempts. Try again in 15 minutes.'; end if;
   if p_pin is null or p_pin !~ '^[0-9]{4}$' or extensions.crypt(p_pin,r.pin_hash)<>r.pin_hash then
     update public.pin_call_guests set failures=(g.failures+1)%5,
       retry_at=case when g.failures>=4 then now()+interval '15 minutes' end where room_id=r.id and user_id=u;
     return 'Incorrect four-digit PIN';
   end if;
   update public.pin_call_guests set admitted=true, failures=0,retry_at=null where room_id=r.id and user_id=u;
 end if;
 insert into public.conversation_members(conversation_id,user_id) values(r.id,u) on conflict do nothing;
 return 'ok';
end $$;

create or replace function public.pin_call_close(p_room uuid) returns void
language sql security definer set search_path='' as $$
 update public.pin_call_rooms set expires_at=now() where id=p_room and host_id=auth.uid() and expires_at>now()
$$;

drop policy if exists "read own call invitation" on public.pin_call_guests;
create policy "read own call invitation" on public.pin_call_guests for select to authenticated
 using (user_id=auth.uid() and invited);
grant select on public.pin_call_guests to authenticated;
do $$ begin
  alter publication supabase_realtime add table public.pin_call_guests;
exception when duplicate_object then null;
end $$;

-- Compose with the existing permissive membership policies. Applies to broadcast and presence.
create or replace function public.pin_call_topic_allowed(p_topic text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare r public.pin_call_rooms; conversation uuid;
begin
 if p_topic is null or p_topic not like 'call:%' then return true; end if;
 conversation := substring(p_topic from 6)::uuid;
 select * into r from public.pin_call_rooms where id=conversation;
 if not found then return not public.is_banned() and public.is_conversation_member(conversation); end if;
 return public.pin_call_visible(r) and (r.host_id=auth.uid() or exists
 (select 1 from public.pin_call_guests g where g.room_id=r.id and g.user_id=auth.uid() and g.admitted));
exception when invalid_text_representation then return false;
end $$;

drop policy if exists "PIN call receive" on realtime.messages;
create policy "PIN call receive" on realtime.messages as restrictive for select to authenticated
 using (public.pin_call_topic_allowed((select realtime.topic())));
drop policy if exists "PIN call send" on realtime.messages;
create policy "PIN call send" on realtime.messages as restrictive for insert to authenticated
 with check (public.pin_call_topic_allowed((select realtime.topic())));

revoke all on function public.pin_call_server_member(uuid,uuid),public.pin_call_visible(public.pin_call_rooms),
 public.pin_call_create(uuid,uuid,text,text),public.pin_call_invite(uuid,text),public.pin_call_list(),
 public.pin_call_join(uuid,text),public.pin_call_close(uuid),public.pin_call_topic_allowed(text) from public,anon,authenticated;
grant execute on function public.pin_call_create(uuid,uuid,text,text),public.pin_call_invite(uuid,text),public.pin_call_list(),
 public.pin_call_join(uuid,text),public.pin_call_close(uuid),public.pin_call_topic_allowed(text) to authenticated;
commit;
