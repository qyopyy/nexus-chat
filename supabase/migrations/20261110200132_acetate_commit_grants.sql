create or replace function public.acetate_commit_version(
  p_track uuid,
  p_label text,
  p_path text,
  p_mime text,
  p_bytes bigint,
  p_duration real,
  p_peaks jsonb
) returns public.acetate_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  n int;
  row public.acetate_versions;
  stored bigint;
  label text := nullif(trim(coalesce(p_label, '')), '');
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_path is null or p_path like '%..%' or p_path not like me::text || '/audio/%' then
    raise exception 'Bad audio path';
  end if;
  if not exists (select 1 from public.acetate_tracks t where t.id = p_track and t.owner_id = me) then
    raise exception 'Track not found';
  end if;
  if exists (select 1 from public.acetate_versions v where v.path = p_path) then
    raise exception 'That file is already saved';
  end if;
  select bytes into stored from public.acetate_stored where path = p_path and owner_id = me;
  if stored is null then raise exception 'Upload the file before saving the version'; end if;
  if p_peaks is not null and (jsonb_typeof(p_peaks) <> 'array' or jsonb_array_length(p_peaks) > 240) then
    raise exception 'Bad waveform';
  end if;
  if p_duration is not null and (p_duration < 0 or p_duration >= 86400) then
    raise exception 'Bad duration';
  end if;
  if label is not null and char_length(label) > 80 then
    raise exception 'Version name is too long';
  end if;
  select coalesce(max(version), 0) + 1 into n from public.acetate_versions where track_id = p_track;
  insert into public.acetate_versions (track_id, owner_id, label, version, path, mime, bytes, duration, peaks)
  values (
    p_track, me, label, n, p_path,
    nullif(trim(coalesce(p_mime, '')), ''),
    stored,
    p_duration,
    p_peaks
  )
  returning * into row;
  delete from public.acetate_reservations where path = p_path and user_id = me;
  update public.acetate_tracks set updated_at = now() where id = p_track;
  return row;
end;
$$;

create or replace function public.acetate_commit_art(
  p_target text,
  p_id uuid,
  p_path text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  old_path text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_path is null or p_path like '%..%' or p_path not like me::text || '/art/%' then
    raise exception 'Bad artwork path';
  end if;
  if not exists (select 1 from public.acetate_stored where path = p_path and owner_id = me) then
    raise exception 'Upload the artwork first';
  end if;
  if p_target = 'track' then
    select artwork_path into old_path from public.acetate_tracks where id = p_id and owner_id = me;
    if not found then raise exception 'Track not found'; end if;
    update public.acetate_tracks set artwork_path = p_path, updated_at = now() where id = p_id;
  elsif p_target = 'project' then
    select artwork_path into old_path from public.acetate_projects where id = p_id and owner_id = me;
    if not found then raise exception 'Project not found'; end if;
    update public.acetate_projects set artwork_path = p_path, updated_at = now() where id = p_id;
  else
    raise exception 'Unknown artwork target';
  end if;
  delete from public.acetate_reservations where path = p_path and user_id = me;
  if old_path is not null and old_path is distinct from p_path then
    return old_path;
  end if;
  return null;
end;
$$;

revoke all on function public.acetate_free_quota() from public, anon, authenticated;
revoke all on function public.acetate_premium_active(uuid) from public, anon, authenticated;
grant execute on function public.acetate_free_quota() to current_user;
grant execute on function public.acetate_premium_active(uuid) to current_user;
grant execute on function public.acetate_meta_size(jsonb) to authenticated, anon;
grant execute on function public.acetate_upload_allowed(text, bigint) to authenticated;
grant execute on function public.acetate_my_storage() to authenticated;
grant execute on function public.acetate_reserve_upload(text, bigint, text) to authenticated;
grant execute on function public.acetate_commit_version(uuid, text, text, text, bigint, real, jsonb) to authenticated;
grant execute on function public.acetate_commit_art(text, uuid, text) to authenticated;
