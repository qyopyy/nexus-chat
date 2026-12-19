create or replace function public.submit_release(p_release uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.dist_releases;
  n int;
begin
  select * into r from public.dist_releases where id = p_release;
  if r.id is null or r.owner_id <> auth.uid() then raise exception 'Release not found'; end if;
  if public.my_tier() < 3 then raise exception 'Sending releases to stores needs Nexus Lighting Premium + Music Distribution — open Premium to upgrade'; end if;
  if r.status not in ('draft', 'changes_requested', 'rejected') then raise exception 'This release is already submitted'; end if;
  if r.artwork_path is null then raise exception 'Add cover artwork (3000×3000 JPG or PNG)'; end if;
  select count(*) into n from public.dist_tracks where release_id = p_release;
  if n = 0 then raise exception 'Add at least one track'; end if;
  if exists (select 1 from public.dist_tracks where release_id = p_release and audio_path is null) then
    raise exception 'Every track needs a WAV or FLAC file';
  end if;
  if r.release_type = 'Single' and n > 3 then raise exception 'A single can have up to 3 tracks — choose EP or Album'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases set status = 'in_review', submitted_at = now(), updated_at = now() where id = p_release;
  perform set_config('nexus.admin_write', 'off', true);
end;
$$;

create or replace function public.shield_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t int := public.tier_of(new.owner_id);
  n int;
begin
  if t < 2 then raise exception 'Shield 360 comes with Nexus Lighting Premium — open Premium to get it'; end if;
  select count(*) into n from public.shield_works where owner_id = new.owner_id;
  if t = 2 and n >= 10 then raise exception 'Premium protects up to 10 songs — upgrade for more'; end if;
  if t = 3 and n >= 25 then raise exception 'Music Distribution protects up to 25 songs — Pro is unlimited'; end if;
  return new;
end;
$$;
create trigger shield_works_quota before insert on public.shield_works for each row execute function public.shield_quota();

create policy "smart links need distribution" on public.smart_links as restrictive for insert to authenticated with check (public.my_tier() >= 3);

alter table public.videos add column if not exists mv_status text check (mv_status in ('requested','approved','rejected','live'));
alter table public.videos add column if not exists mv_note text check (char_length(mv_note) <= 500);
create or replace function public.protect_video_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.views is distinct from old.views or new.likes is distinct from old.likes or new.dislikes is distinct from old.dislikes
     or new.comment_count is distinct from old.comment_count or new.owner_id is distinct from old.owner_id
     or new.removed_at is distinct from old.removed_at or new.mv_status is distinct from old.mv_status or new.mv_note is distinct from old.mv_note then
    raise exception 'Not allowed';
  end if;
  if new.visibility <> 'private' and new.status = 'ready' and new.published_at is null then
    new.published_at := greatest(now(), coalesce(new.publish_at, now()));
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create or replace function public.request_mv_distribution(p_video uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v record;
  bot uuid := '00000000-0000-4000-8000-00000000b002';
begin
  select id, title, owner_id, mv_status into v from public.videos where id = p_video;
  if v.id is null or v.owner_id <> auth.uid() then raise exception 'Not your video'; end if;
  if public.my_tier() < 5 then raise exception 'Official music video distribution is in the top plan — open Premium'; end if;
  if v.mv_status in ('requested', 'approved', 'live') then raise exception 'Already requested'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.videos set mv_status = 'requested', mv_note = null where id = p_video;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.bot_say(bot, public.dm_between(bot, public.seller_id()), format(E'🎬 Music video distribution request\n"%s" by @%s — review it in Studio → Orders.', v.title, (select username from public.profiles where id = v.owner_id)));
end;
$$;
create or replace function public.set_mv_status(p_video uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v record;
  bot uuid := '00000000-0000-4000-8000-00000000b002';
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_status not in ('requested','approved','rejected','live') then raise exception 'Unknown status'; end if;
  select id, title, owner_id into v from public.videos where id = p_video;
  if v.id is null then raise exception 'Video not found'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.videos set mv_status = p_status, mv_note = nullif(trim(coalesce(p_note, '')), '') where id = p_video;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.bot_say(bot, public.dm_between(bot, v.owner_id), format('🎬 Your music video "%s" — distribution %s.%s', v.title, p_status, coalesce(' ' || nullif(trim(coalesce(p_note, '')), ''), '')));
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.expired_messages(int) from authenticated;
revoke execute on function public.dm_between(uuid, uuid) from authenticated;
revoke execute on function public.bot_say(uuid, uuid, text) from authenticated;
