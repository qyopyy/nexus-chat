create or replace function public.wiki_decide(p_slug text, p_approve boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.wiki_articles;
begin
  if not public.can_review() then raise exception 'Staff only'; end if;
  select * into a from public.wiki_articles where slug = lower(trim(coalesce(p_slug, ''))) for update;
  if not found then raise exception 'Article not found'; end if;
  if a.status not in ('pending', 'declined') then raise exception 'This article is not waiting for review'; end if;
  if p_approve then
    update public.wiki_articles set status = 'published', decline_reason = null, updated_at = now() where id = a.id;
  else
    update public.wiki_articles set status = 'declined', decline_reason = left(nullif(trim(coalesce(p_reason, '')), ''), 500), updated_at = now() where id = a.id;
  end if;
  perform public.log_admin(a.created_by, case when p_approve then 'wiki_approve' else 'wiki_decline' end,
    jsonb_build_object('slug', a.slug, 'title', a.title, 'reason', p_reason));
end;
$$;

create or replace function public.wiki_set_protection(p_slug text, p_level text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.wiki_articles;
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  if p_level not in ('none', 'semi', 'full') then raise exception 'Unknown protection level'; end if;
  update public.wiki_articles set protection = p_level where slug = lower(trim(coalesce(p_slug, ''))) returning * into a;
  if not found then raise exception 'Article not found'; end if;
  perform public.log_admin(a.created_by, 'wiki_protect', jsonb_build_object('slug', a.slug, 'level', p_level));
end;
$$;

create or replace function public.wiki_delete(p_slug text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.wiki_articles;
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  update public.wiki_articles set status = 'deleted', decline_reason = left(nullif(trim(coalesce(p_reason, '')), ''), 500), updated_at = now()
  where slug = lower(trim(coalesce(p_slug, ''))) returning * into a;
  if not found then raise exception 'Article not found'; end if;
  perform public.log_admin(a.created_by, 'wiki_delete', jsonb_build_object('slug', a.slug, 'title', a.title, 'reason', p_reason));
end;
$$;

create or replace function public.wiki_restore(p_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.wiki_articles;
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  update public.wiki_articles set status = 'published', decline_reason = null, updated_at = now()
  where slug = lower(trim(coalesce(p_slug, ''))) and status = 'deleted' returning * into a;
  if not found then raise exception 'Nothing to restore'; end if;
  perform public.log_admin(a.created_by, 'wiki_restore', jsonb_build_object('slug', a.slug));
end;
$$;

create or replace function public.wiki_admin_articles(p_status text default null, p_q text default '', p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pat text := '%' || regexp_replace(trim(coalesce(p_q, '')), '([\\%_])', '\\\1', 'g') || '%';
begin
  if not public.can_review() then raise exception 'Staff only'; end if;
  return coalesce((
    select jsonb_agg(x) from (
      select jsonb_build_object(
        'slug', a.slug, 'title', a.title, 'status', a.status, 'protection', a.protection,
        'created_at', a.created_at, 'updated_at', a.updated_at, 'decline_reason', a.decline_reason,
        'size', r.size, 'revisions', (select count(*) from public.wiki_revisions x where x.article_id = a.id),
        'snippet', left(regexp_replace(r.body, '[#*\[\]{}<>|]', '', 'g'), 200),
        'author', public.wiki_author_json(a.created_by)
      ) x
      from public.wiki_articles a left join public.wiki_revisions r on r.id = a.current_rev
      where (p_status is null or p_status = '' or p_status = 'all' or a.status = p_status)
        and (trim(coalesce(p_q, '')) = '' or a.title ilike pat or a.slug ilike pat)
      order by case a.status when 'pending' then 0 else 1 end, a.updated_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 300)
    ) q
  ), '[]'::jsonb);
end;
$$;

create or replace function public.wiki_admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 2 and not public.can_review() then raise exception 'Staff only'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles where not is_bot),
    'new_users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days' and not is_bot),
    'banned', (select count(*) from public.profiles where banned_until = 'infinity'),
    'timed_out', (select count(*) from public.profiles where banned_until > now() and banned_until <> 'infinity'),
    'muted', (select count(*) from public.profiles where muted_until > now()),
    'wiki_blocked', (select count(*) from public.wiki_blocks where until is null or until > now()),
    'staff', (select count(*) from public.profiles where public.role_rank(site_role) >= 2),
    'vip', (select count(*) from public.profiles where site_role = 'vip'),
    'premium', (select count(*) from public.profiles where premium_until > now()),
    'verified', (select count(*) from public.user_badges ub join public.badges b on b.id = ub.badge_id where b.key = 'verified' and ub.revoked_at is null),
    'early', (select count(*) from public.user_badges ub join public.badges b on b.id = ub.badge_id where b.key = 'early' and ub.revoked_at is null),
    'articles', jsonb_build_object(
      'published', (select count(*) from public.wiki_articles where status = 'published'),
      'pending', (select count(*) from public.wiki_articles where status = 'pending'),
      'declined', (select count(*) from public.wiki_articles where status = 'declined'),
      'deleted', (select count(*) from public.wiki_articles where status = 'deleted')
    ),
    'edits_24h', (select count(*) from public.wiki_revisions where created_at > now() - interval '24 hours'),
    'edits_7d', (select count(*) from public.wiki_revisions where created_at > now() - interval '7 days'),
    'editors_7d', (select count(distinct author_id) from public.wiki_revisions where created_at > now() - interval '7 days'),
    'daily', (
      select jsonb_agg(jsonb_build_object('d', to_char(d.day, 'YYYY-MM-DD'), 'n', coalesce(c.n, 0)) order by d.day)
      from generate_series(current_date - 13, current_date, interval '1 day') as d(day)
      left join (select created_at::date as day, count(*) n from public.wiki_revisions where created_at > current_date - 14 group by 1) c on c.day = d.day::date
    ),
    'top_editors', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object('author', public.wiki_author_json(r.author_id), 'edits', count(*)) x
        from public.wiki_revisions r where r.created_at > now() - interval '30 days' and r.author_id is not null
        group by r.author_id order by count(*) desc limit 5
      ) q
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.wiki_admin_users(p_search text default '', p_filter text default 'all', p_limit integer default 40, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rk integer := public.my_rank();
  q text := trim(coalesce(p_search, ''));
  pat text := '%' || regexp_replace(trim(coalesce(p_search, '')), '([\\%_])', '\\\1', 'g') || '%';
  f text := coalesce(nullif(p_filter, ''), 'all');
  total integer;
  rows jsonb;
begin
  if rk < 2 then raise exception 'Staff only'; end if;
  select count(*) into total
  from public.profiles p left join auth.users u on u.id = p.id
  where (q = '' or p.username ilike pat or p.display_name ilike pat or p.id::text = q or (rk >= 3 and u.email ilike pat))
    and case f
      when 'staff' then public.role_rank(p.site_role) >= 2
      when 'vip' then p.site_role = 'vip' or exists (select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null and b.key = 'vip')
      when 'premium' then p.premium_until > now()
      when 'verified' then exists (select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null and b.key = 'verified')
      when 'early' then exists (select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null and b.key = 'early')
      when 'banned' then p.banned_until = 'infinity'
      when 'timeout' then p.banned_until > now() and p.banned_until <> 'infinity'
      when 'muted' then p.muted_until > now()
      when 'blocked' then exists (select 1 from public.wiki_blocks wb where wb.user_id = p.id and (wb.until is null or wb.until > now()))
      when 'new' then p.created_at > now() - interval '7 days'
      else true end;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into rows from (
    select jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'avatar_color', p.avatar_color,
      'site_role', p.site_role, 'member_no', p.member_no, 'created_at', p.created_at,
      'banned', p.banned_until = 'infinity',
      'timed_out', p.banned_until > now() and p.banned_until <> 'infinity',
      'banned_until', case when p.banned_until > now() then p.banned_until end,
      'ban_reason', case when p.banned_until > now() then p.ban_reason end,
      'muted_until', case when p.muted_until > now() then p.muted_until end,
      'premium_tier', case when p.premium_until > now() then p.premium_tier end,
      'premium_until', case when p.premium_until > now() then p.premium_until end,
      'email', case when rk >= 3 then u.email::text end,
      'edits', (select count(*) from public.wiki_revisions r where r.author_id = p.id),
      'wiki_blocked', exists (select 1 from public.wiki_blocks wb where wb.user_id = p.id and (wb.until is null or wb.until > now())),
      'badges', coalesce((
        select jsonb_agg(jsonb_build_object('key', b.key, 'name', b.name, 'icon', b.icon, 'color', b.color) order by b.priority desc)
        from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null
      ), '[]'::jsonb)
    ) x
    from public.profiles p left join auth.users u on u.id = p.id
    where (q = '' or p.username ilike pat or p.display_name ilike pat or p.id::text = q or (rk >= 3 and u.email ilike pat))
      and case f
        when 'staff' then public.role_rank(p.site_role) >= 2
        when 'vip' then p.site_role = 'vip' or exists (select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null and b.key = 'vip')
        when 'premium' then p.premium_until > now()
        when 'verified' then exists (select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null and b.key = 'verified')
        when 'early' then exists (select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id and ub.revoked_at is null and b.key = 'early')
        when 'banned' then p.banned_until = 'infinity'
        when 'timeout' then p.banned_until > now() and p.banned_until <> 'infinity'
        when 'muted' then p.muted_until > now()
        when 'blocked' then exists (select 1 from public.wiki_blocks wb where wb.user_id = p.id and (wb.until is null or wb.until > now()))
        when 'new' then p.created_at > now() - interval '7 days'
        else true end
    order by public.role_rank(p.site_role) desc, p.created_at desc
    limit least(greatest(coalesce(p_limit, 40), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
  ) q;
  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

create or replace function public.wiki_admin_user(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rk integer := public.my_rank();
  p public.profiles;
  wb public.wiki_blocks;
begin
  if rk < 2 then raise exception 'Staff only'; end if;
  select * into p from public.profiles where id = p_user;
  if not found then raise exception 'User not found'; end if;
  select * into wb from public.wiki_blocks where user_id = p_user and (until is null or until > now());
  return jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'avatar_color', p.avatar_color,
    'bio', p.bio, 'site_role', p.site_role, 'rank', public.role_rank(p.site_role), 'member_no', p.member_no, 'created_at', p.created_at,
    'email', case when rk >= 3 then (select u.email::text from auth.users u where u.id = p.id) end,
    'last_sign_in', case when rk >= 3 then (select u.last_sign_in_at from auth.users u where u.id = p.id) end,
    'banned', p.banned_until = 'infinity',
    'timed_out', p.banned_until > now() and p.banned_until <> 'infinity',
    'banned_until', case when p.banned_until > now() then p.banned_until end,
    'ban_reason', case when p.banned_until > now() then p.ban_reason end,
    'muted_until', case when p.muted_until > now() then p.muted_until end,
    'mute_reason', case when p.muted_until > now() then p.mute_reason end,
    'premium_tier', case when p.premium_until > now() then p.premium_tier end,
    'premium_until', case when p.premium_until > now() then p.premium_until end,
    'wiki_block', case when wb.user_id is not null then jsonb_build_object('until', wb.until, 'reason', wb.reason) end,
    'edits', (select count(*) from public.wiki_revisions r where r.author_id = p.id),
    'articles', (select count(*) from public.wiki_articles a where a.created_by = p.id and a.status <> 'deleted'),
    'messages', (select count(*) from public.messages m where m.author_id = p.id),
    'sessions', (select count(*) from auth.sessions s where s.user_id = p.id),
    'open_reports', (select count(*) from public.reports r where r.target_user = p.id and r.status = 'open'),
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', b.key, 'name', b.name, 'icon', b.icon, 'color', b.color, 'description', b.description,
        'has', exists (select 1 from public.user_badges ub where ub.user_id = p.id and ub.badge_id = b.id and ub.revoked_at is null)
      ) order by b.priority desc)
      from public.badges b where b.archived_at is null
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(x order by (x->>'id')::bigint desc) from (
        select jsonb_build_object('id', aa.id, 'action', aa.action, 'detail', aa.detail, 'at', aa.created_at, 'actor', public.wiki_author_json(aa.actor_id)) x
        from public.admin_actions aa where aa.target_id = p.id order by aa.id desc limit 15
      ) q
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.wiki_admin_kick(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.assert_can_moderate(p_user, 2);
  perform public.protect_site_owner(p_user);
  if p_user = auth.uid() then raise exception 'You cannot kick yourself'; end if;
  delete from auth.sessions where user_id = p_user;
  get diagnostics n = row_count;
  perform public.log_admin(p_user, 'kick', jsonb_build_object('sessions', n));
  return n;
end;
$$;

create or replace function public.wiki_admin_block(p_user uuid, p_minutes integer default null, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  perform public.protect_site_owner(p_user);
  if p_user = auth.uid() then raise exception 'You cannot block yourself'; end if;
  insert into public.wiki_blocks (user_id, until, reason, blocked_by)
  values (p_user, case when p_minutes is null then null else now() + make_interval(mins => p_minutes) end, left(nullif(trim(coalesce(p_reason, '')), ''), 300), auth.uid())
  on conflict (user_id) do update set until = excluded.until, reason = excluded.reason, blocked_by = excluded.blocked_by, created_at = now();
  perform public.log_admin(p_user, 'wiki_block', jsonb_build_object('minutes', p_minutes, 'reason', p_reason));
end;
$$;

create or replace function public.wiki_admin_unblock(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_can_moderate(p_user, 2);
  delete from public.wiki_blocks where user_id = p_user;
  perform public.log_admin(p_user, 'wiki_unblock', '{}'::jsonb);
end;
$$;

create or replace function public.wiki_admin_set_badge(p_user uuid, p_key text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.badges;
begin
  perform public.assert_can_moderate(null, 3);
  perform public.protect_site_owner(p_user);
  select * into b from public.badges where key = p_key and archived_at is null;
  if not found then raise exception 'Unknown badge'; end if;
  if p_key in ('founder', 'admin', 'staff', 'moderator', 'developer', 'partner') and public.my_rank() < 5 then
    raise exception 'Only the founder can change that badge';
  end if;
  if p_on then
    insert into public.user_badges (user_id, badge_id, granted_by) values (p_user, b.id, auth.uid())
    on conflict (user_id, badge_id) do update set revoked_at = null, granted_by = auth.uid(), granted_at = now();
  else
    update public.user_badges set revoked_at = now() where user_id = p_user and badge_id = b.id and revoked_at is null;
  end if;
  perform public.log_admin(p_user, case when p_on then 'grant_badge' else 'revoke_badge' end, jsonb_build_object('badge', b.name));
end;
$$;

create or replace function public.wiki_admin_set_perk(p_user uuid, p_perk text, p_on boolean, p_days integer default 30)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur text;
begin
  perform public.assert_can_moderate(p_user, 3);
  perform public.protect_site_owner(p_user);
  if p_perk not in ('vip', 'premium', 'early', 'verified') then raise exception 'Unknown perk'; end if;
  if p_perk = 'vip' then
    select site_role into cur from public.profiles where id = p_user;
    if cur in ('member', 'vip') then
      perform set_config('nexus.admin_write', 'on', true);
      update public.profiles set site_role = case when p_on then 'vip' else 'member' end where id = p_user;
      perform set_config('nexus.admin_write', 'off', true);
    end if;
    perform public.wiki_admin_set_badge(p_user, 'vip', p_on);
  elsif p_perk = 'premium' then
    if p_on and (p_days is null or p_days < 1 or p_days > 3650) then raise exception 'Pick 1–3650 days'; end if;
    perform set_config('nexus.admin_write', 'on', true);
    update public.profiles set
      premium_tier = case when p_on then 'premium' else null end,
      premium_until = case when p_on then greatest(coalesce(premium_until, now()), now()) + make_interval(days => p_days) else null end
    where id = p_user;
    perform set_config('nexus.admin_write', 'off', true);
    perform public.wiki_admin_set_badge(p_user, 'premium', p_on);
    perform public.log_admin(p_user, case when p_on then 'grant_premium' else 'remove_premium' end, jsonb_build_object('tier', 'premium', 'days', p_days));
  else
    perform public.wiki_admin_set_badge(p_user, p_perk, p_on);
  end if;
end;
$$;

create or replace function public.wiki_admin_audit(p_limit integer default 60, p_offset integer default 0, p_scope text default 'all')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 2 and not public.can_review() then raise exception 'Staff only'; end if;
  return coalesce((
    select jsonb_agg(x) from (
      select jsonb_build_object(
        'id', aa.id, 'action', aa.action, 'detail', aa.detail, 'at', aa.created_at,
        'actor', public.wiki_author_json(aa.actor_id), 'target', public.wiki_author_json(aa.target_id)
      ) x
      from public.admin_actions aa
      where case coalesce(p_scope, 'all')
        when 'wiki' then aa.action like 'wiki\_%'
        when 'users' then aa.action in ('kick', 'ban', 'timeout', 'unban', 'mute', 'unmute', 'set_role', 'grant_badge', 'revoke_badge', 'grant_premium', 'remove_premium', 'revoke_sessions')
        else true end
      order by aa.id desc
      limit least(greatest(coalesce(p_limit, 60), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
    ) q
  ), '[]'::jsonb);
end;
$$;

create or replace function public.wiki_admin_set_settings(p_editing_open boolean, p_review_new boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_can_moderate(null, 3);
  update public.wiki_settings set editing_open = coalesce(p_editing_open, editing_open), review_new = coalesce(p_review_new, review_new),
    updated_by = auth.uid(), updated_at = now() where id = 1;
  perform public.log_admin(null, 'wiki_settings', jsonb_build_object('editing_open', p_editing_open, 'review_new', p_review_new));
end;
$$;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'wiki\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('wiki_author_json', 'wiki_trusted', 'wiki_cannot_edit') then
      continue;
    elsif f.proname in ('wiki_get_article', 'wiki_home', 'wiki_recent_changes', 'wiki_history', 'wiki_revision_body', 'wiki_search', 'wiki_category', 'wiki_random', 'wiki_contribs') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
