alter table public.profiles
  add column if not exists channel_description text check (char_length(channel_description) <= 1000);

create table if not exists public.videos (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles (id) on delete cascade,
  title             text not null default 'Untitled' check (char_length(title) between 1 and 100),
  description       text not null default '' check (char_length(description) <= 5000),
  slug              text unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  links             jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 12),
  tags              text[] not null default '{}',
  category          text check (char_length(category) <= 40),
  visibility        text not null default 'private' check (visibility in ('public', 'unlisted', 'private')),
  status            text not null default 'uploading' check (status in ('uploading', 'ready', 'failed')),
  made_for_kids     boolean not null default false,
  comments_enabled  boolean not null default true,
  video_path        text check (char_length(video_path) <= 400),
  thumb_url         text check (char_length(thumb_url) <= 600),
  mime              text check (char_length(mime) <= 100),
  width             int,
  height            int,
  duration          real,
  bytes             bigint,
  views             bigint not null default 0,
  likes             int not null default 0,
  dislikes          int not null default 0,
  comment_count     int not null default 0,
  publish_at        timestamptz,
  published_at      timestamptz,
  removed_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists videos_owner_idx on public.videos (owner_id, created_at desc);
create index if not exists videos_feed_idx on public.videos (visibility, published_at desc);

create table if not exists public.video_reactions (
  video_id   uuid not null references public.videos (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  value      smallint not null check (value in (-1, 0, 1)),
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);
create index if not exists video_reactions_user_idx on public.video_reactions (user_id);

create table if not exists public.video_comments (
  id         uuid primary key default gen_random_uuid(),
  video_id   uuid not null references public.videos (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  parent_id  uuid references public.video_comments (id) on delete cascade,
  content    text not null check (char_length(content) between 1 and 5000),
  pinned     boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists video_comments_video_idx on public.video_comments (video_id, created_at desc);
create index if not exists video_comments_author_idx on public.video_comments (author_id);
create index if not exists video_comments_parent_idx on public.video_comments (parent_id);

create table if not exists public.video_views (
  video_id  uuid not null references public.videos (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  day       date not null default current_date,
  watched   real not null default 0,
  primary key (video_id, viewer_id, day)
);
create index if not exists video_views_day_idx on public.video_views (video_id, day);
create index if not exists video_views_viewer_idx on public.video_views (viewer_id);

create table if not exists public.channel_subs (
  channel_id    uuid not null references public.profiles (id) on delete cascade,
  subscriber_id uuid not null references public.profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (channel_id, subscriber_id),
  check (channel_id <> subscriber_id)
);
create index if not exists channel_subs_sub_idx on public.channel_subs (subscriber_id);

alter table public.videos enable row level security;
alter table public.video_reactions enable row level security;
alter table public.video_comments enable row level security;
alter table public.video_views enable row level security;
alter table public.channel_subs enable row level security;

create or replace function public.video_watchable(p_video uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.videos v where v.id = p_video and v.removed_at is null
                 and (v.owner_id = (select auth.uid()) or public.my_rank() >= 2
                      or (v.status = 'ready' and v.visibility <> 'private' and coalesce(v.publish_at, v.created_at) <= now())));
$$;

create policy "videos read" on public.videos for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.my_rank()) >= 2
         or (removed_at is null and status = 'ready' and visibility <> 'private' and coalesce(publish_at, created_at) <= now()));
create policy "videos insert" on public.videos for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_banned() and views = 0 and likes = 0);
create policy "videos update" on public.videos for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "videos remove" on public.videos for delete to authenticated using (owner_id = (select auth.uid()));

create or replace function public.protect_video_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.views is distinct from old.views or new.likes is distinct from old.likes or new.dislikes is distinct from old.dislikes
     or new.comment_count is distinct from old.comment_count or new.owner_id is distinct from old.owner_id
     or new.removed_at is distinct from old.removed_at then
    raise exception 'Not allowed';
  end if;
  if new.visibility <> 'private' and new.status = 'ready' and new.published_at is null then
    new.published_at := greatest(now(), coalesce(new.publish_at, now()));
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger protect_video before update on public.videos for each row execute function public.protect_video_columns();

create policy "reactions read own" on public.video_reactions for select to authenticated using (user_id = (select auth.uid()));
create policy "comments read" on public.video_comments for select to authenticated using (public.video_watchable(video_id));
create policy "subs read" on public.channel_subs for select to authenticated using (true);
create policy "subs insert" on public.channel_subs for insert to authenticated with check (subscriber_id = (select auth.uid()));
create policy "subs remove" on public.channel_subs for delete to authenticated using (subscriber_id = (select auth.uid()));
create policy "views read own channel" on public.video_views for select to authenticated
  using (exists (select 1 from public.videos v where v.id = video_id and (v.owner_id = (select auth.uid()) or public.my_rank() >= 3)));

create or replace function public.react_video(p_video uuid, p_value int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  old_v smallint;
  new_v smallint := case when p_value in (1, -1) then p_value else 0 end;
  me uuid := auth.uid();
begin
  if me is null or not public.video_watchable(p_video) then raise exception 'Video not found'; end if;
  select value into old_v from public.video_reactions where video_id = p_video and user_id = me;
  old_v := coalesce(old_v, 0);
  insert into public.video_reactions (video_id, user_id, value) values (p_video, me, new_v)
  on conflict (video_id, user_id) do update set value = excluded.value, created_at = now();
  perform set_config('nexus.admin_write', 'on', true);
  update public.videos
  set likes = likes - (old_v = 1)::int + (new_v = 1)::int,
      dislikes = dislikes - (old_v = -1)::int + (new_v = -1)::int
  where id = p_video;
  perform set_config('nexus.admin_write', 'off', true);
  return (select json_build_object('likes', likes, 'dislikes', dislikes, 'mine', new_v) from public.videos where id = p_video);
end;
$$;

create or replace function public.record_view(p_video uuid, p_watched real)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  fresh boolean;
begin
  if me is null or not public.video_watchable(p_video) then return; end if;
  insert into public.video_views (video_id, viewer_id, watched) values (p_video, me, greatest(coalesce(p_watched, 0), 0))
  on conflict (video_id, viewer_id, day) do update set watched = greatest(public.video_views.watched, excluded.watched)
  returning (xmax = 0) into fresh;
  if fresh then
    perform set_config('nexus.admin_write', 'on', true);
    update public.videos set views = views + 1 where id = p_video;
    perform set_config('nexus.admin_write', 'off', true);
  end if;
end;
$$;

create or replace function public.add_video_comment(p_video uuid, p_content text, p_parent uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
begin
  if auth.uid() is null or not public.video_watchable(p_video) then raise exception 'Video not found'; end if;
  if public.is_banned() or public.is_muted() then raise exception 'You can''t comment right now'; end if;
  if not coalesce((select comments_enabled from public.videos where id = p_video), false) then raise exception 'Comments are turned off'; end if;
  insert into public.video_comments (video_id, author_id, parent_id, content) values (p_video, auth.uid(), p_parent, trim(p_content)) returning id into cid;
  perform set_config('nexus.admin_write', 'on', true);
  update public.videos set comment_count = comment_count + 1 where id = p_video;
  perform set_config('nexus.admin_write', 'off', true);
  return cid;
end;
$$;

create or replace function public.remove_video_comment(p_comment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.video_comments;
  owner uuid;
begin
  select * into c from public.video_comments where id = p_comment;
  if c.id is null or c.deleted_at is not null then raise exception 'Comment not found'; end if;
  select owner_id into owner from public.videos where id = c.video_id;
  if auth.uid() <> c.author_id and auth.uid() is distinct from owner then perform public.assert_can_moderate(c.author_id, 2); end if;
  update public.video_comments set deleted_at = now() where id = p_comment;
  perform set_config('nexus.admin_write', 'on', true);
  update public.videos set comment_count = greatest(comment_count - 1, 0) where id = c.video_id;
  perform set_config('nexus.admin_write', 'off', true);
end;
$$;

create or replace function public.pin_video_comment(p_comment uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  vid uuid;
begin
  select video_id into vid from public.video_comments where id = p_comment;
  if not exists (select 1 from public.videos where id = vid and owner_id = auth.uid()) then raise exception 'Only the creator can pin'; end if;
  if p_pin then update public.video_comments set pinned = false where video_id = vid; end if;
  update public.video_comments set pinned = p_pin where id = p_comment;
end;
$$;

create or replace function public.mod_remove_video(p_video uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
begin
  select owner_id into owner from public.videos where id = p_video;
  if owner is null then raise exception 'Video not found'; end if;
  perform public.assert_can_moderate(owner, 2);
  perform set_config('nexus.admin_write', 'on', true);
  update public.videos set removed_at = now() where id = p_video;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(owner, 'remove_video', jsonb_build_object('video', p_video, 'reason', p_reason));
end;
$$;

create or replace function public.channel_daily_views(p_days int, p_video uuid default null)
returns table (day date, views bigint, watch_seconds double precision)
language sql stable security definer set search_path = '' as $$
  select d::date, count(vv.viewer_id), coalesce(sum(vv.watched), 0)
  from generate_series(current_date - (least(greatest(p_days, 1), 365) - 1), current_date, interval '1 day') d
  left join public.video_views vv on vv.day = d::date
    and vv.video_id in (select id from public.videos where owner_id = auth.uid() and (p_video is null or id = p_video))
  group by d order by d;
$$;

create or replace function public.slug_free(p_slug text, p_video uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.videos where slug = lower(p_slug) and id is distinct from p_video);
$$;
