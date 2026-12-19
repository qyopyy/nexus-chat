-- Wump ghost mode and per-friend pin hiding.
-- Not applied by this change. The app keeps working without it:
-- global ghost falls back to clearing your Live pin, and per-friend ghost
-- only hides that friend on your own map until this migration is applied.

alter table public.user_privacy
  add column if not exists wump_ghost boolean not null default false;

comment on column public.user_privacy.wump_ghost is
  'When true, bump_can_see hides this Live pin from everyone. The row stays so the owner can still query nearby.';

create table if not exists public.wump_pin_hide (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  constraint wump_pin_hide_not_self check (user_id <> friend_id)
);

comment on table public.wump_pin_hide is
  'Owner hides their Live pin from one friend. Does not reveal the friend''s location.';

alter table public.wump_pin_hide enable row level security;
alter table public.wump_pin_hide force row level security;

drop policy if exists wump_pin_hide_read on public.wump_pin_hide;
create policy wump_pin_hide_read on public.wump_pin_hide
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.wump_pin_hide from public, anon;
grant select on table public.wump_pin_hide to authenticated;

create or replace function public.wump_set_ghost(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.user_privacy (user_id, wump_ghost)
  values (uid, coalesce(p_on, false))
  on conflict (user_id) do update
    set wump_ghost = excluded.wump_ghost,
        updated_at = now();
  return coalesce(p_on, false);
end;
$$;

revoke all on function public.wump_set_ghost(boolean) from public, anon;
grant execute on function public.wump_set_ghost(boolean) to authenticated;

create or replace function public.wump_set_friend_hide(p_friend uuid, p_hide boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_friend is null or p_friend = uid then
    raise exception 'Pick a friend';
  end if;
  if not public.bump_is_friend(uid, p_friend) then
    raise exception 'You can only hide your pin from friends';
  end if;
  if coalesce(p_hide, false) then
    insert into public.wump_pin_hide (user_id, friend_id)
    values (uid, p_friend)
    on conflict (user_id, friend_id) do nothing;
  else
    delete from public.wump_pin_hide
    where user_id = uid and friend_id = p_friend;
  end if;
  return coalesce(p_hide, false);
end;
$$;

revoke all on function public.wump_set_friend_hide(uuid, boolean) from public, anon;
grant execute on function public.wump_set_friend_hide(uuid, boolean) to authenticated;

create or replace function public.wump_friend_hides()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(h.friend_id), '{}'::uuid[])
  from public.wump_pin_hide h
  where h.user_id = (select auth.uid());
$$;

revoke all on function public.wump_friend_hides() from public, anon;
grant execute on function public.wump_friend_hides() to authenticated;

-- Same rules as 20261108151838, plus ghost and per-friend hide.
create or replace function public.bump_can_see(target uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when viewer is distinct from auth.uid() then false
    when target = viewer then true
    when exists (
      select 1 from public.user_privacy up
      where up.user_id = target and up.wump_ghost
    ) then false
    when exists (
      select 1 from public.wump_pin_hide h
      where h.user_id = target and h.friend_id = viewer
    ) then false
    when not exists (
      select 1 from bump_presence p
      where p.user_id = target and p.updated_at > now() - interval '20 minutes'
    ) then false
    when exists (
      select 1 from bump_group_members a
      join bump_group_members b on a.group_id = b.group_id
      where a.user_id = target and b.user_id = viewer
    ) then true
    when (select visible from bump_presence where user_id = target) = 'everyone' then true
    when (select visible from bump_presence where user_id = target) = 'family' then exists (
      select 1 from bump_family f
      where (f.user_id = target and f.member_id = viewer)
         or (f.user_id = viewer and f.member_id = target)
    )
    when (select visible from bump_presence where user_id = target) = 'friends' then exists (
      select 1 from friendships fr
      where fr.status = 'accepted'
        and (
          (fr.requester_id = target and fr.addressee_id = viewer)
          or (fr.requester_id = viewer and fr.addressee_id = target)
        )
    ) or exists (
      select 1 from bump_family f
      where (f.user_id = target and f.member_id = viewer)
         or (f.user_id = viewer and f.member_id = target)
    )
    else false
  end;
$$;

revoke execute on function public.bump_can_see(uuid, uuid) from anon, public;
