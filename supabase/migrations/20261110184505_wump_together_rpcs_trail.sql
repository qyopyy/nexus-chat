create or replace function public.wump_my_trail(p_hours integer default 24)
returns table (lat double precision, lng double precision, activity text, recorded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.lat, t.lng, t.activity, t.recorded_at
  from public.wump_trail_points t
  where t.user_id = (select auth.uid())
    and t.recorded_at > now() - make_interval(hours => least(greatest(coalesce(p_hours, 24), 1), 48))
  order by t.recorded_at asc limit 400;
$$;
revoke all on function public.wump_my_trail(integer) from public, anon;
grant execute on function public.wump_my_trail(integer) to authenticated;

create or replace function public.wump_friend_trail(p_user uuid, p_hours integer default 6)
returns table (lat double precision, lng double precision, activity text, recorded_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  hours integer := least(greatest(coalesce(p_hours, 6), 1), 12);
begin
  if me is null or p_user is null or p_user = me then return; end if;
  if not exists (select 1 from public.user_privacy up where up.user_id = p_user and up.wump_share_trail and up.wump_record_trail) then return; end if;
  if not public.wump_presence_visible_to(p_user, me) then return; end if;
  return query
    select t.lat, t.lng, t.activity, t.recorded_at
    from public.wump_trail_points t
    where t.user_id = p_user and t.recorded_at > now() - make_interval(hours => hours)
    order by t.recorded_at asc limit 240;
end $$;
revoke all on function public.wump_friend_trail(uuid, integer) from public, anon;
grant execute on function public.wump_friend_trail(uuid, integer) to authenticated;

create or replace function public.wump_clear_trail()
returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer;
begin
  if me is null then raise exception 'not authenticated'; end if;
  delete from public.wump_trail_points where user_id = me;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.wump_clear_trail() from public, anon;
grant execute on function public.wump_clear_trail() to authenticated;

create or replace function public.wump_set_place_watch(p_place uuid, p_role text, p_arrive boolean, p_leave boolean, p_share boolean, p_radius integer default null)
returns public.wump_saved_places language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  next_role text := nullif(lower(btrim(coalesce(p_role, ''))), '');
  row public.wump_saved_places;
  rad integer;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if next_role is not null and next_role not in ('home', 'work', 'school') then raise exception 'role must be home, work, school, or empty'; end if;
  if not exists (select 1 from public.wump_saved_places s where s.id = p_place and s.user_id = me) then raise exception 'place not found'; end if;
  if next_role is not null then
    update public.wump_saved_places set "role" = null where user_id = me and "role" = next_role and id <> p_place;
  end if;
  rad := case when p_radius is null then null else greatest(80, least(p_radius, 800)) end;
  update public.wump_saved_places s set
    "role" = next_role,
    alert_arrive = coalesce(p_arrive, false),
    alert_leave = coalesce(p_leave, false),
    share_moves = (coalesce(p_share, false) and (coalesce(p_arrive, false) or coalesce(p_leave, false))),
    alert_radius_m = coalesce(rad, s.alert_radius_m)
  where s.id = p_place and s.user_id = me
  returning * into row;
  delete from public.wump_place_inside where place_id = p_place and user_id = me;
  return row;
end $$;
revoke all on function public.wump_set_place_watch(uuid, text, boolean, boolean, boolean, integer) from public, anon;
grant execute on function public.wump_set_place_watch(uuid, text, boolean, boolean, boolean, integer) to authenticated;

create or replace function public.wump_place_events(p_limit integer default 30)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]'::jsonb)
  from (
    select ev.id, ev.place_id, ev.place_name, ev.kind, ev.created_at
    from public.wump_place_events ev
    where ev.user_id = (select auth.uid())
    order by ev.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  ) e;
$$;
revoke all on function public.wump_place_events(integer) from public, anon;
grant execute on function public.wump_place_events(integer) to authenticated;
