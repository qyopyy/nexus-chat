-- ================================================================ NexusGram: media bucket (public read, own-folder writes)
insert into storage.buckets (id, name, public, file_size_limit) values ('gram', 'gram', true, 104857600) on conflict (id) do nothing;
create policy "gram own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'gram' and (storage.foldername(name))[1] = (select auth.uid())::text and not public.is_banned());
create policy "gram own update" on storage.objects for update to authenticated
  using (bucket_id = 'gram' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "gram own remove" on storage.objects for delete to authenticated
  using (bucket_id = 'gram' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ================================================================ posts & shorts
create table if not exists public.gram_posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind          text not null default 'post' check (kind in ('post', 'short')),
  media         jsonb not null check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) between 1 and 10),
  caption       text not null default '' check (char_length(caption) <= 2200),
  like_count    int not null default 0,
  comment_count int not null default 0,
  view_count    int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists gram_posts_author_idx on public.gram_posts (author_id, created_at desc);
create index if not exists gram_posts_kind_idx on public.gram_posts (kind, created_at desc);
alter table public.gram_posts enable row level security;
create policy "gram posts read" on public.gram_posts for select to anon, authenticated using (true);
create policy "gram posts insert" on public.gram_posts for insert to authenticated with check (author_id = (select auth.uid()) and not public.is_banned());
create policy "gram posts update" on public.gram_posts for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "gram posts remove" on public.gram_posts for delete to authenticated using (author_id = (select auth.uid()) or public.my_rank() >= 2);
grant select on public.gram_posts to anon, authenticated;
grant insert (author_id, kind, media, caption), update (caption), delete on public.gram_posts to authenticated;

create table if not exists public.gram_likes (
  post_id    uuid not null references public.gram_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists gram_likes_user_idx on public.gram_likes (user_id, created_at desc);
alter table public.gram_likes enable row level security;
create policy "gram likes read" on public.gram_likes for select to authenticated using (true);
create policy "gram likes insert" on public.gram_likes for insert to authenticated with check (user_id = (select auth.uid()) and not public.is_banned());
create policy "gram likes remove" on public.gram_likes for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.gram_likes to authenticated;

create table if not exists public.gram_comments (
  id         bigint generated always as identity primary key,
  post_id    uuid not null references public.gram_posts (id) on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists gram_comments_post_idx on public.gram_comments (post_id, created_at);
alter table public.gram_comments enable row level security;
create policy "gram comments read" on public.gram_comments for select to anon, authenticated using (true);
create policy "gram comments insert" on public.gram_comments for insert to authenticated with check (author_id = (select auth.uid()) and not public.is_banned());
create policy "gram comments remove" on public.gram_comments for delete to authenticated
  using (author_id = (select auth.uid()) or public.my_rank() >= 2 or exists (select 1 from public.gram_posts p where p.id = post_id and p.author_id = (select auth.uid())));
grant select on public.gram_comments to anon, authenticated;
grant insert (post_id, author_id, body), delete on public.gram_comments to authenticated;

-- ================================================================ follows
create table if not exists public.gram_follows (
  follower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists gram_follows_followee_idx on public.gram_follows (followee_id, created_at desc);
alter table public.gram_follows enable row level security;
create policy "gram follows read" on public.gram_follows for select to anon, authenticated using (true);
create policy "gram follows insert" on public.gram_follows for insert to authenticated with check (follower_id = (select auth.uid()) and not public.is_banned());
create policy "gram follows remove" on public.gram_follows for delete to authenticated using (follower_id = (select auth.uid()));
grant select on public.gram_follows to anon, authenticated;
grant insert, delete on public.gram_follows to authenticated;

-- ================================================================ stories (24 h / 48 h)
create table if not exists public.gram_stories (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  media       jsonb not null check (jsonb_typeof(media) = 'object'),
  caption     text not null default '' check (char_length(caption) <= 200),
  duration_h  int not null default 24 check (duration_h in (24, 48)),
  expires_at  timestamptz not null default now() + interval '24 hours',
  like_count  int not null default 0,
  view_count  int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists gram_stories_author_idx on public.gram_stories (author_id, expires_at desc);
create index if not exists gram_stories_live_idx on public.gram_stories (expires_at);
alter table public.gram_stories enable row level security;
create policy "gram stories read" on public.gram_stories for select to anon, authenticated using (expires_at > now() or author_id = (select auth.uid()));
create policy "gram stories insert" on public.gram_stories for insert to authenticated with check (author_id = (select auth.uid()) and not public.is_banned());
create policy "gram stories remove" on public.gram_stories for delete to authenticated using (author_id = (select auth.uid()) or public.my_rank() >= 2);
grant select on public.gram_stories to anon, authenticated;
grant insert (author_id, media, caption, duration_h), delete on public.gram_stories to authenticated;

create or replace function public.gram_story_expiry()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.expires_at := now() + make_interval(hours => new.duration_h);
  return new;
end;
$$;
create trigger gram_story_expiry before insert on public.gram_stories for each row execute function public.gram_story_expiry();

create table if not exists public.gram_story_views (
  story_id  uuid not null references public.gram_stories (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  at        timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
alter table public.gram_story_views enable row level security;
create policy "gram story views read" on public.gram_story_views for select to authenticated
  using (viewer_id = (select auth.uid()) or exists (select 1 from public.gram_stories s where s.id = story_id and s.author_id = (select auth.uid())));
grant select on public.gram_story_views to authenticated;

create table if not exists public.gram_story_likes (
  story_id   uuid not null references public.gram_stories (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.gram_story_likes enable row level security;
create policy "gram story likes read" on public.gram_story_likes for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.gram_stories s where s.id = story_id and s.author_id = (select auth.uid())));
create policy "gram story likes insert" on public.gram_story_likes for insert to authenticated with check (user_id = (select auth.uid()) and not public.is_banned());
create policy "gram story likes remove" on public.gram_story_likes for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.gram_story_likes to authenticated;

-- ================================================================ counters
create or replace function public.gram_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'gram_likes' then
    update public.gram_posts set like_count = greatest(0, like_count + case when tg_op = 'INSERT' then 1 else -1 end) where id = coalesce(new.post_id, old.post_id);
  elsif tg_table_name = 'gram_comments' then
    update public.gram_posts set comment_count = greatest(0, comment_count + case when tg_op = 'INSERT' then 1 else -1 end) where id = coalesce(new.post_id, old.post_id);
  elsif tg_table_name = 'gram_story_likes' then
    update public.gram_stories set like_count = greatest(0, like_count + case when tg_op = 'INSERT' then 1 else -1 end) where id = coalesce(new.story_id, old.story_id);
  end if;
  return null;
end;
$$;
create trigger gram_likes_count after insert or delete on public.gram_likes for each row execute function public.gram_count();
create trigger gram_comments_count after insert or delete on public.gram_comments for each row execute function public.gram_count();
create trigger gram_story_likes_count after insert or delete on public.gram_story_likes for each row execute function public.gram_count();

create or replace function public.gram_view(p_post uuid)
returns void language sql security definer set search_path = '' as $$
  update public.gram_posts set view_count = view_count + 1 where id = p_post;
$$;
create or replace function public.gram_view_story(p_story uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.gram_story_views (story_id, viewer_id) values (p_story, auth.uid()) on conflict do nothing;
  if found then update public.gram_stories set view_count = view_count + 1 where id = p_story and author_id <> auth.uid(); end if;
end;
$$;

-- ================================================================ username change (validated, max 2 per week)
create table if not exists public.username_changes (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  old_name text not null,
  new_name text not null,
  at       timestamptz not null default now()
);
create index if not exists username_changes_user_idx on public.username_changes (user_id, at desc);
alter table public.username_changes enable row level security;
create policy "username changes own" on public.username_changes for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.change_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text := lower(trim(coalesce(p_username, ''))); old text;
begin
  if auth.uid() is null or public.is_banned() then raise exception 'Sign in first'; end if;
  if v !~ '^[a-z0-9_.]{3,24}$' then raise exception 'Usernames are 3–24 characters: letters, numbers, _ and .'; end if;
  if v ~ '^[._]|[._]$|\.\.' then raise exception 'A username can''t start or end with . or _, or have two dots in a row'; end if;
  if v in ('admin', 'nexus', 'support', 'help', 'official', 'moderator', 'staff', 'root', 'system', 'nexusbot', 'orderbot', 'musicbot', 'gram', 'nexusgram') and public.my_rank() < 3 then
    raise exception 'That username is reserved';
  end if;
  select username into old from public.profiles where id = auth.uid();
  if old = v then return v; end if;
  if exists (select 1 from public.profiles where username = v) then raise exception 'That username is taken'; end if;
  if (select count(*) from public.username_changes where user_id = auth.uid() and at > now() - interval '7 days') >= 2 and public.my_rank() < 3 then
    raise exception 'You can change your username twice a week — try again later';
  end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set username = v where id = auth.uid();
  perform set_config('nexus.admin_write', 'off', true);
  insert into public.username_changes (user_id, old_name, new_name) values (auth.uid(), old, v);
  return v;
end;
$$;

-- ================================================================ public profile (no sign-in) + in-app profile
create or replace function public.gram_profile(p_username text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; me uuid := auth.uid();
begin
  select * into p from public.profiles where username = lower(trim(p_username));
  if p.id is null or (p.banned_until is not null and p.banned_until > now()) then return null; end if;
  return json_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'avatar_color', p.avatar_color,
    'banner_url', p.banner_url, 'banner_color', p.banner_color, 'bio', p.bio, 'links', coalesce(p.links, '[]'::jsonb),
    'verified', p.site_role in ('owner', 'admin') or (p.premium_until is not null and p.premium_until > now() and p.premium_tier is not null),
    'role', p.site_role,
    'followers', (select count(*) from public.gram_follows f where f.followee_id = p.id),
    'following', (select count(*) from public.gram_follows f where f.follower_id = p.id),
    'posts', (select count(*) from public.gram_posts g where g.author_id = p.id),
    'likes', coalesce((select sum(g.like_count) from public.gram_posts g where g.author_id = p.id), 0),
    'is_following', me is not null and exists (select 1 from public.gram_follows f where f.follower_id = me and f.followee_id = p.id),
    'follows_you', me is not null and exists (select 1 from public.gram_follows f where f.follower_id = p.id and f.followee_id = me),
    'grid', coalesce((select json_agg(x order by x.created_at desc) from (
        select g.id, g.kind, g.media -> 0 as cover, jsonb_array_length(g.media) as count, g.like_count, g.comment_count, g.view_count, g.created_at
        from public.gram_posts g where g.author_id = p.id order by g.created_at desc limit 60) x), '[]'::json),
    'stories', coalesce((select json_agg(s order by s.created_at) from (
        select st.id, st.media, st.caption, st.created_at, st.expires_at, st.like_count
        from public.gram_stories st where st.author_id = p.id and st.expires_at > now()) s), '[]'::json)
  );
end;
$$;

create or replace function public.gram_feed(p_scope text default 'discover', p_kind text default null, p_before timestamptz default null, p_limit int default 20)
returns setof json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', g.id, 'author_id', g.author_id, 'kind', g.kind, 'media', g.media, 'caption', g.caption,
    'like_count', g.like_count, 'comment_count', g.comment_count, 'view_count', g.view_count, 'created_at', g.created_at,
    'liked', exists (select 1 from public.gram_likes l where l.post_id = g.id and l.user_id = auth.uid()),
    'following', exists (select 1 from public.gram_follows f where f.follower_id = auth.uid() and f.followee_id = g.author_id))
  from public.gram_posts g
  join public.profiles a on a.id = g.author_id and (a.banned_until is null or a.banned_until < now())
  where (p_kind is null or g.kind = p_kind)
    and (p_before is null or g.created_at < p_before)
    and (p_scope <> 'following' or g.author_id = auth.uid() or exists (select 1 from public.gram_follows f where f.follower_id = auth.uid() and f.followee_id = g.author_id))
  order by case when p_scope = 'discover' and p_before is null then (g.like_count * 2 + g.comment_count * 3 + least(g.view_count, 500) / 25)::float / power(extract(epoch from (now() - g.created_at)) / 3600 + 2, 1.3) end desc nulls last,
           g.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function public.gram_story_tray()
returns setof json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'author_id', s.author_id,
    'latest', max(s.created_at),
    'count', count(*),
    'unseen', count(*) filter (where not exists (select 1 from public.gram_story_views v where v.story_id = s.id and v.viewer_id = auth.uid())))
  from public.gram_stories s
  where s.expires_at > now()
    and (s.author_id = auth.uid() or exists (select 1 from public.gram_follows f where f.follower_id = auth.uid() and f.followee_id = s.author_id)
         or exists (select 1 from public.friendships fr where fr.status = 'accepted' and ((fr.requester_id = auth.uid() and fr.addressee_id = s.author_id) or (fr.addressee_id = auth.uid() and fr.requester_id = s.author_id))))
  group by s.author_id
  order by (s.author_id = auth.uid()) desc, max(s.created_at) desc
  limit 60;
$$;

revoke execute on function public.change_username(text), public.gram_view_story(uuid), public.gram_story_tray(), public.gram_count(), public.gram_story_expiry() from public, anon;
grant execute on function public.change_username(text), public.gram_view_story(uuid), public.gram_story_tray(), public.gram_feed(text, text, timestamptz, int) to authenticated;
grant execute on function public.gram_profile(text), public.gram_view(uuid) to anon, authenticated;
