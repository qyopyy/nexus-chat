create or replace function public.wump_create_meetup(p_title text, p_lat double precision, p_lng double precision, p_place_name text default null, p_note text default null, p_starts_at timestamptz default null, p_invite uuid[] default '{}'::uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); mid uuid; starts timestamptz; exp timestamptz; title text; friend uuid; invited integer := 0; who text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  title := nullif(btrim(coalesce(p_title, '')), '');
  if title is null then raise exception 'Give the meetup a name'; end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then raise exception 'Pick a spot on the map'; end if;
  if coalesce(array_length(p_invite, 1), 0) > 30 then raise exception 'Invite up to 30 friends'; end if;
  starts := coalesce(p_starts_at, now());
  if starts < now() - interval '5 minutes' then starts := now(); end if;
  if starts > now() + interval '7 days' then starts := now() + interval '7 days'; end if;
  exp := starts + interval '6 hours';
  if exp > now() + interval '7 days' then exp := now() + interval '7 days'; end if;
  if exp <= starts then exp := starts + interval '6 hours'; end if;
  insert into public.wump_meetups (host_id, title, note, place_name, lat, lng, starts_at, expires_at)
  values (me, left(title, 80), nullif(left(btrim(coalesce(p_note, '')), 280), ''), nullif(left(btrim(coalesce(p_place_name, '')), 160), ''), p_lat, p_lng, starts, exp)
  returning id into mid;
  insert into public.wump_meetup_rsvps (meetup_id, user_id, status) values (mid, me, 'going');
  select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'A friend') into who from public.profiles p where p.id = me;
  if p_invite is not null then
    foreach friend in array p_invite loop
      if friend is null or friend = me or not public.bump_is_friend(me, friend) then continue; end if;
      insert into public.wump_meetup_rsvps (meetup_id, user_id, status) values (mid, friend, 'invited') on conflict do nothing;
      if found then
        insert into public.bump_messages (sender_id, recipient_id, body)
        values (me, friend, left('📍 ' || coalesce(who, 'A friend') || ' invited you to ' || left(title, 80) || coalesce(' · ' || nullif(left(btrim(coalesce(p_place_name, '')), 80), ''), '') || E'\nwump-meetup:' || mid::text, 1000));
        invited := invited + 1;
      end if;
    end loop;
  end if;
  return jsonb_build_object('id', mid, 'invited', invited, 'expires_at', exp);
end $$;
revoke all on function public.wump_create_meetup(text, double precision, double precision, text, text, timestamptz, uuid[]) from public, anon;
grant execute on function public.wump_create_meetup(text, double precision, double precision, text, text, timestamptz, uuid[]) to authenticated;

create or replace function public.wump_rsvp_meetup(p_meetup uuid, p_status text, p_eta integer default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); st text := lower(btrim(coalesce(p_status, ''))); eta smallint;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if st not in ('going', 'maybe', 'no', 'invited') then raise exception 'status must be going, maybe, or no'; end if;
  if not public.wump_in_meetup(p_meetup) then raise exception 'meetup not found'; end if;
  if not exists (select 1 from public.wump_meetups m where m.id = p_meetup and m.expires_at > now()) then raise exception 'That meetup has ended'; end if;
  eta := case when p_eta is null then null else greatest(0, least(p_eta, 1440))::smallint end;
  insert into public.wump_meetup_rsvps (meetup_id, user_id, status, eta_min, updated_at)
  values (p_meetup, me, st, eta, now())
  on conflict (meetup_id, user_id) do update set status = excluded.status, eta_min = coalesce(excluded.eta_min, public.wump_meetup_rsvps.eta_min), updated_at = now();
  return true;
end $$;
revoke all on function public.wump_rsvp_meetup(uuid, text, integer) from public, anon;
grant execute on function public.wump_rsvp_meetup(uuid, text, integer) to authenticated;

create or replace function public.wump_share_meetup_eta(p_meetup uuid)
returns smallint language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); mlat double precision; mlng double precision; plat double precision; plng double precision; spd double precision; meters double precision; mins smallint;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if not public.wump_in_meetup(p_meetup) then raise exception 'meetup not found'; end if;
  select m.lat, m.lng into mlat, mlng from public.wump_meetups m where m.id = p_meetup and m.expires_at > now();
  if mlat is null then raise exception 'That meetup has ended'; end if;
  select p.lat, p.lng, p.speed_mps into plat, plng, spd from public.bump_presence p
  where p.user_id = me and p.updated_at > now() - interval '20 minutes' and (p.expires_at is null or p.expires_at > now());
  if plat is null then raise exception 'Go Live so Wump can estimate your ETA'; end if;
  meters := public.wump_meters(plat, plng, mlat, mlng);
  if spd is not null and spd > 1.2 then spd := least(spd, 28); else spd := 1.35; end if;
  mins := least(1440, greatest(1, ceil(meters / spd / 60.0)))::smallint;
  insert into public.wump_meetup_rsvps (meetup_id, user_id, status, eta_min, updated_at)
  values (p_meetup, me, 'going', mins, now())
  on conflict (meetup_id, user_id) do update set status = 'going', eta_min = excluded.eta_min, updated_at = now();
  return mins;
end $$;
revoke all on function public.wump_share_meetup_eta(uuid) from public, anon;
grant execute on function public.wump_share_meetup_eta(uuid) to authenticated;

create or replace function public.wump_cancel_meetup(p_meetup uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  update public.wump_meetups set expires_at = now() where id = p_meetup and host_id = me and expires_at > now();
  return found;
end $$;
revoke all on function public.wump_cancel_meetup(uuid) from public, anon;
grant execute on function public.wump_cancel_meetup(uuid) to authenticated;

create or replace function public.wump_list_meetups()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at), '[]'::jsonb)
  from (
    select m.id, m.host_id, m.title, m.note, m.place_name, m.lat, m.lng, m.starts_at, m.expires_at,
      mine.status as my_status, mine.eta_min as my_eta_min,
      coalesce((select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'status', r.status, 'eta_min', r.eta_min) order by r.updated_at) from public.wump_meetup_rsvps r where r.meetup_id = m.id), '[]'::jsonb) as members
    from public.wump_meetups m
    join public.wump_meetup_rsvps mine on mine.meetup_id = m.id and mine.user_id = (select auth.uid())
    where m.expires_at > now()
    order by m.starts_at limit 30
  ) x;
$$;
revoke all on function public.wump_list_meetups() from public, anon;
grant execute on function public.wump_list_meetups() to authenticated;
