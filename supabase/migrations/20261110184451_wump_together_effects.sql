create or replace function public.wump_presence_effects()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  prec text := 'approx';
  record_trail boolean := false;
  last_lat double precision;
  last_lng double precision;
  last_at timestamptz;
  sp record;
  prev boolean;
  dist double precision;
  arrive_r integer;
  inside_now boolean;
  who text;
  emoji text;
  body text;
  kind text;
  viewer uuid;
  sent integer;
begin
  select coalesce(up.wump_precision, 'approx'), coalesce(up.wump_record_trail, false)
    into prec, record_trail
  from public.user_privacy up where up.user_id = new.user_id;
  if not found then
    prec := 'approx';
    record_trail := false;
  end if;

  if record_trail then
    select t.lat, t.lng, t.recorded_at into last_lat, last_lng, last_at
    from public.wump_trail_points t where t.user_id = new.user_id
    order by t.recorded_at desc limit 1;
    if last_lat is null
       or public.wump_meters(last_lat, last_lng, new.lat, new.lng) >= 40
       or last_at < now() - interval '3 minutes' then
      insert into public.wump_trail_points (user_id, lat, lng, activity, recorded_at)
      values (new.user_id, new.lat, new.lng, new.activity, now());
      delete from public.wump_trail_points where user_id = new.user_id and recorded_at < now() - interval '48 hours';
      delete from public.wump_trail_points where user_id = new.user_id and id in (
        select id from public.wump_trail_points where user_id = new.user_id order by recorded_at desc offset 400
      );
    end if;
  end if;

  if prec = 'city' then return new; end if;

  select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'A friend') into who
  from public.profiles p where p.id = new.user_id;
  who := coalesce(who, 'A friend');

  for sp in
    select s.id, s.name, s.role, s.lat, s.lng, s.alert_arrive, s.alert_leave, s.share_moves, s.alert_radius_m
    from public.wump_saved_places s
    where s.user_id = new.user_id and (s.alert_arrive or s.alert_leave)
  loop
    select i.inside into prev from public.wump_place_inside i where i.user_id = new.user_id and i.place_id = sp.id;
    dist := public.wump_meters(sp.lat, sp.lng, new.lat, new.lng);
    arrive_r := greatest(80, least(coalesce(sp.alert_radius_m, 150), 800));
    if prev is true then inside_now := dist <= (arrive_r + 80); else inside_now := dist <= arrive_r; end if;
    if prev is null then
      insert into public.wump_place_inside (user_id, place_id, inside, updated_at)
      values (new.user_id, sp.id, inside_now, now())
      on conflict (user_id, place_id) do nothing;
      continue;
    end if;
    update public.wump_place_inside set inside = inside_now, updated_at = now()
      where user_id = new.user_id and place_id = sp.id and inside is distinct from inside_now;
    if not found then continue; end if;
    kind := case when inside_now then 'arrive' else 'leave' end;
    if kind = 'arrive' and not sp.alert_arrive then continue; end if;
    if kind = 'leave' and not sp.alert_leave then continue; end if;
    emoji := case sp.role when 'home' then '🏠' when 'work' then '💼' when 'school' then '🎓' else '📍' end;
    insert into public.wump_place_events (user_id, place_id, place_name, kind) values (new.user_id, sp.id, left(sp.name, 160), kind);
    insert into public.notification_inbox (user_id, kind, title, body, actor_id, meta)
    values (new.user_id, 'wump_place', case when kind = 'arrive' then 'Arrived' else 'Left' end, emoji || ' ' || left(sp.name, 120), new.user_id, jsonb_build_object('place_id', sp.id, 'kind', kind));
    if sp.share_moves then
      body := emoji || ' ' || who || case when kind = 'arrive' then ' arrived at ' else ' left ' end || left(sp.name, 80);
      sent := 0;
      for viewer in
        select distinct people.viewer from (
          select case when f.requester_id = new.user_id then f.addressee_id else f.requester_id end as viewer
          from public.friendships f
          where f.status = 'accepted' and (f.requester_id = new.user_id or f.addressee_id = new.user_id)
          union
          select case when fam.user_id = new.user_id then fam.member_id else fam.user_id end
          from public.bump_family fam where fam.user_id = new.user_id or fam.member_id = new.user_id
          union
          select b.user_id from public.bump_group_members a
          join public.bump_group_members b on a.group_id = b.group_id and b.user_id <> new.user_id
          where a.user_id = new.user_id
        ) people
        where people.viewer is not null and public.wump_presence_visible_to(new.user_id, people.viewer)
        limit 40
      loop
        insert into public.bump_messages (sender_id, recipient_id, body) values (new.user_id, viewer, left(body, 1000));
        sent := sent + 1;
      end loop;
    end if;
  end loop;
  return new;
exception when others then
  raise warning 'wump presence side effect skipped: %', sqlerrm;
  return new;
end $$;
revoke all on function public.wump_presence_effects() from public, anon, authenticated;
drop trigger if exists wump_presence_effects on public.bump_presence;
create trigger wump_presence_effects after insert or update on public.bump_presence for each row execute function public.wump_presence_effects();

create or replace function public.wump_privacy_trail_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.wump_share_trail and not new.wump_record_trail then
    new.wump_record_trail := true;
  end if;
  if new.wump_precision is distinct from old.wump_precision
     or (old.wump_record_trail is true and new.wump_record_trail is not true) then
    delete from public.wump_trail_points where user_id = new.user_id;
  end if;
  return new;
end $$;
revoke all on function public.wump_privacy_trail_guard() from public, anon, authenticated;
drop trigger if exists wump_privacy_trail_guard on public.user_privacy;
create trigger wump_privacy_trail_guard before update on public.user_privacy for each row execute function public.wump_privacy_trail_guard();
