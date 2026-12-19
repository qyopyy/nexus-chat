-- When a Pro track is detected, fill a Spotify takedown notice for the owner.
-- A distributor or label on the song's whitelist is not blocked.

alter table public.shield_works
  add column if not exists distributor_whitelist text[] not null default '{}'::text[];

alter table public.shield_works drop constraint if exists shield_works_whitelist_check;
alter table public.shield_works add constraint shield_works_whitelist_check
  check (cardinality(distributor_whitelist) <= 30);

create or replace function public.shield_label_ok(p_list text[], p_label text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(btrim(p_label), '') <> ''
    and exists (
      select 1 from unnest(coalesce(p_list, '{}'::text[])) as item
      where lower(btrim(item)) = lower(btrim(p_label))
    );
$$;

create or replace function public.shield_queue_spotify(p_work uuid, p_context text, p_url text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  existing uuid;
  contact jsonb := '{}'::jsonb;
  who_name text;
  link text;
  notice uuid;
begin
  if auth.uid() is null then return null; end if;
  select id, owner_id, title, artist, isrc, upc, pro into w from public.shield_works where id = p_work;
  if w.id is null or not coalesce(w.pro, false) then return null; end if;
  link := nullif(btrim(coalesce(p_url, '')), '');
  if link is not null and link !~* '^https://open\.spotify\.com/track/[A-Za-z0-9]+' then
    link := null;
  end if;
  select id into existing
  from public.takedown_notices
  where shield_work = p_work and platform = 'spotify' and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;
  if existing is not null then
    if link is not null then
      update public.takedown_notices
      set infringing = array[link], updated_at = now()
      where id = existing and status = 'draft';
    end if;
    return existing;
  end if;
  select c.contact into contact
  from public.takedown_contacts c
  where c.owner_id = w.owner_id
  order by c.is_default desc, c.created_at desc
  limit 1;
  select coalesce(p.display_name, p.username, 'Rights holder') into who_name
  from public.profiles p where p.id = w.owner_id;
  if link is null and w.isrc is not null then
    link := 'https://open.spotify.com/search/' || replace(w.isrc, ' ', '') ;
  end if;
  if link is null then
    link := 'https://open.spotify.com/search/' || replace(w.title, ' ', '%20');
  end if;
  insert into public.takedown_notices (
    owner_id, platform, status, work_title, work_artist, isrc, upc, infringing, description, contact, signature, shield_work
  ) values (
    w.owner_id,
    'spotify',
    'draft',
    left(w.title, 300),
    nullif(left(coalesce(w.artist, ''), 300), ''),
    case when w.isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$' then w.isrc else null end,
    case when w.upc ~ '^[0-9]{8,14}$' then w.upc else null end,
    array[left(link, 1000)],
    left(format('Nexus Shield 360 Pro detected this recording in a %s upload. The ISRC is registered to the rights holder and was not licensed for this copy. Please remove it from Spotify.', coalesce(nullif(btrim(p_context), ''), 'upload')), 5000),
    coalesce(contact, '{}'::jsonb),
    case
      when char_length(btrim(coalesce(contact->>'name', ''))) >= 2 then left(btrim(contact->>'name'), 200)
      when char_length(btrim(who_name)) >= 2 then left(btrim(who_name), 200)
      else 'Rights holder'
    end,
    w.id
  )
  returning id into notice;
  perform public.bot_say(
    '00000000-0000-4000-8000-00000000b001',
    public.dm_between('00000000-0000-4000-8000-00000000b001', w.owner_id),
    format('🛡️ A Spotify takedown notice for “%s” is filled in Studio → Takedowns. Review it and send it to Spotify.', w.title)
  );
  return notice;
end;
$$;

create or replace function public.shield_log(p_work uuid, p_context text, p_score integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  uname text;
  conv uuid;
  where_txt text;
begin
  if p_context = 'tool' then return; end if;
  select id, title, owner_id, notify_owner, pro, pro_layers into w from public.shield_works where id = p_work;
  if not found then return; end if;
  insert into public.shield_events (work_id, user_id, context, score)
  values (p_work, auth.uid(), p_context, least(greatest(p_score, 0), 100000));
  if coalesce(w.pro, false) and (w.pro_layers is null or 'spotify' = any (w.pro_layers)) then
    perform public.shield_queue_spotify(p_work, p_context, null);
  end if;
  if w.notify_owner and w.owner_id is distinct from auth.uid()
     and (select count(*) from public.shield_events e where e.work_id = p_work and e.user_id is not distinct from auth.uid() and e.at > now() - interval '1 hour') <= 1 then
    select coalesce(p.username, 'someone') into uname from public.profiles p where p.id = auth.uid();
    where_txt := case p_context
      when 'chat' then 'in a chat' when 'video' then 'as a video' when 'space' then 'in a space'
      when 'release' then 'as a release' when 'send' then 'to stores'
      when 'sound' then 'as a sound' when 'short' then 'as a short' else p_context end;
    conv := public.dm_between('00000000-0000-4000-8000-00000000b001', w.owner_id);
    perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
      format('🛡️ Shield blocked @%s from using “%s” %s. A Spotify takedown notice is in Studio → Takedowns.', uname, w.title, where_txt));
  end if;
end;
$$;

drop function if exists public.shield_check(integer[], integer[], text, uuid, text);

-- Keep the current matcher and skip a whitelisted distributor label.
create or replace function public.shield_check(p_hashes integer[], p_times integer[], p_context text, p_as uuid default null, p_sha256 text default null, p_label text default null)
returns table(work_id uuid, title text, artist text, owner_id uuid, score integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  who uuid := auth.uid();
  r record;
  conv uuid;
  uname text;
begin
  if who is null then raise exception 'Sign in first'; end if;
  if p_as is not null and public.my_rank() >= 3 then who := p_as; end if;
  if cardinality(p_hashes) <> cardinality(p_times) or cardinality(p_hashes) > 12000 then raise exception 'Bad fingerprint'; end if;
  for r in
    with q as (select x.h, x.t from unnest(p_hashes, p_times) as x(h, t)),
    cand as (
      select w.id, w.title, w.artist, w.owner_id, w.sha256, w.content_id, w.strict,
             (w.policy = 'block' and w.status = 'locked' and (w.unlock_at is null or w.unlock_at > now())
               and (p_context = any (w.block_where))
               and not public.shield_label_ok(w.distributor_whitelist, p_label)) as blocks
      from public.shield_works w
      where p_context = 'tool'
         or (w.owner_id <> who and not (who = any (w.allow_users) and (w.allow_until is null or w.allow_until > now()))
             and not public.shield_label_ok(w.distributor_whitelist, p_label))
    ),
    act as (select cand.* from cand where cand.blocks or cand.content_id or p_context = 'tool'),
    m as (select s.work_id as wid, (s.t - q.t) / 2 as b, q.h from q join public.shield_hashes s on s.hash = q.h where s.work_id in (select act.id from act)),
    bins as (select m.wid, m.b, count(distinct m.h)::int as c from m group by 1, 2),
    best as (select bins.wid, max(bins.c)::int as c from bins group by 1),
    sc as (
      select a.id, a.title, a.artist, a.owner_id, a.blocks, a.content_id, a.strict,
             greatest(coalesce(be.c, 0), case when p_sha256 is not null and a.sha256 = p_sha256 then 1000 else 0 end)::int as s
      from act a left join best be on be.wid = a.id
    )
    select sc.* from sc where sc.s >= case when sc.strict then 40 else 60 end order by sc.s desc limit 5
  loop
    if r.blocks or p_context = 'tool' then
      work_id := r.id; title := r.title; artist := r.artist; owner_id := r.owner_id; score := r.s;
      return next;
    elsif r.content_id and not public.shield_label_ok((select distributor_whitelist from public.shield_works where id = r.id), p_label) then
      if not exists (select 1 from public.content_claims cc where cc.work_id = r.id and cc.uploader_id = who and cc.context = p_context and cc.created_at > now() - interval '1 day') then
        insert into public.content_claims (work_id, owner_id, uploader_id, context, score) values (r.id, r.owner_id, who, p_context, r.s);
        select coalesce(p.username, 'someone') into uname from public.profiles p where p.id = who;
        conv := public.dm_between('00000000-0000-4000-8000-00000000b001', r.owner_id);
        perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
          format('🎯 Content ID match: “%s” was used in a %s upload by @%s (score %s). Review it in Studio → Content ID.', r.title, p_context, uname, r.s));
      end if;
    end if;
  end loop;
end;
$$;

drop function if exists public.shield_pro_block(text, text[], text);
create or replace function public.shield_pro_block(p_isrc text, p_layers text[], p_context text, p_label text default null)
returns table(work_id uuid, title text, artist text, owner_id uuid, score integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  who uuid := (select auth.uid());
  code text := upper(regexp_replace(coalesce(p_isrc, ''), '[^A-Z0-9]', '', 'g'));
begin
  if who is null or code !~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$' then return; end if;
  return query
  select w.id, w.title, w.artist, w.owner_id, 1000
  from public.shield_works w
  where w.isrc = code
    and w.pro
    and w.pro_layers && coalesce(p_layers, '{}'::text[])
    and w.status = 'locked'
    and (w.unlock_at is null or w.unlock_at > now())
    and w.owner_id <> who
    and not (who = any (w.allow_users))
    and not public.shield_label_ok(w.distributor_whitelist, p_label)
  limit 1;
end;
$$;

revoke all on function public.shield_check(integer[], integer[], text, uuid, text, text) from public, anon;
grant execute on function public.shield_check(integer[], integer[], text, uuid, text, text) to authenticated;

revoke all on function public.shield_label_ok(text[], text) from public, anon;
revoke all on function public.shield_queue_spotify(uuid, text, text) from public, anon;
revoke all on function public.shield_pro_block(text, text[], text, text) from public, anon;
grant execute on function public.shield_label_ok(text[], text) to authenticated;
grant execute on function public.shield_queue_spotify(uuid, text, text) to authenticated;
grant execute on function public.shield_pro_block(text, text[], text, text) to authenticated;
