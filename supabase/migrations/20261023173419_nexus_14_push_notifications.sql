create extension if not exists pg_net with schema extensions;

alter table public.conversation_members add column if not exists muted boolean not null default false;

create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('web', 'fcm')),
  endpoint    text not null unique check (char_length(endpoint) <= 1000),
  p256dh      text check (char_length(p256dh) <= 200),
  auth        text check (char_length(auth) <= 100),
  platform    text check (char_length(platform) <= 40),
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

create policy "push own read" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "push own insert" on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "push own update" on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "push own remove" on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

create table if not exists public.push_config (
  id         int primary key check (id = 1),
  secret     text not null,
  vapid_public  text,
  vapid_private text,
  fcm_service_account text,
  updated_at timestamptz not null default now()
);
alter table public.push_config enable row level security;

create or replace function public.set_conversation_muted(p_conv uuid, p_muted boolean)
returns void language sql security definer set search_path = '' as $$
  update public.conversation_members set muted = p_muted where conversation_id = p_conv and user_id = (select auth.uid());
$$;

create or replace function public.notify_new_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cfg public.push_config;
begin
  if new.deleted_at is not null then return new; end if;
  select * into cfg from public.push_config where id = 1;
  if cfg.secret is null then return new; end if;
  perform net.http_post(
    url := 'https://fcnabeudhdlugruqzezn.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
    body := jsonb_build_object('message_id', new.id),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end;
$$;

create trigger messages_push after insert on public.messages
  for each row execute function public.notify_new_message();

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
