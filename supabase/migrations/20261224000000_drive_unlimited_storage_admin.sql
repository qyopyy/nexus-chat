-- Drive: unlimited storage by default + admin storage manager RPCs (v1.68.0).
--
-- SHIPPED UNAPPLIED — database migrations are only applied with Martin's
-- explicit approval. The client handles both worlds: before this migration
-- the RPC responses are exactly as before (the admin UI shows honest
-- "needs the storage update" notes for the new sections); after it, the
-- default quota is unlimited and the extra RPCs exist.
--
-- What it changes:
--  1. The platform default quota becomes UNLIMITED (nexus_storage_policy
--     .default_bytes = null — the column's own convention; storage_limit_info
--     already treats a null default as unlimited and the vault_quota trigger
--     already skips enforcement when the limit is null). Per-user overrides
--     (custom finite or unlimited) and role/premium/founder unlimited rules
--     are untouched.
--  2. admin_storage_users gains a last_file_at column (newest vault_files
--     created_at per user) — drop + recreate because Postgres cannot add a
--     column to an existing function's return type.
--  3. admin_storage_overview gains users_with_files + users_total keys.
--  4. NEW admin_storage_largest_files(p_limit) — top Drive files by size.
--  5. NEW admin_storage_delete_file(p_id) — removes one Drive file (storage
--     object + vault_files row), audit-logged.
--  6. NEW admin_storage_purge_orphans(p_paths) — removes orphaned storage
--     objects, re-checking inside that each path still has no vault_files
--     row, so a live file can never be deleted by a stale scan.
-- All admin RPCs keep the rank >= 3 gate and the existing grant pattern.

-- 1. Unlimited default -------------------------------------------------------
update public.nexus_storage_policy
   set default_bytes = null, updated_at = now()
 where id = 1;

-- 2. admin_storage_users + last_file_at --------------------------------------
drop function if exists public.admin_storage_users(text, int);
create function public.admin_storage_users(p_search text default '', p_limit int default 100)
returns table (
  id uuid, username text, display_name text, avatar_color text, avatar_url text, site_role text,
  used_bytes bigint, files bigint, limit_bytes bigint, source text,
  custom_bytes bigint, custom_unlimited boolean, note text, last_file_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query
  select p.id, p.username, p.display_name, p.avatar_color, p.avatar_url, p.site_role,
         coalesce(v.used, 0)::bigint, coalesce(v.n, 0)::bigint,
         i.limit_bytes, i.source,
         l.limit_bytes, coalesce(l.unlimited, false), l.note, v.last_at
  from public.profiles p
  left join (select owner_id, sum(bytes) used, count(*) n, max(created_at) last_at from public.vault_files group by owner_id) v on v.owner_id = p.id
  left join public.nexus_storage_limits l on l.user_id = p.id
  cross join lateral public.storage_limit_info(p.id) i
  where coalesce(p_search, '') = ''
     or p.username ilike '%' || p_search || '%'
     or p.display_name ilike '%' || p_search || '%'
  order by coalesce(v.used, 0) desc, p.created_at
  limit least(greatest(p_limit, 1), 500);
end;
$$;

-- 3. admin_storage_overview + user counts ------------------------------------
create or replace function public.admin_storage_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare r jsonb;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  select jsonb_build_object(
    'default_bytes', (select default_bytes from public.nexus_storage_policy where id = 1),
    'total_bytes', coalesce((select sum(bytes) from public.vault_files), 0),
    'files', (select count(*) from public.vault_files),
    'users_with_files', (select count(distinct owner_id) from public.vault_files),
    'users_total', (select count(*) from public.profiles),
    'over_limit', (
      select count(*) from public.profiles p
      cross join lateral public.storage_limit_info(p.id) i
      where i.limit_bytes is not null
        and coalesce((select sum(bytes) from public.vault_files f where f.owner_id = p.id), 0) > i.limit_bytes
    )
  ) into r;
  return r;
end;
$$;

-- 4. Largest Drive files ------------------------------------------------------
create or replace function public.admin_storage_largest_files(p_limit int default 50)
returns table (
  id uuid, name text, folder text, mime text, bytes bigint, created_at timestamptz,
  owner_id uuid, username text, display_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query
  select f.id, f.name, f.folder, f.mime, f.bytes, f.created_at,
         f.owner_id, p.username, p.display_name
  from public.vault_files f
  left join public.profiles p on p.id = f.owner_id
  order by f.bytes desc, f.created_at desc
  limit least(greatest(p_limit, 1), 200);
end;
$$;

-- 5. Admin delete of one Drive file ------------------------------------------
create or replace function public.admin_storage_delete_file(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare f public.vault_files;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  select * into f from public.vault_files where id = p_id;
  if not found then raise exception 'File not found'; end if;
  delete from storage.objects where bucket_id = 'user-vault' and name = f.path;
  delete from public.vault_files where id = p_id;
  perform public.log_admin(f.owner_id, 'admin_delete_drive_file',
    jsonb_build_object('file_id', f.id, 'name', f.name, 'path', f.path, 'bytes', f.bytes));
  return jsonb_build_object('ok', true, 'bytes', f.bytes);
end;
$$;

-- 6. Guarded orphan purge -----------------------------------------------------
create or replace function public.admin_storage_purge_orphans(p_paths text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare deleted int := 0; freed bigint := 0; sz bigint;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_paths is null or array_length(p_paths, 1) is null then
    return jsonb_build_object('deleted', 0, 'bytes', 0);
  end if;
  if array_length(p_paths, 1) > 500 then raise exception 'Too many paths at once'; end if;
  for sz in
    select coalesce((o.metadata ->> 'size')::bigint, 0)
    from storage.objects o
    where o.bucket_id = 'user-vault'
      and o.name = any (p_paths)
      and not exists (select 1 from public.vault_files f where f.path = o.name)
  loop
    freed := freed + sz;
  end loop;
  delete from storage.objects o
   where o.bucket_id = 'user-vault'
     and o.name = any (p_paths)
     and not exists (select 1 from public.vault_files f where f.path = o.name);
  get diagnostics deleted = row_count;
  perform public.log_admin(null, 'purge_storage_orphans',
    jsonb_build_object('deleted', deleted, 'bytes', freed, 'requested', array_length(p_paths, 1)));
  return jsonb_build_object('deleted', deleted, 'bytes', freed);
end;
$$;

revoke all on function public.admin_storage_users(text, int), public.admin_storage_overview(),
  public.admin_storage_largest_files(int), public.admin_storage_delete_file(uuid),
  public.admin_storage_purge_orphans(text[]) from public, anon;
grant execute on function public.admin_storage_users(text, int), public.admin_storage_overview(),
  public.admin_storage_largest_files(int), public.admin_storage_delete_file(uuid),
  public.admin_storage_purge_orphans(text[]) to authenticated;
