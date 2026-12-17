create table if not exists public.pstn_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  min_rank int not null default 4,
  daily_minutes int not null default 120,
  max_call_minutes int not null default 60
);
insert into public.pstn_settings (id) values (true) on conflict do nothing;
alter table public.pstn_settings enable row level security;
drop policy if exists pstn_settings_read on public.pstn_settings;
create policy pstn_settings_read on public.pstn_settings for select using (public.my_rank() >= 3);

create table if not exists public.pstn_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  to_number text not null check (to_number ~ '^\+[1-9][0-9]{7,14}$'),
  status text not null default 'created' check (status in ('created','connecting','completed','failed','busy','no-answer','canceled')),
  call_sid text,
  duration_s int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pstn_calls_user_day on public.pstn_calls (user_id, created_at desc);
alter table public.pstn_calls enable row level security;
drop policy if exists pstn_calls_own on public.pstn_calls;
create policy pstn_calls_own on public.pstn_calls for select using (user_id = auth.uid() or public.my_rank() >= 3);

create or replace function public.pstn_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.pstn_settings; used int; rank int;
begin
  if auth.uid() is null then return jsonb_build_object('allowed', false, 'reason', 'Sign in first'); end if;
  select * into s from public.pstn_settings where id;
  rank := public.my_rank();
  select coalesce(sum(greatest(duration_s, 0)), 0) into used from public.pstn_calls
    where user_id = auth.uid() and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if not s.enabled then return jsonb_build_object('allowed', false, 'reason', 'Calling real numbers is switched off'); end if;
  if rank < s.min_rank then return jsonb_build_object('allowed', false, 'reason', 'Calling real numbers is limited to ' || case when s.min_rank >= 4 then 'the owner' else 'staff' end); end if;
  return jsonb_build_object('allowed', true, 'used_minutes', used / 60, 'daily_minutes', s.daily_minutes);
end $$;

create or replace function public.pstn_begin(p_to text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.pstn_settings; st jsonb; used int; rid uuid; d text;
begin
  st := public.pstn_status();
  if not (st->>'allowed')::boolean then return st; end if;
  select * into s from public.pstn_settings where id;
  if p_to !~ '^\+[1-9][0-9]{7,14}$' then return jsonb_build_object('allowed', false, 'reason', 'That is not a valid phone number'); end if;
  d := substr(p_to, 2);
  if d ~ '^(1900|1976|449|4470|44843|44844|44845|44871|44872|44873|44981|44982|44983|882|883|881|870|871|872|873|874|878|979)' then
    return jsonb_build_object('allowed', false, 'reason', 'That kind of number (premium-rate or satellite) is blocked');
  end if;
  select coalesce(sum(greatest(duration_s, 0)), 0) into used from public.pstn_calls
    where user_id = auth.uid() and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if used >= s.daily_minutes * 60 then return jsonb_build_object('allowed', false, 'reason', 'Daily call limit reached'); end if;
  if (select count(*) from public.pstn_calls where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 5 then
    return jsonb_build_object('allowed', false, 'reason', 'Slow down a little');
  end if;
  insert into public.pstn_calls (user_id, to_number) values (auth.uid(), p_to) returning id into rid;
  return jsonb_build_object('allowed', true, 'id', rid, 'max_seconds', s.max_call_minutes * 60);
end $$;

create or replace function public.pstn_set(p_enabled boolean, p_min_rank int, p_daily_minutes int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 4 then raise exception 'Owner only'; end if;
  update public.pstn_settings set enabled = p_enabled, min_rank = greatest(3, least(4, p_min_rank)), daily_minutes = greatest(1, least(1440, p_daily_minutes)) where id;
end $$;

revoke all on function public.pstn_status() from public, anon;
revoke all on function public.pstn_begin(text) from public, anon;
revoke all on function public.pstn_set(boolean, int, int) from public, anon;
grant execute on function public.pstn_status() to authenticated;
grant execute on function public.pstn_begin(text) to authenticated;
grant execute on function public.pstn_set(boolean, int, int) to authenticated;
