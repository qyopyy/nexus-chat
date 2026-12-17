create or replace function public.wump_nudge(p_to uuid, p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); kind text := lower(btrim(coalesce(p_kind, ''))); emoji text; label text; nid bigint;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_to is null or p_to = me then raise exception 'Pick a friend'; end if;
  if kind not in ('wave', 'poke', 'heart', 'hurry', 'coffee', 'here') then raise exception 'unknown nudge'; end if;
  if not public.bump_is_friend(me, p_to) then raise exception 'You can nudge friends'; end if;
  if (select count(*) from public.wump_nudges n where n.from_id = me and n.to_id = p_to and n.created_at > now() - interval '1 hour') >= 12 then
    raise exception 'Easy — too many nudges to this friend this hour';
  end if;
  if (select count(*) from public.wump_nudges n where n.from_id = me and n.created_at > now() - interval '1 hour') >= 40 then
    raise exception 'Nudge limit reached for this hour';
  end if;
  emoji := case kind when 'wave' then '👋' when 'poke' then '👉' when 'heart' then '❤️' when 'hurry' then '⚡' when 'coffee' then '☕' when 'here' then '📍' else '👋' end;
  label := case kind when 'wave' then 'Wave' when 'poke' then 'Poke' when 'heart' then 'Heart' when 'hurry' then 'Hurry up' when 'coffee' then 'Coffee?' when 'here' then 'I''m here' else 'Nudge' end;
  insert into public.wump_nudges (from_id, to_id, kind) values (me, p_to, kind) returning id into nid;
  insert into public.bump_messages (sender_id, recipient_id, body) values (me, p_to, left(emoji || ' ' || label || ' — on Wump', 1000));
  return jsonb_build_object('id', nid, 'kind', kind, 'emoji', emoji);
end $$;
revoke all on function public.wump_nudge(uuid, text) from public, anon;
grant execute on function public.wump_nudge(uuid, text) to authenticated;

create or replace function public.wump_unseen_nudges()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]'::jsonb)
  from (select g.id, g.from_id, g.kind, g.created_at from public.wump_nudges g where g.to_id = (select auth.uid()) and g.seen_at is null order by g.created_at desc limit 20) n;
$$;
revoke all on function public.wump_unseen_nudges() from public, anon;
grant execute on function public.wump_unseen_nudges() to authenticated;

create or replace function public.wump_nudges_seen(p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer;
begin
  if me is null then return 0; end if;
  update public.wump_nudges set seen_at = now() where to_id = me and seen_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.wump_nudges_seen(bigint[]) from public, anon;
grant execute on function public.wump_nudges_seen(bigint[]) to authenticated;

drop function if exists public.bump_nearby(double precision);
create or replace function public.bump_nearby(p_radius_m double precision default 400)
returns table (
  user_id uuid, lat double precision, lng double precision, accuracy_m double precision, visible text, label text, updated_at timestamptz,
  meters double precision, heading double precision, speed_mps double precision, expires_at timestamptz, age_seconds double precision,
  place_name text, place_locality text, profile_place_name text, profile_place_lat double precision, profile_place_lng double precision,
  battery_pct smallint, activity text, place_status text
)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); mylat double precision; mylng double precision; deg double precision;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select p.lat, p.lng into mylat, mylng from bump_presence p where p.user_id = me;
  if mylat is null then raise exception 'publish your location first'; end if;
  deg := greatest(0.002, least(0.25, (coalesce(p_radius_m, 400) / 111320.0) * 1.35));
  return query
  select p.user_id, p.lat, p.lng, p.accuracy_m, p.visible, p.label, p.updated_at,
    (6371000 * 2 * asin(sqrt(power(sin(radians(p.lat - mylat) / 2), 2) + cos(radians(mylat)) * cos(radians(p.lat)) * power(sin(radians(p.lng - mylng) / 2), 2))))::double precision,
    p.heading, p.speed_mps, p.expires_at, extract(epoch from (now() - p.updated_at))::double precision,
    p.place_name, p.place_locality, bp.place_name, bp.place_lat, bp.place_lng, p.battery_pct, p.activity, p.place_status
  from bump_presence p
  left join bump_profiles bp on bp.user_id = p.user_id
  where p.user_id <> me
    and p.updated_at > now() - interval '20 minutes'
    and (p.expires_at is null or p.expires_at > now())
    and p.lat between mylat - deg and mylat + deg
    and p.lng between mylng - deg and mylng + deg
    and public.bump_can_see(p.user_id, me)
  order by 8 asc limit 80;
end $$;
grant execute on function public.bump_nearby(double precision) to authenticated;

drop function if exists public.bump_heartbeat(double precision, double precision, double precision, double precision, double precision, text, text);
drop function if exists public.bump_heartbeat(double precision, double precision, double precision, double precision, double precision);
create or replace function public.bump_heartbeat(
  p_lat double precision, p_lng double precision, p_accuracy double precision default null,
  p_heading double precision default null, p_speed double precision default null,
  p_place_name text default null, p_place_locality text default null, p_battery smallint default null
) returns public.bump_presence language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cur public.bump_presence; vis text; lab text; prec text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into cur from bump_presence where user_id = uid;
  if not found then
    return public.bump_publish(p_lat, p_lng, p_accuracy, 'friends', null, null, p_heading, p_speed, p_battery, p_place_name, p_place_locality);
  end if;
  select coalesce(wump_precision, 'approx') into prec from public.user_privacy where user_id = uid;
  prec := coalesce(prec, 'approx');
  vis := cur.visible; lab := cur.label;
  return public.bump_publish(p_lat, p_lng, p_accuracy, vis, lab, prec, p_heading, p_speed, p_battery, p_place_name, p_place_locality);
end $$;
grant execute on function public.bump_heartbeat(double precision, double precision, double precision, double precision, double precision, text, text, smallint) to authenticated;

do $$
begin alter publication supabase_realtime add table public.wump_nudges; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$
begin alter publication supabase_realtime add table public.wump_meetups; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$
begin alter publication supabase_realtime add table public.wump_meetup_rsvps; exception when duplicate_object then null; when undefined_object then null; end $$;
