alter table public.riftforge_accounts
  add column if not exists banned boolean not null default false,
  add column if not exists banned_until timestamptz,
  add column if not exists timeout_until timestamptz;

create table if not exists public.riftforge_mod_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  username text not null,
  kind text not null check (kind in ('afk', 'timeout', 'tempban', 'ban', 'unban')),
  detail text,
  until timestamptz,
  actor_id uuid,
  created_at timestamptz not null default now()
);

alter table public.riftforge_mod_log enable row level security;
drop policy if exists "riftforge mod feed" on public.riftforge_mod_log;
create policy "riftforge mod feed" on public.riftforge_mod_log for select to authenticated
  using (public.my_rank() >= 3);

create or replace function public.riftforge_log_afk()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  select username into name from public.profiles where id = auth.uid();
  insert into public.riftforge_mod_log (user_id, username, kind, detail, actor_id)
  values (auth.uid(), coalesce(name, 'player'), 'afk', 'Removed from a match after 5 minutes without moving or using an input.', auth.uid());
end;
$$;

create or replace function public.riftforge_moderate(p_username text, p_kind text, p_minutes int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
  name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
  mins int := greatest(0, coalesce(p_minutes, 0));
  until_at timestamptz;
begin
  if public.my_rank() < 3 then
    raise exception 'Only an admin can ban or time out a player';
  end if;
  if p_kind not in ('timeout', 'tempban', 'ban', 'unban') then
    raise exception 'Unknown action';
  end if;
  select id into who from public.profiles where lower(username) = name limit 1;
  if who is null then
    raise exception 'No Nexus account with that username';
  end if;
  insert into public.riftforge_accounts (user_id) values (who) on conflict (user_id) do nothing;
  until_at := case when mins > 0 then now() + make_interval(mins => mins) else null end;
  if p_kind = 'timeout' then
    update public.riftforge_accounts set timeout_until = coalesce(until_at, now() + interval '10 minutes'), updated_at = now() where user_id = who;
  elsif p_kind = 'tempban' then
    update public.riftforge_accounts set banned = true, banned_until = coalesce(until_at, now() + interval '1 day'), updated_at = now() where user_id = who;
  elsif p_kind = 'ban' then
    update public.riftforge_accounts set banned = true, banned_until = null, updated_at = now() where user_id = who;
    until_at := null;
  else
    update public.riftforge_accounts set banned = false, banned_until = null, timeout_until = null, updated_at = now() where user_id = who;
    until_at := null;
  end if;
  insert into public.riftforge_mod_log (user_id, username, kind, detail, until, actor_id)
  values (who, name, p_kind, p_kind, until_at, auth.uid());
end;
$$;

create or replace function public.riftforge_mod_feed()
returns table (id bigint, username text, kind text, detail text, until timestamptz, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.username, l.kind, l.detail, l.until, l.created_at
  from public.riftforge_mod_log l
  where public.my_rank() >= 3
  order by l.created_at desc
  limit 40;
$$;

grant execute on function public.riftforge_log_afk() to authenticated;
grant execute on function public.riftforge_moderate(text, text, int) to authenticated;
grant execute on function public.riftforge_mod_feed() to authenticated;
