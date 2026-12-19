create or replace function public.log_admin(p_target uuid, p_action text, p_detail jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 and not public.can_review() then raise exception 'Staff only'; end if;
  insert into public.admin_actions (actor_id, target_id, action, detail) values (auth.uid(), p_target, p_action, p_detail);
end;
$$;

alter table public.profiles add column if not exists premium_tier text check (premium_tier in ('lighting','premium','dist','dist_pro','dist_video'));
alter table public.profiles add column if not exists premium_until timestamptz;
alter table public.profiles add column if not exists is_bot boolean not null default false;

create or replace function public.tier_rank(t text)
returns int language sql immutable set search_path = '' as $$
  select case t when 'lighting' then 1 when 'premium' then 2 when 'dist' then 3 when 'dist_pro' then 4 when 'dist_video' then 5 else 0 end;
$$;
create or replace function public.tier_of(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select case when public.rank_of(p_user) >= 3 then 5
              else coalesce((select case when premium_until > now() then public.tier_rank(premium_tier) else 0 end from public.profiles where id = p_user), 0) end;
$$;
create or replace function public.my_tier()
returns int language sql stable security definer set search_path = '' as $$
  select public.tier_of((select auth.uid()));
$$;

create or replace function public.protect_profile_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.site_role is distinct from old.site_role
     or new.banned_until is distinct from old.banned_until
     or new.ban_reason is distinct from old.ban_reason
     or new.muted_until is distinct from old.muted_until
     or new.mute_reason is distinct from old.mute_reason
     or new.member_no is distinct from old.member_no
     or new.username is distinct from old.username
     or new.view_count is distinct from old.view_count
     or new.like_count is distinct from old.like_count
     or new.premium_tier is distinct from old.premium_tier
     or new.premium_until is distinct from old.premium_until
     or new.is_bot is distinct from old.is_bot
     or new.id is distinct from old.id
     or new.created_at is distinct from old.created_at then
    raise exception 'You are not allowed to change that';
  end if;
  if public.my_tier() < 1 and (
       (new.profile_effect is distinct from old.profile_effect and new.profile_effect is not null and new.profile_effect <> 'none')
    or (new.profile_border is distinct from old.profile_border and new.profile_border is not null and new.profile_border <> 'none')
    or (new.profile_theme is distinct from old.profile_theme and new.profile_theme is not null and new.profile_theme <> 'none')) then
    raise exception 'Profile animations, borders and themes come with Nexus Lighting — open Premium to get it';
  end if;
  return new;
end;
$$;

create table if not exists public.premium_orders (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  tier        text not null check (tier in ('lighting','premium','dist','dist_pro','dist_video')),
  months      int not null check (months in (1, 3, 6, 12)),
  amount_usd  numeric(8, 2) not null,
  status      text not null default 'pending' check (status in ('pending','awaiting_payment','paid','fulfilled','cancelled')),
  note        text check (char_length(note) <= 500),
  handled_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists premium_orders_user_idx on public.premium_orders (user_id, created_at desc);
create index if not exists premium_orders_status_idx on public.premium_orders (status, created_at desc);
create index if not exists premium_orders_handler_idx on public.premium_orders (handled_by);
alter table public.premium_orders enable row level security;
create policy "orders read" on public.premium_orders for select to authenticated using (user_id = (select auth.uid()) or public.my_rank() >= 3);

create or replace function public.tier_price(t text)
returns numeric language sql immutable set search_path = '' as $$
  select case t when 'lighting' then 3.99 when 'premium' then 5.99 when 'dist' then 19.99 when 'dist_pro' then 49.99 when 'dist_video' then 59.99 end;
$$;
create or replace function public.tier_name(t text)
returns text language sql immutable set search_path = '' as $$
  select case t when 'lighting' then 'Nexus Lighting Sub' when 'premium' then 'Nexus Lighting Premium'
    when 'dist' then 'Nexus Lighting Premium + Music Distribution' when 'dist_pro' then 'Nexus Lighting Premium + Music Distribution Pro'
    when 'dist_video' then 'Nexus Lighting Premium + Music Distribution Pro + Official Music Video Distribution' end;
$$;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', b.id, 'authenticated', 'authenticated', b.email, '', '{"provider":"bot","providers":["bot"]}'::jsonb,
       jsonb_build_object('username', b.username, 'display_name', b.display_name), now(), now()
from (values
  ('00000000-0000-4000-8000-00000000b001'::uuid, 'nexusbot@bots.nexus.invalid', 'nexusbot', 'Nexus Bot'),
  ('00000000-0000-4000-8000-00000000b002'::uuid, 'orderbot@bots.nexus.invalid', 'orderbot', 'Order Bot'),
  ('00000000-0000-4000-8000-00000000b003'::uuid, 'musicbot@bots.nexus.invalid', 'musicbot', 'Music Bot')
) as b(id, email, username, display_name)
where not exists (select 1 from auth.users u where u.id = b.id);

update public.profiles set is_bot = true,
  avatar_color = case id when '00000000-0000-4000-8000-00000000b001' then '#5865F2' when '00000000-0000-4000-8000-00000000b002' then '#3BA55D' else '#EB459E' end,
  bio = case id when '00000000-0000-4000-8000-00000000b001' then 'Type /help in any chat.' when '00000000-0000-4000-8000-00000000b002' then 'Premium orders & receipts.' else 'Music commands: /isrc /song /upc' end
where id in ('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000b002', '00000000-0000-4000-8000-00000000b003');

alter table public.messages add column if not exists bot_name text check (char_length(bot_name) <= 80);
create or replace function public.guard_bot_name()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and coalesce(current_setting('nexus.admin_write', true), '') <> 'on' then new.bot_name := null; end if;
  return new;
end;
$$;
create trigger messages_guard_bot_name before insert on public.messages for each row execute function public.guard_bot_name();

create or replace function public.dm_between(a uuid, b uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  conv uuid;
begin
  select c.id into conv from public.conversations c
  join public.conversation_members x on x.conversation_id = c.id and x.user_id = a
  join public.conversation_members y on y.conversation_id = c.id and y.user_id = b
  where c.kind = 'dm' limit 1;
  if conv is null then
    insert into public.conversations (kind, created_by) values ('dm', a) returning id into conv;
    insert into public.conversation_members (conversation_id, user_id) values (conv, a), (conv, b);
  end if;
  return conv;
end;
$$;
create or replace function public.bot_say(p_bot uuid, p_conv uuid, p_text text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  mid uuid;
begin
  insert into public.messages (conversation_id, author_id, content) values (p_conv, p_bot, left(p_text, 4000)) returning id into mid;
  return mid;
end;
$$;
create or replace function public.seller_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce((select id from public.profiles where username = 'qyopy'), (select id from public.profiles where site_role = 'owner' order by created_at limit 1));
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.expired_messages(int) from authenticated;
revoke execute on function public.dm_between(uuid, uuid) from authenticated;
revoke execute on function public.bot_say(uuid, uuid, text) from authenticated;
