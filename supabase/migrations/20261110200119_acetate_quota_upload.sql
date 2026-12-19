create or replace function public.acetate_meta_size(p_meta jsonb)
returns bigint
language plpgsql
stable
set search_path = ''
as $$
declare
  n bigint := 0;
begin
  if p_meta is null then return 0; end if;
  begin
    n := coalesce((p_meta->>'size')::bigint, 0);
  exception when others then
    n := 0;
  end;
  if n > 0 then return n; end if;
  begin
    n := coalesce((p_meta->>'contentLength')::bigint, 0);
  exception when others then
    n := 0;
  end;
  return greatest(coalesce(n, 0), 0);
end;
$$;

create or replace function public.acetate_upload_allowed(p_name text, p_size bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.acetate_reservations r
    where r.path = p_name
      and r.user_id = (select auth.uid())
      and r.expires_at > now()
      and (p_size is null or p_size <= 0 or p_size <= r.bytes)
  );
$$;

create or replace function public.acetate_my_storage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  used bigint;
  ent public.acetate_entitlements;
  premium boolean;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select coalesce(sum(bytes), 0) into used from public.acetate_stored where owner_id = me;
  select * into ent from public.acetate_entitlements where user_id = me;
  premium := public.acetate_premium_active(me);
  return jsonb_build_object(
    'bytes', used,
    'limit', case when premium then null else public.acetate_free_quota() end,
    'premium', premium,
    'lifetime', coalesce(ent.lifetime, false) and coalesce(ent.tier, 'free') = 'premium',
    'source', coalesce(ent.source, 'none'),
    'tier', case when premium then 'premium' else 'free' end
  );
end;
$$;

create or replace function public.acetate_reserve_upload(p_kind text, p_bytes bigint, p_ext text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  ext text := lower(regexp_replace(coalesce(p_ext, ''), '[^a-z0-9]', '', 'g'));
  used bigint;
  pending bigint;
  lim bigint := public.acetate_free_quota();
  path text;
  cap bigint;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if public.is_banned() then raise exception 'Account suspended'; end if;
  if p_kind not in ('audio','art') then raise exception 'Unknown upload'; end if;
  if p_kind = 'audio' then
    if ext not in ('mp3','wav','flac','aac','m4a','ogg','webm','opus') then
      raise exception 'Use mp3, wav, flac, aac, m4a, ogg, opus, or webm';
    end if;
    cap := 1073741824;
  else
    if ext = 'jpeg' then ext := 'jpg'; end if;
    if ext not in ('jpg','png','webp') then raise exception 'Artwork must be jpg, png, or webp'; end if;
    cap := 8388608;
  end if;
  if p_bytes is null or p_bytes <= 0 or p_bytes > cap then
    raise exception 'That file is empty or too large';
  end if;
  perform pg_advisory_xact_lock(814001, hashtext(me::text));
  delete from public.acetate_reservations where expires_at < now();
  select coalesce(sum(bytes), 0) into used from public.acetate_stored where owner_id = me;
  select coalesce(sum(r.bytes), 0) into pending
  from public.acetate_reservations r
  where r.user_id = me
    and r.expires_at > now()
    and not exists (select 1 from public.acetate_stored s where s.path = r.path);
  if not public.acetate_premium_active(me) and used + pending + p_bytes > lim then
    raise exception 'Acetate storage is full (5 GB on the free plan). Premium is unlimited.';
  end if;
  path := me::text || '/' || case when p_kind = 'audio' then 'audio' else 'art' end || '/' || gen_random_uuid()::text || '.' || ext;
  insert into public.acetate_reservations (path, user_id, bytes, kind, expires_at)
  values (path, me, p_bytes, p_kind, now() + interval '2 hours');
  return path;
end;
$$;

create or replace function public.acetate_storage_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  sz bigint := 0;
  reserved bigint;
  used bigint;
  pending bigint;
begin
  if tg_op = 'DELETE' then
    if old.bucket_id is distinct from 'acetate' then
      return old;
    end if;
    delete from public.acetate_stored where path = old.name;
    return old;
  end if;
  if new.bucket_id is distinct from 'acetate' then
    return new;
  end if;
  uid := public.try_uuid((storage.foldername(new.name))[1]);
  if uid is null then
    raise exception 'Acetate files must live in your folder';
  end if;
  if auth.role() is distinct from 'service_role' and auth.uid() is distinct from uid then
    raise exception 'You can only store Acetate files in your own library';
  end if;
  if new.metadata is not null then
    begin
      sz := coalesce((new.metadata->>'size')::bigint, 0);
    exception when others then
      sz := 0;
    end;
    if sz <= 0 then
      begin
        sz := coalesce((new.metadata->>'contentLength')::bigint, 0);
      exception when others then
        sz := 0;
      end;
    end if;
  end if;
  perform pg_advisory_xact_lock(814001, hashtext(uid::text));
  select r.bytes into reserved
  from public.acetate_reservations r
  where r.path = new.name and r.user_id = uid and r.expires_at > now();
  if reserved is null then
    raise exception 'Reserve Acetate space before uploading';
  end if;
  if sz <= 0 then
    sz := reserved;
  elsif sz > reserved then
    raise exception 'File is larger than the reserved Acetate upload';
  end if;
  if not public.acetate_premium_active(uid) then
    select coalesce(sum(bytes), 0) into used from public.acetate_stored where owner_id = uid;
    select coalesce(sum(r.bytes), 0) into pending
    from public.acetate_reservations r
    where r.user_id = uid
      and r.expires_at > now()
      and r.path is distinct from new.name
      and not exists (select 1 from public.acetate_stored s where s.path = r.path);
    if used + pending + sz > public.acetate_free_quota() then
      raise exception 'Acetate storage is full (5 GB on the free plan). Premium is unlimited.';
    end if;
  end if;
  insert into public.acetate_stored (path, owner_id, bytes)
  values (new.name, uid, sz)
  on conflict (path) do update set bytes = excluded.bytes, owner_id = excluded.owner_id;
  return new;
end;
$$;

drop trigger if exists acetate_storage_guard on storage.objects;
create trigger acetate_storage_guard
  before insert or delete on storage.objects
  for each row execute function public.acetate_storage_guard();

drop policy if exists acetate_obj_insert on storage.objects;
create policy acetate_obj_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'acetate'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.acetate_upload_allowed(name, public.acetate_meta_size(metadata))
  );

drop policy if exists acetate_obj_select on storage.objects;
create policy acetate_obj_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'acetate'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists acetate_obj_update on storage.objects;
create policy acetate_obj_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'acetate'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'acetate'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists acetate_obj_delete on storage.objects;
create policy acetate_obj_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'acetate'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
