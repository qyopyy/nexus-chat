create table if not exists public.isrc_codes (
  code        text primary key check (code ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  yy          int not null,
  seq         int not null,
  title       text check (char_length(title) <= 200),
  artist      text check (char_length(artist) <= 200),
  assigned_to uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists isrc_codes_user_idx on public.isrc_codes (assigned_to, created_at desc);
create index if not exists isrc_codes_year_idx on public.isrc_codes (yy, seq desc);
alter table public.isrc_codes enable row level security;
create policy "isrc read" on public.isrc_codes for select to authenticated using (assigned_to = (select auth.uid()) or public.can_review());

create or replace function public.isrc_config()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'prefix', coalesce((select value from public.dist_settings where key = 'isrc_prefix'), 'QT6HV'),
    'next', coalesce((select value from public.dist_settings where key = 'isrc_next'), '1'),
    'allowed', public.my_tier() >= 3 or public.can_review(),
    'admin', public.my_rank() >= 3,
    'order_webhook', case when public.my_rank() >= 3 then (select value from public.dist_settings where key = 'order_webhook') end);
$$;
create or replace function public.set_isrc_config(p_prefix text, p_next int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_prefix !~ '^[A-Z]{2}[A-Z0-9]{3}$' then raise exception 'Prefix looks like QT6HV (country + registrant)'; end if;
  if p_next < 1 or p_next > 99999 then raise exception 'Next number is 1–99999'; end if;
  insert into public.dist_settings (key, value) values ('isrc_prefix', p_prefix), ('isrc_next', p_next::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;
create or replace function public.set_order_webhook(p_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if coalesce(p_url, '') = '' then
    update public.dist_settings set value = '', updated_at = now() where key = 'order_webhook';
    return;
  end if;
  if p_url !~ '^https://' then raise exception 'Webhook URL must start with https://'; end if;
  insert into public.dist_settings (key, value) values ('order_webhook', p_url)
  on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;
create or replace function public.generate_isrc(p_title text default null, p_artist text default null, p_count int default 1)
returns setof public.isrc_codes language plpgsql security definer set search_path = '' as $$
declare
  pre text := coalesce((select value from public.dist_settings where key = 'isrc_prefix'), 'QT6HV');
  v_yy int := extract(year from now())::int % 100;
  s int;
  c text;
  made int := 0;
begin
  if not (public.my_tier() >= 3 or public.can_review()) then raise exception 'Audia ISRC codes come with Music Distribution — open Premium'; end if;
  if p_count < 1 or p_count > 50 then raise exception 'Generate 1–50 codes at a time'; end if;
  perform pg_advisory_xact_lock(hashtext('nexus-isrc'));
  s := greatest(coalesce((select max(i.seq) from public.isrc_codes i where i.yy = v_yy and i.code like pre || '%'), 0) + 1,
                coalesce((select value::int from public.dist_settings where key = 'isrc_next'), 1));
  while made < p_count loop
    if s > 99999 then raise exception 'No ISRC numbers left for this year'; end if;
    c := pre || lpad(v_yy::text, 2, '0') || lpad(s::text, 5, '0');
    if not exists (select 1 from public.isrc_codes i where i.code = c) and not exists (select 1 from public.dist_tracks t where t.isrc = c) then
      insert into public.isrc_codes (code, yy, seq, title, artist, assigned_to) values (c, v_yy, s, nullif(trim(coalesce(p_title, '')), ''), nullif(trim(coalesce(p_artist, '')), ''), auth.uid());
      made := made + 1;
      return query select * from public.isrc_codes i where i.code = c;
    end if;
    s := s + 1;
  end loop;
end;
$$;

create table if not exists public.chat_webhooks (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  created_by      uuid not null references public.profiles (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 80),
  token           text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  uses            int not null default 0,
  created_at      timestamptz not null default now()
);
create index if not exists chat_webhooks_conv_idx on public.chat_webhooks (conversation_id);
create index if not exists chat_webhooks_creator_idx on public.chat_webhooks (created_by);
alter table public.chat_webhooks enable row level security;
create policy "webhooks read" on public.chat_webhooks for select to authenticated using (public.is_conversation_member(conversation_id));
create policy "webhooks insert" on public.chat_webhooks for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_conversation_member(conversation_id) and not public.is_banned());
create policy "webhooks remove" on public.chat_webhooks for delete to authenticated using (created_by = (select auth.uid()) or public.my_rank() >= 3);

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.expired_messages(int) from authenticated;
revoke execute on function public.dm_between(uuid, uuid) from authenticated;
revoke execute on function public.bot_say(uuid, uuid, text) from authenticated;
