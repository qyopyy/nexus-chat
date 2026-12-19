insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'linkbio-music',
  'linkbio-music',
  true,
  20971520,
  array[
    'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave',
    'audio/mp4', 'audio/m4a', 'audio/aac', 'audio/ogg', 'audio/webm',
    'audio/flac', 'audio/x-m4a', 'application/octet-stream'
  ]::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "linkbio music read" on storage.objects;
create policy "linkbio music read"
  on storage.objects for select
  to public
  using (bucket_id = 'linkbio-music');

drop policy if exists "linkbio music insert own" on storage.objects;
create policy "linkbio music insert own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'linkbio-music'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "linkbio music update own" on storage.objects;
create policy "linkbio music update own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'linkbio-music'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "linkbio music delete own" on storage.objects;
create policy "linkbio music delete own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'linkbio-music'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop function if exists public.admin_create_badge(text, text, text, text);
drop function if exists public.admin_create_badge(text, text, text, text, text);

create or replace function public.admin_create_badge(
  p_name text,
  p_icon text,
  p_color text,
  p_description text default null,
  p_key text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  bid uuid;
  k text := nullif(lower(trim(coalesce(p_key, ''))), '');
begin
  perform public.assert_can_moderate(null, 3);
  if k is not null then
    if k !~ '^[a-z0-9_]{2,32}$' then
      raise exception 'invalid badge key';
    end if;
    if exists (select 1 from public.badges where key = k and archived_at is null) then
      raise exception 'badge key taken';
    end if;
  else
    k := lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '_', 'g'));
    k := trim(both '_' from k);
    if char_length(k) < 2 then
      k := 'badge_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    end if;
    k := left(k, 28);
    if exists (select 1 from public.badges where key = k and archived_at is null) then
      k := left(k, 20) || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    end if;
  end if;

  insert into public.badges (key, name, icon, color, description, priority)
  values (k, trim(p_name), trim(p_icon), p_color, nullif(trim(coalesce(p_description, '')), ''), 10)
  returning id into bid;

  perform public.log_admin(null, 'create_badge', jsonb_build_object('badge', p_name, 'key', k));
  return bid;
end;
$$;

grant execute on function public.admin_create_badge(text, text, text, text, text) to authenticated;
