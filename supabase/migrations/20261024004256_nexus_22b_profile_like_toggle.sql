alter table public.profile_likes add column if not exists active boolean not null default true;

create or replace function public.toggle_profile_like(p_profile uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  was boolean;
  n int;
begin
  if auth.uid() is null or auth.uid() = p_profile then raise exception 'You can''t like your own profile'; end if;
  if public.is_banned() then raise exception 'You are banned'; end if;
  select active into was from public.profile_likes where profile_id = p_profile and user_id = auth.uid();
  insert into public.profile_likes (profile_id, user_id, active) values (p_profile, auth.uid(), true)
  on conflict (profile_id, user_id) do update set active = not public.profile_likes.active, created_at = now();
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set like_count = greatest(0, like_count + case when coalesce(was, false) then -1 else 1 end)
  where id = p_profile returning like_count into n;
  perform set_config('nexus.admin_write', 'off', true);
  return json_build_object('liked', not coalesce(was, false), 'count', n);
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.expired_messages(int) from authenticated;
