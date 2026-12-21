-- 1.37.0: big-WAV parts uploads for Acetate + share-page backgrounds for Nexus Drive.
-- Idempotent. Apply in the Supabase SQL editor (or supabase db push) — NOT auto-applied.
-- Until applied: Acetate WAVs over 50 MB fail with a clear "needs the database
-- update" message (smaller files unaffected), and Drive share creation falls
-- back to creating the link without a background.

-- ================================================================ Acetate parts
-- A WAV master may now be 100 MB, but the live Storage object cap is 50 MB,
-- so the client stores big WAVs as `<path>.partNNN` objects plus a
-- `<path>.parts.json` manifest (same scheme as Shield vault originals).
-- The reservation is made once, for the base path and the full byte count.

create or replace function public.acetate_base_path(p_name text)
returns text
language sql
immutable
as $$
  select case
    when p_name like '%.parts.json' then left(p_name, length(p_name) - 11)
    when p_name ~ '\.part[0-9]{3}$' then left(p_name, length(p_name) - 8)
    else p_name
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
    where r.path = public.acetate_base_path(p_name)
      and r.user_id = (select auth.uid())
      and r.expires_at > now()
      and (p_size is null or p_size <= 0 or p_size <= r.bytes)
  );
$$;

-- Storage guard: same rules as 20261125114200, extended so part objects and
-- the manifest resolve against the base path's reservation. Parts record
-- 0 stored bytes (the reservation already accounted for the full file);
-- the manifest records the full reserved byte count, so quota sums and
-- acetate_commit_version's stored-bytes lookup keep working unchanged.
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
  lib text;
  used bigint;
  pending bigint;
  vlim bigint;
  base text;
  is_part boolean;
  is_manifest boolean;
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

  base := public.acetate_base_path(new.name);
  is_part := new.name ~ '\.part[0-9]{3}$';
  is_manifest := new.name like '%.parts.json';

  select r.bytes, r.library into reserved, lib
  from public.acetate_reservations r
  where r.path = base and r.user_id = uid and r.expires_at > now();
  if reserved is null then
    raise exception 'Reserve Acetate space before uploading';
  end if;
  lib := coalesce(lib, 'shelf');

  if is_part then
    if sz > reserved then
      raise exception 'File is larger than the reserved Acetate upload';
    end if;
    insert into public.acetate_stored (path, owner_id, bytes, library)
    values (new.name, uid, 0, lib)
    on conflict (path) do update set bytes = 0, owner_id = excluded.owner_id, library = excluded.library;
    return new;
  end if;

  if is_manifest then
    sz := reserved; -- the manifest object is tiny; the file it stands for is what counts
  elsif sz <= 0 then
    sz := reserved;
  elsif sz > reserved then
    raise exception 'File is larger than the reserved Acetate upload';
  end if;

  if lib = 'vault' then
    select vault_quota_bytes into vlim from public.acetate_storage_policy where id = 1;
    if vlim is not null and not public.acetate_premium_active(uid) then
      select coalesce(sum(bytes), 0) into used from public.acetate_stored where owner_id = uid and library = 'vault';
      select coalesce(sum(r.bytes), 0) into pending
      from public.acetate_reservations r
      where r.user_id = uid and r.library = 'vault' and r.expires_at > now()
        and r.path is distinct from base
        and not exists (select 1 from public.acetate_stored s where s.path = r.path);
      if used + pending + sz > vlim then
        raise exception 'Vault storage is full for this plan';
      end if;
    end if;
  elsif not public.acetate_premium_active(uid) then
    select coalesce(sum(bytes), 0) into used from public.acetate_stored where owner_id = uid and library = 'shelf';
    select coalesce(sum(r.bytes), 0) into pending
    from public.acetate_reservations r
    where r.user_id = uid and r.library = 'shelf' and r.expires_at > now()
      and r.path is distinct from base
      and not exists (select 1 from public.acetate_stored s where s.path = r.path);
    if used + pending + sz > public.acetate_free_quota() then
      raise exception 'Acetate library storage is full on the free plan. Premium is unlimited. Vault is separate.';
    end if;
  end if;

  insert into public.acetate_stored (path, owner_id, bytes, library)
  values (new.name, uid, sz, lib)
  on conflict (path) do update set bytes = excluded.bytes, owner_id = excluded.owner_id, library = excluded.library;
  return new;
end;
$$;

-- ================================================================ Drive share backgrounds
-- Owner-chosen background for the public /s/<token> page: a two-colour
-- gradient (validated hex only) or an https image URL. Validated again
-- server-side here; the page builds CSS only from these fields.

alter table public.vault_shares add column if not exists bg jsonb;

create or replace function public.acetate_share_bg_ok(p_bg jsonb)
returns boolean
language sql
immutable
as $$
  select p_bg is null or (
    p_bg->>'type' = 'gradient'
    and coalesce(p_bg->>'from', '') ~ '^#[0-9a-fA-F]{6}$'
    and coalesce(p_bg->>'to', '') ~ '^#[0-9a-fA-F]{6}$'
  ) or (
    p_bg->>'type' = 'image'
    and coalesce(p_bg->>'url', '') ~ '^https://[^[:space:]"''\\]{10,493}$'
  );
$$;

drop function if exists public.vault_share_create(uuid, timestamptz, int, text, boolean);

create or replace function public.vault_share_create(p_file uuid, p_expires timestamptz default null, p_max int default null, p_password text default null, p_download boolean default true, p_bg jsonb default null)
returns public.vault_shares language plpgsql security definer set search_path = '' as $$
declare s public.vault_shares;
begin
  if not exists (select 1 from public.vault_files where id = p_file and owner_id = auth.uid()) then raise exception 'File not found'; end if;
  if (select count(*) from public.vault_shares where owner_id = auth.uid() and not revoked) >= 500 then raise exception 'Too many share links — revoke some first'; end if;
  if not public.acetate_share_bg_ok(p_bg) then raise exception 'That background is not allowed'; end if;
  insert into public.vault_shares (file_id, owner_id, expires_at, max_downloads, pass_hash, allow_download, bg)
  values (p_file, auth.uid(), p_expires, p_max,
          case when nullif(trim(coalesce(p_password, '')), '') is null then null else extensions.crypt(p_password, extensions.gen_salt('bf')) end,
          coalesce(p_download, true), p_bg)
  returning * into s;
  return s;
end;
$$;

create or replace function public.vault_share_resolve(p_token text, p_password text default null, p_count text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare s public.vault_shares; f public.vault_files; who text;
begin
  select * into s from public.vault_shares where token = p_token;
  if s.id is null or s.revoked then return json_build_object('ok', false, 'reason', 'missing'); end if;
  select * into f from public.vault_files where id = s.file_id;
  if f.id is null then return json_build_object('ok', false, 'reason', 'missing'); end if;
  select coalesce(display_name, username) into who from public.profiles where id = s.owner_id;
  if s.expires_at is not null and s.expires_at < now() then return json_build_object('ok', false, 'reason', 'expired', 'name', f.name); end if;
  if s.max_downloads is not null and s.downloads >= s.max_downloads then return json_build_object('ok', false, 'reason', 'used_up', 'name', f.name); end if;
  if p_count is null then
    update public.vault_shares set views = views + 1, last_at = now() where id = s.id;
    return json_build_object('ok', true, 'name', f.name, 'mime', f.mime, 'bytes', f.bytes, 'owner', who, 'password', s.pass_hash is not null,
                             'download', s.allow_download, 'expires_at', s.expires_at, 'left', case when s.max_downloads is null then null else s.max_downloads - s.downloads end,
                             'bg', s.bg);
  end if;
  if s.pass_hash is not null and (p_password is null or extensions.crypt(p_password, s.pass_hash) <> s.pass_hash) then
    return json_build_object('ok', false, 'reason', 'password', 'name', f.name);
  end if;
  if p_count = 'download' and not s.allow_download then return json_build_object('ok', false, 'reason', 'no_download', 'name', f.name); end if;
  update public.vault_shares set downloads = downloads + case when p_count = 'download' then 1 else 0 end, last_at = now() where id = s.id;
  return json_build_object('ok', true, 'path', f.path, 'name', f.name, 'mime', f.mime);
end;
$$;

revoke execute on function public.vault_share_resolve(text, text, text) from public, anon, authenticated;
grant execute on function public.vault_share_resolve(text, text, text) to service_role;
grant execute on function public.vault_share_create(uuid, timestamptz, int, text, boolean, jsonb) to authenticated;
revoke execute on function public.acetate_share_bg_ok(jsonb) from anon;
