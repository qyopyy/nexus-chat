-- ================================================================ ISRC: several registrant prefixes you own
create table if not exists public.isrc_prefixes (
  prefix     text primary key check (prefix ~ '^[A-Z]{2}[A-Z0-9]{3}$'),
  label      text not null check (char_length(label) between 1 and 120),
  members    boolean not null default false,
  next       int not null default 1 check (next between 1 and 99999),
  added_by   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.isrc_prefixes enable row level security;
create policy "isrc prefixes read" on public.isrc_prefixes for select to authenticated using (members or public.my_rank() >= 3);
grant select on public.isrc_prefixes to authenticated;
insert into public.isrc_prefixes (prefix, label, members)
values (coalesce((select value from public.dist_settings where key = 'isrc_prefix'), 'QT6HV'), 'Audia Music Recordings', true)
on conflict (prefix) do nothing;

-- registrant codes of major labels and well-known distributors: never issued from Nexus
create or replace function public.isrc_prefix_blocked(p text)
returns boolean language sql immutable set search_path = '' as $$
  select upper(p) ~ '^(USUM|USUG|USRC|USSM|USAT|USWB|USIR|USCA|USQX|USEE|USDJ|USA2|GBUM|GBAY|GBAHT|GBARL|GBCEN|DEUM|DEE8|FRUM|FRZ0|NLA3|SEUM|JPU)';
$$;

create or replace function public.add_isrc_prefix(p_prefix text, p_label text, p_members boolean, p_next int, p_i_own_it boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if not coalesce(p_i_own_it, false) then raise exception 'Only add a registrant prefix that was issued to you (by your national ISRC agency)'; end if;
  p_prefix := upper(trim(p_prefix));
  if p_prefix !~ '^[A-Z]{2}[A-Z0-9]{3}$' then raise exception 'A prefix is 5 characters: country (2) + registrant (3), e.g. QT6HV'; end if;
  if public.isrc_prefix_blocked(p_prefix) then raise exception 'That prefix belongs to a major label or distributor — codes can only be issued by its owner'; end if;
  insert into public.isrc_prefixes (prefix, label, members, next, added_by)
  values (p_prefix, left(trim(p_label), 120), coalesce(p_members, false), greatest(1, least(99999, coalesce(p_next, 1))), auth.uid())
  on conflict (prefix) do update set label = excluded.label, members = excluded.members, next = excluded.next;
end;
$$;

create or replace function public.remove_isrc_prefix(p_prefix text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if (select count(*) from public.isrc_prefixes) <= 1 then raise exception 'Keep at least one prefix'; end if;
  delete from public.isrc_prefixes where prefix = upper(p_prefix);
end;
$$;

create or replace function public.generate_isrc(p_title text, p_artist text, p_count int, p_prefix text)
returns setof public.isrc_codes language plpgsql security definer set search_path = '' as $$
declare
  def text := coalesce((select value from public.dist_settings where key = 'isrc_prefix'), 'QT6HV');
  pre text := upper(coalesce(nullif(trim(p_prefix), ''), def));
  px public.isrc_prefixes;
  v_yy int := extract(year from now())::int % 100;
  s int;
  c text;
  made int := 0;
begin
  if not (public.my_tier() >= 3 or public.can_review()) then raise exception 'Audia ISRC codes come with Music Distribution — open Premium'; end if;
  if p_count < 1 or p_count > 50 then raise exception 'Generate 1–50 codes at a time'; end if;
  if public.isrc_prefix_blocked(pre) then raise exception 'That prefix belongs to another label — only its owner can issue codes'; end if;
  select * into px from public.isrc_prefixes where prefix = pre;
  if pre <> def then
    if px.prefix is null then raise exception 'Unknown prefix — an admin has to add it first'; end if;
    if not px.members and public.my_rank() < 3 then raise exception 'That prefix is for admins only'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('nexus-isrc'));
  s := greatest(coalesce((select max(i.seq) from public.isrc_codes i where i.yy = v_yy and i.code like pre || '%'), 0) + 1,
                case when pre = def then coalesce((select value::int from public.dist_settings where key = 'isrc_next'), 1) else coalesce(px.next, 1) end);
  while made < p_count loop
    if s > 99999 then raise exception 'No ISRC numbers left for this year'; end if;
    c := pre || lpad(v_yy::text, 2, '0') || lpad(s::text, 5, '0');
    if not exists (select 1 from public.isrc_codes i where i.code = c) and not exists (select 1 from public.dist_tracks t where t.isrc = c) then
      insert into public.isrc_codes (code, yy, seq, title, artist, assigned_to) values (c, v_yy, s, nullif(trim(coalesce(p_title, '')), ''), nullif(trim(coalesce(p_artist, '')), ''), auth.uid());
      made := made + 1;
      return query select * from public.isrc_codes i where i.code = c;
    end if;
    s := s + 1;
  end loop;
end;
$$;

create or replace function public.generate_isrc(p_title text default null, p_artist text default null, p_count int default 1)
returns setof public.isrc_codes language sql security definer set search_path = '' as $$
  select * from public.generate_isrc(p_title, p_artist, p_count, null::text);
$$;

create or replace function public.isrc_config()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'prefix', coalesce((select value from public.dist_settings where key = 'isrc_prefix'), 'QT6HV'),
    'next', coalesce((select value from public.dist_settings where key = 'isrc_next'), '1'),
    'allowed', public.my_tier() >= 3 or public.can_review(),
    'admin', public.my_rank() >= 3,
    'prefixes', coalesce((select json_agg(json_build_object('prefix', p.prefix, 'label', p.label, 'members', p.members, 'next', p.next) order by p.created_at)
                          from public.isrc_prefixes p where p.members or public.my_rank() >= 3), '[]'::json),
    'order_webhook', case when public.my_rank() >= 3 then (select value from public.dist_settings where key = 'order_webhook') end);
$$;

-- ================================================================ Profile claims (Spotify for Artists, Apple Music for Artists, YouTube OAC)
create table if not exists public.profile_claims (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  platform    text not null check (platform in ('spotify', 'apple', 'youtube')),
  artist_name text not null check (char_length(artist_name) between 1 and 200),
  profile_url text check (char_length(profile_url) <= 500),
  channel_url text check (char_length(channel_url) <= 500),
  topic_url   text check (char_length(topic_url) <= 500),
  release_id  uuid references public.dist_releases (id) on delete set null,
  socials     text check (char_length(socials) <= 1000),
  role        text not null default 'artist' check (role in ('artist', 'manager', 'label')),
  note        text check (char_length(note) <= 2000),
  status      text not null default 'submitted' check (status in ('submitted', 'in_progress', 'needs_info', 'approved', 'rejected', 'cancelled')),
  staff_note  text check (char_length(staff_note) <= 2000),
  handled_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists profile_claims_user_idx on public.profile_claims (user_id, created_at desc);
create index if not exists profile_claims_status_idx on public.profile_claims (status, created_at);
alter table public.profile_claims enable row level security;
create policy "profile claims read" on public.profile_claims for select to authenticated using (user_id = (select auth.uid()) or public.can_review());
grant select on public.profile_claims to authenticated;

create or replace function public.submit_profile_claim(p_platform text, p_artist text, p_profile text, p_channel text, p_topic text, p_release uuid, p_socials text, p_role text, p_note text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; conv uuid;
begin
  if auth.uid() is null or public.is_banned() then raise exception 'Sign in first'; end if;
  if not (public.my_tier() >= 3 or public.can_review()) then raise exception 'Label-assisted claims come with the Music Distribution plan'; end if;
  if p_platform not in ('spotify', 'apple', 'youtube') then raise exception 'Unknown platform'; end if;
  if nullif(trim(coalesce(p_artist, '')), '') is null then raise exception 'Add the artist name'; end if;
  if p_platform = 'youtube' and nullif(trim(coalesce(p_channel, '')), '') is null then raise exception 'Add your YouTube channel link'; end if;
  if p_platform <> 'youtube' and nullif(trim(coalesce(p_profile, '')), '') is null then raise exception 'Add the artist profile link'; end if;
  if p_release is not null and not exists (select 1 from public.dist_releases where id = p_release and owner_id = auth.uid()) then raise exception 'Pick one of your releases'; end if;
  if exists (select 1 from public.profile_claims where user_id = auth.uid() and platform = p_platform and status in ('submitted', 'in_progress', 'needs_info')) then
    raise exception 'You already have an open request for this platform';
  end if;
  insert into public.profile_claims (user_id, platform, artist_name, profile_url, channel_url, topic_url, release_id, socials, role, note)
  values (auth.uid(), p_platform, trim(p_artist), nullif(trim(coalesce(p_profile, '')), ''), nullif(trim(coalesce(p_channel, '')), ''), nullif(trim(coalesce(p_topic, '')), ''),
          p_release, nullif(trim(coalesce(p_socials, '')), ''), coalesce(nullif(p_role, ''), 'artist'), nullif(trim(coalesce(p_note, '')), ''))
  returning id into v_id;
  conv := public.dm_between('00000000-0000-4000-8000-00000000b001', public.seller_id());
  perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
    format('🪪 New %s claim request #%s — %s (@%s). Open Studio → Claims queue.',
      case p_platform when 'spotify' then 'Spotify for Artists' when 'apple' then 'Apple Music for Artists' else 'YouTube Official Artist Channel' end,
      v_id, trim(p_artist), (select username from public.profiles where id = auth.uid())));
  return v_id;
end;
$$;

create or replace function public.cancel_profile_claim(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profile_claims set status = 'cancelled', updated_at = now()
  where id = p_id and user_id = auth.uid() and status in ('submitted', 'needs_info');
  if not found then raise exception 'This request can''t be cancelled now'; end if;
end;
$$;

create or replace function public.set_profile_claim(p_id bigint, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.profile_claims; conv uuid;
begin
  if not public.can_review() then raise exception 'Only admins and moderators can update claims'; end if;
  if p_status not in ('in_progress', 'needs_info', 'approved', 'rejected') then raise exception 'Bad status'; end if;
  select * into c from public.profile_claims where id = p_id;
  if c.id is null then raise exception 'Not found'; end if;
  update public.profile_claims set status = p_status, staff_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), staff_note), handled_by = auth.uid(), updated_at = now() where id = p_id;
  conv := public.dm_between('00000000-0000-4000-8000-00000000b001', c.user_id);
  perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
    format('🪪 Your %s request for %s: %s%s',
      case c.platform when 'spotify' then 'Spotify for Artists' when 'apple' then 'Apple Music for Artists' else 'YouTube Official Artist Channel' end,
      c.artist_name,
      case p_status when 'in_progress' then 'the label is working on it ⏳' when 'needs_info' then 'more info needed' when 'approved' then 'approved ✅' else 'not approved' end,
      case when nullif(trim(coalesce(p_note, '')), '') is not null then ' — ' || trim(p_note) else '' end));
end;
$$;

revoke execute on function public.add_isrc_prefix(text, text, boolean, int, boolean), public.remove_isrc_prefix(text), public.generate_isrc(text, text, int, text),
  public.submit_profile_claim(text, text, text, text, text, uuid, text, text, text), public.cancel_profile_claim(bigint), public.set_profile_claim(bigint, text, text) from public, anon;
grant execute on function public.add_isrc_prefix(text, text, boolean, int, boolean), public.remove_isrc_prefix(text), public.generate_isrc(text, text, int, text),
  public.submit_profile_claim(text, text, text, text, text, uuid, text, text, text), public.cancel_profile_claim(bigint), public.set_profile_claim(bigint, text, text), public.isrc_prefix_blocked(text) to authenticated;
