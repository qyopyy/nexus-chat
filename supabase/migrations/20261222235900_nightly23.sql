-- Nightly 1.52.0 — incident banner, close-friends lists (chat statuses +
-- NexusGram), story highlights archive.
-- Every client read/write for these features fails soft until this is
-- applied, so the release works before and after the migration.

-- ── 1. Incident banner on site_settings ────────────────────────────────────
alter table public.site_settings
  add column if not exists incident_text text,
  add column if not exists incident_tone text not null default 'info',
  add column if not exists incident_until timestamptz;

alter table public.site_settings
  drop constraint if exists site_settings_incident_tone_check;
alter table public.site_settings
  add constraint site_settings_incident_tone_check
  check (incident_tone in ('info', 'warning', 'outage', 'resolved'));

create or replace function public.admin_set_incident(p_text text, p_tone text, p_until timestamptz)
returns public.site_settings language plpgsql security definer set search_path = '' as $$
declare r public.site_settings;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  update public.site_settings set
    incident_text = nullif(left(btrim(coalesce(p_text, '')), 240), ''),
    incident_tone = case when p_tone in ('info', 'warning', 'outage', 'resolved') then p_tone else 'info' end,
    incident_until = p_until,
    updated_by = auth.uid(), updated_at = now()
  where id = 1 returning * into r;
  perform public.log_admin(null, 'incident_banner', jsonb_build_object('tone', r.incident_tone, 'has_text', r.incident_text is not null));
  return r;
end $$;
revoke execute on function public.admin_set_incident(text, text, timestamptz) from public, anon;
grant execute on function public.admin_set_incident(text, text, timestamptz) to authenticated;

-- ── 2. Close friends (chat statuses) ───────────────────────────────────────
create table if not exists public.close_friends (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
alter table public.close_friends enable row level security;
revoke all on public.close_friends from anon, authenticated;
grant select, insert, delete on public.close_friends to authenticated;
drop policy if exists close_friends_read on public.close_friends;
create policy close_friends_read on public.close_friends for select to authenticated
  using (user_id = (select auth.uid()) or friend_id = (select auth.uid()));
drop policy if exists close_friends_insert on public.close_friends;
create policy close_friends_insert on public.close_friends for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists close_friends_delete on public.close_friends;
create policy close_friends_delete on public.close_friends for delete to authenticated
  using (user_id = (select auth.uid()));

-- Chat statuses gain a 'close' audience (close friends only, space stays null).
create or replace function public.can_see_nexus_status(p_owner uuid, p_audience text, p_space uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then false
    when auth.uid() = p_owner then true
    when p_audience = 'friends' then public.are_friends(auth.uid(), p_owner)
    when p_audience = 'close' then exists (
      select 1 from public.close_friends cf where cf.user_id = p_owner and cf.friend_id = auth.uid()
    )
    when p_audience = 'space' and p_space is not null then exists (
      select 1 from public.space_members m
      where m.space_id = p_space and m.user_id = auth.uid()
    )
    else false
  end;
$$;
revoke all on function public.can_see_nexus_status(uuid, text, uuid) from public, anon;
grant execute on function public.can_see_nexus_status(uuid, text, uuid) to authenticated;

alter table public.nexus_statuses drop constraint if exists nexus_statuses_audience_check;
alter table public.nexus_statuses
  add constraint nexus_statuses_audience_check check (audience in ('friends', 'space', 'close'));
alter table public.nexus_statuses drop constraint if exists nexus_statuses_check1;
-- The original combined audience/space check is unnamed in some installs;
-- re-add the widened rule under a known name only when the old one is found
-- by its definition.
do $$
declare cname text;
begin
  select conname into cname from pg_constraint
  where conrelid = 'public.nexus_statuses'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%audience = ''friends''%space_id is null%';
  if cname is not null then
    execute format('alter table public.nexus_statuses drop constraint %I', cname);
    alter table public.nexus_statuses add constraint nexus_statuses_audience_space_check
      check ((audience in ('friends', 'close') and space_id is null) or (audience = 'space' and space_id is not null));
  end if;
end $$;

-- ── 3. Close friends (NexusGram) ───────────────────────────────────────────
create table if not exists public.gram_close_friends (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
alter table public.gram_close_friends enable row level security;
revoke all on public.gram_close_friends from anon, authenticated;
grant select, insert, delete on public.gram_close_friends to authenticated;
drop policy if exists gram_close_friends_read on public.gram_close_friends;
create policy gram_close_friends_read on public.gram_close_friends for select to authenticated
  using (user_id = (select auth.uid()) or friend_id = (select auth.uid()));
drop policy if exists gram_close_friends_insert on public.gram_close_friends;
create policy gram_close_friends_insert on public.gram_close_friends for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_banned());
drop policy if exists gram_close_friends_delete on public.gram_close_friends;
create policy gram_close_friends_delete on public.gram_close_friends for delete to authenticated
  using (user_id = (select auth.uid()));

-- Gram stories gain an audience; close stories only reach the author's list.
alter table public.gram_stories
  add column if not exists audience text not null default 'public';
alter table public.gram_stories drop constraint if exists gram_stories_audience_check;
alter table public.gram_stories
  add constraint gram_stories_audience_check check (audience in ('public', 'close'));
-- The original insert grant was column-limited; audience needs its own grant.
grant insert (audience) on public.gram_stories to authenticated;
grant select (audience) on public.gram_stories to anon, authenticated;

drop policy if exists "gram stories read" on public.gram_stories;
create policy "gram stories read" on public.gram_stories for select to anon, authenticated
  using (
    (expires_at > now() or author_id = (select auth.uid()))
    and (
      coalesce(audience, 'public') = 'public'
      or author_id = (select auth.uid())
      or exists (select 1 from public.gram_close_friends cf where cf.user_id = author_id and cf.friend_id = (select auth.uid()))
    )
  );

-- The tray must not surface authors whose only live stories are close-only
-- for someone not on their list.
create or replace function public.gram_story_tray()
returns setof json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'author_id', s.author_id,
    'latest', max(s.created_at),
    'count', count(*),
    'unseen', count(*) filter (where not exists (select 1 from public.gram_story_views v where v.story_id = s.id and v.viewer_id = auth.uid())),
    'close', bool_or(coalesce(s.audience, 'public') = 'close')
  )
  from public.gram_stories s
  where s.expires_at > now()
    and (
      coalesce(s.audience, 'public') = 'public'
      or s.author_id = auth.uid()
      or exists (select 1 from public.gram_close_friends cf where cf.user_id = s.author_id and cf.friend_id = auth.uid())
    )
    and (s.author_id = auth.uid() or exists (select 1 from public.gram_follows f where f.follower_id = auth.uid() and f.followee_id = s.author_id)
         or exists (select 1 from public.friendships fr where fr.status = 'accepted' and ((fr.requester_id = auth.uid() and fr.addressee_id = s.author_id) or (fr.addressee_id = auth.uid() and fr.requester_id = s.author_id))))
  group by s.author_id
  order by (s.author_id = auth.uid()) desc, max(s.created_at) desc
  limit 60;
$$;
revoke execute on function public.gram_story_tray() from public, anon;
grant execute on function public.gram_story_tray() to authenticated;

-- ── 4. Story highlights archive (NexusGram) ────────────────────────────────
-- Items snapshot the story media/caption, so a highlight survives the
-- story's own expiry (and deletion of the story row).
create table if not exists public.gram_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 30),
  created_at timestamptz not null default now()
);
create index if not exists gram_highlights_user_idx on public.gram_highlights (user_id, created_at);
create table if not exists public.gram_highlight_items (
  id uuid primary key default gen_random_uuid(),
  highlight_id uuid not null references public.gram_highlights (id) on delete cascade,
  media jsonb not null check (jsonb_typeof(media) = 'object'),
  caption text not null default '' check (char_length(caption) <= 200),
  story_created_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists gram_highlight_items_head_idx on public.gram_highlight_items (highlight_id, story_created_at);
alter table public.gram_highlights enable row level security;
alter table public.gram_highlight_items enable row level security;
revoke all on public.gram_highlights from anon, authenticated;
revoke all on public.gram_highlight_items from anon, authenticated;
grant select, insert, delete on public.gram_highlights to authenticated;
grant select, insert, delete on public.gram_highlight_items to authenticated;
drop policy if exists gram_highlights_read on public.gram_highlights;
create policy gram_highlights_read on public.gram_highlights for select to authenticated using (true);
drop policy if exists gram_highlights_insert on public.gram_highlights;
create policy gram_highlights_insert on public.gram_highlights for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_banned());
drop policy if exists gram_highlights_delete on public.gram_highlights;
create policy gram_highlights_delete on public.gram_highlights for delete to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists gram_highlight_items_read on public.gram_highlight_items;
create policy gram_highlight_items_read on public.gram_highlight_items for select to authenticated using (true);
drop policy if exists gram_highlight_items_insert on public.gram_highlight_items;
create policy gram_highlight_items_insert on public.gram_highlight_items for insert to authenticated
  with check (exists (select 1 from public.gram_highlights h where h.id = highlight_id and h.user_id = (select auth.uid())) and not public.is_banned());
drop policy if exists gram_highlight_items_delete on public.gram_highlight_items;
create policy gram_highlight_items_delete on public.gram_highlight_items for delete to authenticated
  using (exists (select 1 from public.gram_highlights h where h.id = highlight_id and h.user_id = (select auth.uid())));
