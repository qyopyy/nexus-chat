create or replace function public.wump_meters(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select case
    when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null
    else 6371000 * 2 * asin(least(1::double precision, sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
    )))
  end;
$$;
revoke all on function public.wump_meters(double precision, double precision, double precision, double precision) from public, anon, authenticated;

create or replace function public.wump_presence_visible_to(target uuid, viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when target is null or viewer is null or target = viewer then false
    when not exists (
      select 1 from public.bump_presence p
      where p.user_id = target
        and p.updated_at > now() - interval '20 minutes'
        and (p.expires_at is null or p.expires_at > now())
    ) then false
    when exists (
      select 1 from public.bump_group_members a
      join public.bump_group_members b on a.group_id = b.group_id
      where a.user_id = target and b.user_id = viewer
    ) then true
    when (select p.visible from public.bump_presence p where p.user_id = target) = 'everyone' then true
    when (select p.visible from public.bump_presence p where p.user_id = target) = 'family' then exists (
      select 1 from public.bump_family f
      where (f.user_id = target and f.member_id = viewer)
         or (f.user_id = viewer and f.member_id = target)
    )
    when (select p.visible from public.bump_presence p where p.user_id = target) = 'friends' then
      exists (
        select 1 from public.friendships fr
        where fr.status = 'accepted'
          and ((fr.requester_id = target and fr.addressee_id = viewer)
            or (fr.requester_id = viewer and fr.addressee_id = target))
      )
      or exists (
        select 1 from public.bump_family f
        where (f.user_id = target and f.member_id = viewer)
           or (f.user_id = viewer and f.member_id = target)
      )
    else false
  end;
$$;
revoke all on function public.wump_presence_visible_to(uuid, uuid) from public, anon, authenticated;
