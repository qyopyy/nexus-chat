create or replace function public.handle_taken(p_handle text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where username = lower(p_handle))
      or exists (select 1 from public.artist_pages where handle = lower(p_handle));
$$;

create or replace function public.request_artist_claim(p_spotify_id text, p_name text, p_image text, p_handle text, p_proof text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
  h text := lower(trim(p_handle));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.artist_pages where spotify_id = p_spotify_id and owner_id is not null) then
    raise exception 'This artist page is already claimed';
  end if;
  if exists (select 1 from public.artist_claims where spotify_id = p_spotify_id and user_id = auth.uid() and status = 'pending') then
    raise exception 'You already have a pending claim for this artist';
  end if;
  if public.handle_taken(h) and not exists (select 1 from public.artist_pages where handle = h and spotify_id = p_spotify_id) then
    raise exception 'That handle is taken';
  end if;
  insert into public.artist_claims (spotify_id, artist_name, artist_image, requested_handle, user_id, proof)
  values (p_spotify_id, trim(p_name), p_image, h, auth.uid(), nullif(trim(coalesce(p_proof, '')), ''))
  returning id into cid;
  return cid;
end;
$$;

create or replace function public.admin_review_claim(p_claim uuid, p_approve boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  c public.artist_claims;
  pid uuid;
begin
  perform public.assert_can_moderate(null, 3);
  select * into c from public.artist_claims where id = p_claim;
  if c.id is null then raise exception 'Claim not found'; end if;
  if c.status <> 'pending' then raise exception 'Claim already reviewed'; end if;
  update public.artist_claims set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = p_claim;
  if p_approve then
    insert into public.artist_pages (spotify_id, handle, name, image_url, owner_id, verified)
    values (c.spotify_id, c.requested_handle, c.artist_name, c.artist_image, c.user_id, true)
    on conflict (spotify_id) do update set owner_id = excluded.owner_id, verified = true,
      name = excluded.name, image_url = coalesce(excluded.image_url, public.artist_pages.image_url)
    returning id into pid;
    insert into public.user_badges (user_id, badge_id, granted_by)
    select c.user_id, b.id, auth.uid() from public.badges b where b.key = 'artist'
    on conflict (user_id, badge_id) do update set revoked_at = null;
    perform public.log_admin(c.user_id, 'approve_claim', jsonb_build_object('artist', c.artist_name));
  else
    perform public.log_admin(c.user_id, 'reject_claim', jsonb_build_object('artist', c.artist_name));
  end if;
  return pid;
end;
$$;

create or replace function public.update_artist_page(p_page uuid, p_bio text, p_image text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.artist_pages where id = p_page and (owner_id = auth.uid() or public.my_rank() >= 3)) then
    raise exception 'Only the page owner can edit it';
  end if;
  update public.artist_pages
  set bio = nullif(trim(coalesce(p_bio, '')), ''), image_url = coalesce(nullif(trim(coalesce(p_image, '')), ''), image_url)
  where id = p_page;
end;
$$;

create or replace function public.remove_artist_post(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
  owner uuid;
begin
  select ap.author_id, pg.owner_id into author, owner
  from public.artist_posts ap join public.artist_pages pg on pg.id = ap.page_id where ap.id = p_post;
  if author is null then raise exception 'Post not found'; end if;
  if auth.uid() <> author and auth.uid() is distinct from owner then
    perform public.assert_can_moderate(author, 2);
    perform public.log_admin(author, 'delete_post', jsonb_build_object('post', p_post));
  end if;
  update public.artist_posts set deleted_at = now() where id = p_post;
end;
$$;

create or replace function public.remove_artist_comment(p_comment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
  owner uuid;
begin
  select c.author_id, pg.owner_id into author, owner
  from public.artist_post_comments c
  join public.artist_posts ap on ap.id = c.post_id
  join public.artist_pages pg on pg.id = ap.page_id where c.id = p_comment;
  if author is null then raise exception 'Comment not found'; end if;
  if auth.uid() <> author and auth.uid() is distinct from owner then
    perform public.assert_can_moderate(author, 2);
  end if;
  update public.artist_post_comments set deleted_at = now() where id = p_comment;
end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  n int := 0;
  colors text[] := array['#5865F2','#3BA55D','#FAA61A','#ED4245','#EB459E','#2AABEE','#9B59B6','#1ABC9C'];
begin
  base := lower(regexp_replace(
    coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), split_part(new.email, '@', 1), 'user'),
    '[^a-zA-Z0-9_.]', '', 'g'));
  if char_length(base) < 2 then base := 'user' || substr(replace(new.id::text, '-', ''), 1, 6); end if;
  base := substr(base, 1, 28);
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate)
     or exists (select 1 from public.artist_pages where handle = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;
  insert into public.profiles (id, username, display_name, avatar_color)
  values (new.id, candidate,
          coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), candidate),
          colors[1 + floor(random() * array_length(colors, 1))::int]);
  return new;
end;
$$;

revoke execute on all functions in schema public from anon;
