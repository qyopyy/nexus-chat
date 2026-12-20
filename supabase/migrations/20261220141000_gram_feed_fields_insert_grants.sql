-- NexusGram: persist mood / remix / genre, and return those fields from the feed.
-- Unapplied until the owner approves. Do not run this against production from an agent.
-- RLS stays in place: authors still insert only their own rows, and saves stay private.

grant insert (mood, remix_of, genre) on public.gram_posts to authenticated;

create or replace function public.gram_feed(p_scope text default 'discover', p_kind text default null, p_before timestamptz default null, p_limit int default 20)
returns setof json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', g.id, 'author_id', g.author_id, 'kind', g.kind, 'media', g.media, 'caption', g.caption,
    'like_count', g.like_count, 'comment_count', g.comment_count, 'view_count', g.view_count, 'created_at', g.created_at,
    'liked', exists (select 1 from public.gram_likes l where l.post_id = g.id and l.user_id = auth.uid()),
    'following', exists (select 1 from public.gram_follows f where f.follower_id = auth.uid() and f.followee_id = g.author_id),
    'saved', exists (select 1 from public.gram_saves s where s.post_id = g.id and s.user_id = auth.uid()),
    'mood', g.mood, 'genre', g.genre, 'remix_of', g.remix_of)
  from public.gram_posts g
  join public.profiles a on a.id = g.author_id and (a.banned_until is null or a.banned_until < now())
  where (p_kind is null or g.kind = p_kind)
    and (p_before is null or g.created_at < p_before)
    and (p_scope <> 'following' or g.author_id = auth.uid() or exists (select 1 from public.gram_follows f where f.follower_id = auth.uid() and f.followee_id = g.author_id))
  order by case when p_scope = 'discover' and p_before is null then (g.like_count * 2 + g.comment_count * 3 + least(g.view_count, 500) / 25)::float / power(extract(epoch from (now() - g.created_at)) / 3600 + 2, 1.3) end desc nulls last,
           g.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke execute on function public.gram_feed(text, text, timestamptz, int) from public, anon;
grant execute on function public.gram_feed(text, text, timestamptz, int) to authenticated;
