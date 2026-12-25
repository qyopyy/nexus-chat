-- Ban appeals (v1.98.0): a banned user can file ONE open appeal from the
-- banned screen; staff (rank >= 2) read the queue and mark appeals
-- reviewed/dismissed. Reviewing an appeal does NOT unban anyone — staff
-- unban through the existing member tools; the appeal is the paper trail.
-- All access goes through SECURITY DEFINER RPCs (no direct table grants),
-- mirroring the admin RPC style used elsewhere.

create table if not exists public.ban_appeals (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  reason      text not null check (char_length(reason) between 10 and 2000),
  status      text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at  timestamptz not null default now(),
  handled_by  uuid references public.profiles (id) on delete set null,
  handled_at  timestamptz
);

create index if not exists ban_appeals_status_idx on public.ban_appeals (status, created_at desc);
create index if not exists ban_appeals_user_idx on public.ban_appeals (user_id, created_at desc);

alter table public.ban_appeals enable row level security;
-- No policies: the table is reachable only through the RPCs below.

create or replace function public.submit_ban_appeal(p_reason text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_until timestamptz;
  v_id bigint;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select banned_until into v_until from public.profiles where id = v_uid;
  if v_until is null or v_until <= now() then
    raise exception 'account is not banned';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 10 then
    raise exception 'appeal is too short';
  end if;
  if exists (select 1 from public.ban_appeals where user_id = v_uid and status = 'open') then
    raise exception 'you already have an open appeal';
  end if;
  insert into public.ban_appeals (user_id, reason)
  values (v_uid, left(trim(p_reason), 2000))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.my_ban_appeals()
returns table (id bigint, reason text, status text, created_at timestamptz, handled_at timestamptz)
language sql
security definer
set search_path = public
as $$
  select a.id, a.reason, a.status, a.created_at, a.handled_at
  from public.ban_appeals a
  where a.user_id = auth.uid()
  order by a.created_at desc
  limit 10;
$$;

create or replace function public.list_ban_appeals(p_status text default 'open')
returns table (id bigint, user_id uuid, username text, reason text, status text, created_at timestamptz, handled_by uuid, handled_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.my_rank() < 2 then
    raise exception 'staff only';
  end if;
  return query
    select a.id, a.user_id, p.username, a.reason, a.status, a.created_at, a.handled_by, a.handled_at
    from public.ban_appeals a
    join public.profiles p on p.id = a.user_id
    where p_status = 'all' or a.status = p_status
    order by a.created_at desc
    limit 100;
end;
$$;

create or replace function public.review_ban_appeal(p_id bigint, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.my_rank() < 2 then
    raise exception 'staff only';
  end if;
  if p_status not in ('reviewed','dismissed') then
    raise exception 'invalid status';
  end if;
  update public.ban_appeals
  set status = p_status, handled_by = auth.uid(), handled_at = now()
  where id = p_id and status = 'open';
end;
$$;

revoke all on function public.submit_ban_appeal(text) from public;
revoke all on function public.my_ban_appeals() from public;
revoke all on function public.list_ban_appeals(text) from public;
revoke all on function public.review_ban_appeal(bigint, text) from public;
grant execute on function public.submit_ban_appeal(text) to authenticated;
grant execute on function public.my_ban_appeals() to authenticated;
grant execute on function public.list_ban_appeals(text) to authenticated;
grant execute on function public.review_ban_appeal(bigint, text) to authenticated;
