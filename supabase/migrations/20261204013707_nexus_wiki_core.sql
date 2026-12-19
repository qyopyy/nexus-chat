create table if not exists public.wiki_settings (
  id integer primary key default 1 check (id = 1),
  editing_open boolean not null default true,
  review_new boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.wiki_settings (id) values (1) on conflict do nothing;

create table if not exists public.wiki_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{0,119}$'),
  title text not null check (char_length(title) between 1 and 120),
  status text not null default 'pending' check (status in ('published', 'pending', 'declined', 'deleted')),
  protection text not null default 'none' check (protection in ('none', 'semi', 'full')),
  current_rev bigint,
  decline_reason text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
create index if not exists wiki_articles_status_idx on public.wiki_articles (status, updated_at desc);
create index if not exists wiki_articles_created_idx on public.wiki_articles (created_at desc);
create index if not exists wiki_articles_created_by_idx on public.wiki_articles (created_by);

create table if not exists public.wiki_revisions (
  id bigint generated always as identity primary key,
  article_id uuid not null references public.wiki_articles (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) <= 120000),
  infobox jsonb not null default '{}'::jsonb,
  categories text[] not null default '{}',
  summary text not null default '' check (char_length(summary) <= 300),
  size integer not null default 0,
  reverted_to bigint,
  created_at timestamptz not null default now()
);
create index if not exists wiki_revisions_article_idx on public.wiki_revisions (article_id, id desc);
create index if not exists wiki_revisions_author_idx on public.wiki_revisions (author_id, id desc);

create table if not exists public.wiki_blocks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  until timestamptz,
  reason text,
  blocked_by uuid,
  created_at timestamptz not null default now()
);

alter table public.wiki_settings enable row level security;
alter table public.wiki_articles enable row level security;
alter table public.wiki_revisions enable row level security;
alter table public.wiki_blocks enable row level security;
revoke all on public.wiki_settings, public.wiki_articles, public.wiki_revisions, public.wiki_blocks from anon, authenticated;

create or replace function public.wiki_author_json(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.id is null then null else jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'avatar_url', p.avatar_url,
    'avatar_color', p.avatar_color,
    'role', p.site_role,
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object('key', b.key, 'name', b.name, 'icon', b.icon, 'color', b.color) order by b.priority desc)
      from (
        select b2.* from public.user_badges ub join public.badges b2 on b2.id = ub.badge_id
        where ub.user_id = p.id and ub.revoked_at is null and b2.archived_at is null
        order by b2.priority desc limit 6
      ) b
    ), '[]'::jsonb)
  ) end
  from (select 1) x left join public.profiles p on p.id = p_user;
$$;

create or replace function public.wiki_trusted(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.rank_of(p_user) >= 1, false) or exists (
    select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id
    where ub.user_id = p_user and ub.revoked_at is null and b.key in ('verified', 'early', 'vip', 'partner', 'founder')
  );
$$;

create or replace function public.wiki_cannot_edit(p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  b public.wiki_blocks;
begin
  select * into p from public.profiles where id = p_user;
  if p.id is null then return 'No Nexus account'; end if;
  if p.banned_until is not null and p.banned_until > now() then return 'Your Nexus account is banned or timed out.'; end if;
  select * into b from public.wiki_blocks where user_id = p_user;
  if found and (b.until is null or b.until > now()) then
    return 'You are blocked from editing the wiki' || coalesce(': ' || nullif(b.reason, ''), '') || '.';
  end if;
  return null;
end;
$$;

create or replace function public.wiki_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.wiki_settings;
  out jsonb;
begin
  if me is null then return null; end if;
  select * into s from public.wiki_settings where id = 1;
  out := public.wiki_author_json(me);
  if out is null then return null; end if;
  return out || jsonb_build_object(
    'rank', public.my_rank(),
    'trusted', public.wiki_trusted(me),
    'blocked', public.wiki_cannot_edit(me),
    'editing_open', s.editing_open,
    'review_new', s.review_new,
    'can_review', public.can_review(),
    'pending_mine', (select count(*) from public.wiki_articles a where a.created_by = me and a.status = 'pending'),
    'declined_mine', (select count(*) from public.wiki_articles a where a.created_by = me and a.status = 'declined')
  );
end;
$$;

create or replace function public.wiki_get_article(p_slug text, p_rev bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rk integer := public.my_rank();
  a public.wiki_articles;
  r public.wiki_revisions;
  s public.wiki_settings;
  can boolean;
begin
  select * into a from public.wiki_articles where slug = lower(trim(coalesce(p_slug, '')));
  if not found then return null; end if;
  if a.status = 'deleted' and rk < 2 then return null; end if;
  if a.status in ('pending', 'declined') and not (rk >= 2 or (me is not null and a.created_by = me)) then return null; end if;
  select * into r from public.wiki_revisions where article_id = a.id and id = coalesce(p_rev, a.current_rev);
  if not found then return null; end if;
  select * into s from public.wiki_settings where id = 1;
  can := me is not null
    and public.wiki_cannot_edit(me) is null
    and (s.editing_open or rk >= 2)
    and a.status <> 'deleted'
    and (a.status = 'published' or a.created_by = me or rk >= 2)
    and (a.protection = 'none' or (a.protection = 'semi' and public.wiki_trusted(me)) or rk >= 2);
  return jsonb_build_object(
    'id', a.id, 'slug', a.slug, 'title', a.title, 'status', a.status, 'protection', a.protection,
    'decline_reason', a.decline_reason, 'created_at', a.created_at,
    'created_by', public.wiki_author_json(a.created_by),
    'rev', jsonb_build_object(
      'id', r.id, 'body', r.body, 'infobox', r.infobox, 'categories', to_jsonb(r.categories),
      'summary', r.summary, 'at', r.created_at, 'size', r.size,
      'author', public.wiki_author_json(r.author_id),
      'is_current', r.id = a.current_rev
    ),
    'can_edit', coalesce(can, false),
    'can_moderate', rk >= 2,
    'is_author', (me is not null and a.created_by = me)
  );
end;
$$;

create or replace function public.wiki_home()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stats', jsonb_build_object(
      'articles', (select count(*) from public.wiki_articles where status = 'published'),
      'edits', (select count(*) from public.wiki_revisions r join public.wiki_articles a on a.id = r.article_id where a.status = 'published'),
      'editors', (select count(distinct r.author_id) from public.wiki_revisions r join public.wiki_articles a on a.id = r.article_id where a.status = 'published')
    ),
    'featured', (
      select jsonb_build_object('slug', a.slug, 'title', a.title, 'snippet', left(regexp_replace(r.body, '[#*\[\]{}<>|]', '', 'g'), 420), 'infobox', r.infobox)
      from public.wiki_articles a join public.wiki_revisions r on r.id = a.current_rev
      where a.status = 'published' and char_length(r.body) > 200
      order by md5(a.slug || current_date::text) limit 1
    ),
    'new', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object('slug', a.slug, 'title', a.title, 'at', a.created_at, 'snippet', left(regexp_replace(r.body, '[#*\[\]{}<>|]', '', 'g'), 110)) x
        from public.wiki_articles a join public.wiki_revisions r on r.id = a.current_rev
        where a.status = 'published' order by a.created_at desc limit 8
      ) q
    ), '[]'::jsonb),
    'updated', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object('slug', a.slug, 'title', a.title, 'at', a.updated_at) x
        from public.wiki_articles a where a.status = 'published' order by a.updated_at desc limit 8
      ) q
    ), '[]'::jsonb),
    'editing_open', (select editing_open from public.wiki_settings where id = 1)
  );
$$;

create or replace function public.wiki_recent_changes(p_limit integer default 60)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by (x->>'rev_id')::bigint desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'rev_id', r.id, 'slug', a.slug, 'title', a.title, 'summary', r.summary, 'size', r.size,
      'delta', r.size - coalesce(prev.size, 0), 'is_new', prev.size is null, 'at', r.created_at,
      'author', public.wiki_author_json(r.author_id)
    ) x
    from public.wiki_revisions r
    join public.wiki_articles a on a.id = r.article_id and a.status = 'published'
    left join lateral (select p.size from public.wiki_revisions p where p.article_id = r.article_id and p.id < r.id order by p.id desc limit 1) prev on true
    order by r.id desc
    limit least(greatest(coalesce(p_limit, 60), 1), 200)
  ) q;
$$;

create or replace function public.wiki_history(p_slug text, p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rk integer := public.my_rank();
  a public.wiki_articles;
begin
  select * into a from public.wiki_articles where slug = lower(trim(coalesce(p_slug, '')));
  if not found then return null; end if;
  if a.status = 'deleted' and rk < 2 then return null; end if;
  if a.status in ('pending', 'declined') and not (rk >= 2 or (me is not null and a.created_by = me)) then return null; end if;
  return jsonb_build_object(
    'slug', a.slug, 'title', a.title, 'status', a.status, 'current_rev', a.current_rev,
    'revisions', coalesce((
      select jsonb_agg(x order by (x->>'rev_id')::bigint desc) from (
        select jsonb_build_object(
          'rev_id', r.id, 'summary', r.summary, 'size', r.size, 'at', r.created_at, 'reverted_to', r.reverted_to,
          'delta', r.size - coalesce(prev.size, 0), 'is_new', prev.size is null,
          'author', public.wiki_author_json(r.author_id)
        ) x
        from public.wiki_revisions r
        left join lateral (select p.size from public.wiki_revisions p where p.article_id = r.article_id and p.id < r.id order by p.id desc limit 1) prev on true
        where r.article_id = a.id
        order by r.id desc limit least(greatest(coalesce(p_limit, 100), 1), 500)
      ) q
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.wiki_revision_body(p_slug text, p_rev bigint)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rk integer := public.my_rank();
  a public.wiki_articles;
  body text;
begin
  select * into a from public.wiki_articles where slug = lower(trim(coalesce(p_slug, '')));
  if not found then return null; end if;
  if a.status = 'deleted' and rk < 2 then return null; end if;
  if a.status in ('pending', 'declined') and not (rk >= 2 or (me is not null and a.created_by = me)) then return null; end if;
  select r.body into body from public.wiki_revisions r where r.article_id = a.id and r.id = p_rev;
  return body;
end;
$$;

create or replace function public.wiki_search(p_q text, p_limit integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := trim(coalesce(p_q, ''));
  esc text;
  pat text;
begin
  if char_length(q) < 1 then return '[]'::jsonb; end if;
  esc := regexp_replace(q, '([\\%_])', '\\\1', 'g');
  pat := '%' || esc || '%';
  return coalesce((
    select jsonb_agg(x) from (
      select jsonb_build_object('slug', a.slug, 'title', a.title, 'snippet', left(regexp_replace(r.body, '[#*\[\]{}<>|]', '', 'g'), 180)) x
      from public.wiki_articles a join public.wiki_revisions r on r.id = a.current_rev
      where a.status = 'published' and (a.title ilike pat or r.body ilike pat)
      order by (lower(a.title) = lower(q)) desc, (a.title ilike (esc || '%')) desc, (a.title ilike pat) desc, a.updated_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) q2
  ), '[]'::jsonb);
end;
$$;

create or replace function public.wiki_category(p_cat text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('slug', a.slug, 'title', a.title) x
    from public.wiki_articles a join public.wiki_revisions r on r.id = a.current_rev
    where a.status = 'published' and exists (select 1 from unnest(r.categories) c where lower(c) = lower(trim(p_cat)))
    order by a.title limit 300
  ) q;
$$;

create or replace function public.wiki_random()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select slug from public.wiki_articles where status = 'published' order by random() limit 1;
$$;

create or replace function public.wiki_contribs(p_username text, p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rk integer := public.my_rank();
  p public.profiles;
begin
  select * into p from public.profiles where username = lower(trim(coalesce(p_username, '')));
  if not found then return null; end if;
  return jsonb_build_object(
    'user', public.wiki_author_json(p.id) || jsonb_build_object('joined', p.created_at, 'member_no', p.member_no),
    'edit_count', (select count(*) from public.wiki_revisions r join public.wiki_articles a on a.id = r.article_id where r.author_id = p.id and a.status = 'published'),
    'articles', (select count(*) from public.wiki_articles a where a.created_by = p.id and a.status = 'published'),
    'edits', coalesce((
      select jsonb_agg(x order by (x->>'rev_id')::bigint desc) from (
        select jsonb_build_object(
          'rev_id', r.id, 'slug', a.slug, 'title', a.title, 'summary', r.summary, 'size', r.size,
          'delta', r.size - coalesce(prev.size, 0), 'is_new', prev.size is null, 'at', r.created_at
        ) x
        from public.wiki_revisions r
        join public.wiki_articles a on a.id = r.article_id
          and (a.status = 'published' or (a.status in ('pending', 'declined') and (rk >= 2 or (me is not null and a.created_by = me))))
        left join lateral (select pr.size from public.wiki_revisions pr where pr.article_id = r.article_id and pr.id < r.id order by pr.id desc limit 1) prev on true
        where r.author_id = p.id
        order by r.id desc limit least(greatest(coalesce(p_limit, 100), 1), 300)
      ) q
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.wiki_save(
  p_slug text,
  p_title text,
  p_body text,
  p_infobox jsonb default '{}'::jsonb,
  p_categories text[] default '{}',
  p_summary text default '',
  p_base_rev bigint default null,
  p_create boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rk integer;
  staff boolean;
  trusted boolean;
  s public.wiki_settings;
  why text;
  a public.wiki_articles;
  v_slug text := lower(trim(coalesce(p_slug, '')));
  v_title text := trim(coalesce(p_title, ''));
  v_body text := coalesce(p_body, '');
  v_info jsonb := case when jsonb_typeof(p_infobox) = 'object' then p_infobox else '{}'::jsonb end;
  v_cats text[];
  v_status text;
  rid bigint;
begin
  if me is null then raise exception 'Sign in with your Nexus account to edit'; end if;
  why := public.wiki_cannot_edit(me);
  if why is not null then raise exception '%', why; end if;
  rk := public.my_rank();
  staff := rk >= 2;
  trusted := public.wiki_trusted(me);
  select * into s from public.wiki_settings where id = 1;
  if not coalesce(s.editing_open, true) and not staff then raise exception 'Editing is paused right now'; end if;
  if exists (select 1 from public.site_settings where read_only) and not staff then raise exception 'Nexus is read-only right now'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9_-]{0,119}$' then raise exception 'That page name is not allowed'; end if;
  if v_slug in ('special', 'category', 'admin', 'user', 'login', 'edit', 'history', 'new', 'api', 'help') then raise exception 'That page name is reserved'; end if;
  if char_length(trim(v_body)) < 1 then raise exception 'Write something first'; end if;
  if char_length(v_body) > 120000 then raise exception 'That article is too long'; end if;
  if octet_length(v_info::text) > 20000 then raise exception 'The infobox is too large'; end if;
  if not staff and exists (
    select 1 from public.site_settings ss, unnest(ss.blocked_words) w
    where coalesce(w, '') <> '' and position(lower(w) in lower(v_title || ' ' || v_body)) > 0
  ) then raise exception 'That text contains a word that is not allowed here'; end if;
  if not staff and (select count(*) from public.wiki_revisions where author_id = me and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'You are editing very fast. Wait a few minutes.';
  end if;
  v_cats := coalesce((
    select array_agg(c) from (select distinct left(trim(x), 40) c from unnest(coalesce(p_categories, '{}')) x where trim(x) <> '' limit 10) q
  ), '{}');

  select * into a from public.wiki_articles where slug = v_slug for update;

  if p_create then
    if char_length(v_title) < 1 or char_length(v_title) > 120 then raise exception 'Give the article a title (up to 120 characters)'; end if;
    if found and a.status <> 'deleted' then raise exception 'An article with that name already exists'; end if;
    if found and not staff then raise exception 'That page name is not available'; end if;
    if not staff and (select count(*) from public.wiki_articles where created_by = me and created_at > now() - interval '1 hour') >= 5 then
      raise exception 'You have started a lot of articles. Try again in an hour.';
    end if;
    v_status := case when staff or trusted or not s.review_new then 'published' else 'pending' end;
    if found then
      update public.wiki_articles set title = v_title, status = v_status, protection = 'none', decline_reason = null,
        created_by = me, created_at = now() where id = a.id returning * into a;
    else
      insert into public.wiki_articles (slug, title, status, created_by, updated_by) values (v_slug, v_title, v_status, me, me) returning * into a;
    end if;
  else
    if not found then raise exception 'Article not found'; end if;
    if a.status = 'deleted' and not staff then raise exception 'That article was deleted'; end if;
    if a.status in ('pending', 'declined') and a.created_by is distinct from me and not staff then raise exception 'This submission is still in review'; end if;
    if a.protection = 'full' and not staff then raise exception 'This article is protected'; end if;
    if a.protection = 'semi' and not trusted then raise exception 'Only trusted members can edit this article'; end if;
    if p_base_rev is not null and a.current_rev is not null and p_base_rev <> a.current_rev then
      return jsonb_build_object('conflict', true, 'current_rev', a.current_rev);
    end if;
    v_status := case when a.status = 'declined' then 'pending' else a.status end;
  end if;

  insert into public.wiki_revisions (article_id, author_id, body, infobox, categories, summary, size)
  values (a.id, me, v_body, v_info, v_cats, left(trim(coalesce(p_summary, '')), 300), char_length(v_body))
  returning id into rid;
  update public.wiki_articles set current_rev = rid, updated_at = now(), updated_by = me, status = v_status,
    decline_reason = case when v_status = 'pending' then null else decline_reason end
  where id = a.id;
  return jsonb_build_object('slug', a.slug, 'status', v_status, 'rev_id', rid);
end;
$$;

create or replace function public.wiki_revert(p_slug text, p_rev bigint, p_summary text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.wiki_articles;
  r public.wiki_revisions;
  res jsonb;
begin
  select * into a from public.wiki_articles where slug = lower(trim(coalesce(p_slug, '')));
  if not found then raise exception 'Article not found'; end if;
  select * into r from public.wiki_revisions where article_id = a.id and id = p_rev;
  if not found then raise exception 'Revision not found'; end if;
  res := public.wiki_save(a.slug, a.title, r.body, r.infobox, r.categories,
    coalesce(nullif(trim(p_summary), ''), 'Reverted to revision ' || p_rev), null, false);
  if res ? 'rev_id' then
    update public.wiki_revisions set reverted_to = p_rev where id = (res->>'rev_id')::bigint;
  end if;
  return res;
end;
$$;
