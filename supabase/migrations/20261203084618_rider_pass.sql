-- Synth Rider pass and blue check. Players can mark their own pass after buying it.
-- Founders, owners, and admins can grant or remove the pass and the blue check for any account.

create table if not exists public.rider_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  pass boolean not null default false,
  verified boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.rider_profiles enable row level security;

drop policy if exists rider_profiles_select_own on public.rider_profiles;
create policy rider_profiles_select_own
  on public.rider_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.rider_profiles from public, anon;
grant select on public.rider_profiles to authenticated;

create or replace function public.rider_me()
returns table (pass boolean, verified boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return query select false, false;
    return;
  end if;
  return query
    select coalesce(r.pass, false), coalesce(r.verified, false)
    from (select auth.uid() as id) me
    left join public.rider_profiles r on r.user_id = me.id;
end;
$$;

create or replace function public.rider_mark_pass()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in';
  end if;
  insert into public.rider_profiles (user_id, pass)
  values (auth.uid(), true)
  on conflict (user_id) do update set pass = true, updated_at = now();
end;
$$;

create or replace function public.rider_grant(p_username text, p_pass boolean, p_verified boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
begin
  if public.my_rank() < 3 then
    raise exception 'Founders and admins only';
  end if;
  select id into who from public.profiles where lower(username) = lower(trim(coalesce(p_username, '')));
  if who is null then
    raise exception 'No account with that username';
  end if;
  insert into public.rider_profiles (user_id, pass, verified)
  values (who, coalesce(p_pass, false), coalesce(p_verified, false))
  on conflict (user_id) do update set
    pass = coalesce(p_pass, public.rider_profiles.pass),
    verified = coalesce(p_verified, public.rider_profiles.verified),
    updated_at = now();
  perform public.log_admin(who, 'rider_grant', jsonb_build_object('pass', p_pass, 'verified', p_verified));
end;
$$;

revoke all on function public.rider_me() from public, anon;
revoke all on function public.rider_mark_pass() from public, anon;
revoke all on function public.rider_grant(text, boolean, boolean) from public, anon;
grant execute on function public.rider_me() to authenticated;
grant execute on function public.rider_mark_pass() to authenticated;
grant execute on function public.rider_grant(text, boolean, boolean) to authenticated;
