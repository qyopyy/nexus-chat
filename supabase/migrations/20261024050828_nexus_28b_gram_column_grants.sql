revoke insert, update on public.gram_posts from anon, authenticated;
grant insert (author_id, kind, media, caption), update (caption) on public.gram_posts to authenticated;
revoke insert, update on public.gram_stories from anon, authenticated;
grant insert (author_id, media, caption, duration_h) on public.gram_stories to authenticated;
revoke insert, update on public.gram_comments from anon, authenticated;
grant insert (post_id, author_id, body) on public.gram_comments to authenticated;
revoke insert, update, delete on public.gram_follows, public.gram_likes, public.gram_story_likes from anon;
revoke update on public.gram_follows, public.gram_likes, public.gram_story_likes, public.gram_story_views, public.username_changes from authenticated;
revoke insert, delete on public.gram_story_views, public.username_changes from anon, authenticated;
