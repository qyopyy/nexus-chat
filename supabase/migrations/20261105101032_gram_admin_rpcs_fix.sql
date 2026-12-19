create or replace function public.admin_set_username(p_user uuid, p_username text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v text := lower(trim(coalesce(p_username, '')));
  old text;
  target_rank int;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_user is null then raise exception 'Missing user'; end if;
  select public.role_rank(site_role) into target_rank from public.profiles where id = p_user;
  if target_rank is null then raise exception 'User not found'; end if;
  if p_user <> auth.uid() and target_rank >= public.my_rank() then
    raise exception 'Cannot rename someone at or above your rank';
  end if;
  perform public.check_username_rules(v);
  select username into old from public.profiles where id = p_user;
  if old = v then return v; end if;
  if exists (select 1 from public.profiles where username = v and id <> p_user)
     or exists (select 1 from public.username_aliases where username = v and user_id <> p_user) then
    raise exception 'That username is taken';
  end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set username = v where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  insert into public.username_changes (user_id, old_name, new_name) values (p_user, old, v);
  insert into public.admin_actions (actor_id, action, target_id, detail)
    values (auth.uid(), 'set_username', p_user, jsonb_build_object('old', old, 'new', v));
  return v;
end;
$$;
revoke all on function public.admin_set_username(uuid, text) from public;
grant execute on function public.admin_set_username(uuid, text) to authenticated;

create or replace function public.mod_remove_gram_post(p_post uuid, p_reason text default '')
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  a uuid;
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  select author_id into a from public.gram_posts where id = p_post;
  if a is null then raise exception 'Post not found'; end if;
  delete from public.gram_posts where id = p_post;
  insert into public.admin_actions (actor_id, action, target_id, detail)
    values (auth.uid(), 'remove_gram_post', a, jsonb_build_object('post_id', p_post, 'reason', coalesce(p_reason,'')));
  update public.gram_reports set status = 'removed', reviewed_at = now(), reviewed_by = auth.uid()
    where post_id = p_post and status = 'open';
  return true;
end;
$$;
revoke all on function public.mod_remove_gram_post(uuid, text) from public;
grant execute on function public.mod_remove_gram_post(uuid, text) to authenticated;

create or replace function public.gram_admin_stats()
returns json
language sql
stable
security definer
set search_path to ''
as $$
  select case when public.my_rank() < 2 then json_build_object('error','staff only') else json_build_object(
    'posts', (select count(*)::int from public.gram_posts),
    'shorts', (select count(*)::int from public.gram_posts where kind = 'short'),
    'stories_live', (select count(*)::int from public.gram_stories where expires_at > now()),
    'follows', (select count(*)::int from public.gram_follows),
    'reports_open', (select count(*)::int from public.gram_reports where status = 'open'),
    'likes', (select count(*)::int from public.gram_likes)
  ) end;
$$;
revoke all on function public.gram_admin_stats() from public;
grant execute on function public.gram_admin_stats() to authenticated;
