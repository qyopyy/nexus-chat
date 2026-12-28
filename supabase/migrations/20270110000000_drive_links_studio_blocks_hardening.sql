-- 1.111.0: Drive links with a background, blocks that hold in 999 Studio, and fewer doors open to people who aren't
-- signed in. Idempotent. NOT applied automatically: run it in the SQL editor or with `supabase db push`.
--
-- Until it is applied everything in the apps works as before. Links to Drive files are made without their background, a
-- block is kept by 999 Studio itself instead of by the database, and what a deleted account put into chats stays.

-- ============================================================================
-- 1. Drive share links
--
-- An update that was pasted in by hand left functions behind that name columns that don't exist (vault_id), next to the
-- ones that work. PostgREST picks between them by argument names, which is how every new link failed until 1.109.1.
-- The strays go, and the working ones learn about backgrounds, as 20261221235930 meant to.

drop function if exists public.vault_share_create(uuid, jsonb);
drop function if exists public.vault_share_resolve(text);

alter table public.vault_shares add column if not exists bg jsonb;

create or replace function public.acetate_share_bg_ok(p_bg jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_bg is null or coalesce((
    p_bg->>'type' = 'gradient'
    and coalesce(p_bg->>'from', '') ~ '^#[0-9a-fA-F]{6}$'
    and coalesce(p_bg->>'to', '') ~ '^#[0-9a-fA-F]{6}$'
  ) or (
    p_bg->>'type' = 'image'
    -- the length is checked apart: a repeat in a Postgres pattern can't go past 255, and 20261221235930 asked for 493
    and char_length(coalesce(p_bg->>'url', '')) between 18 and 501
    and coalesce(p_bg->>'url', '') ~ '^https://[^[:space:]"''\\]+$'
  ), false);
$$;
revoke all on function public.acetate_share_bg_ok(jsonb) from public, anon;
grant execute on function public.acetate_share_bg_ok(jsonb) to authenticated, service_role;

-- One function with an optional background, so a call with and one without it both find it.
drop function if exists public.vault_share_create(uuid, timestamptz, integer, text, boolean);
create or replace function public.vault_share_create(p_file uuid, p_expires timestamptz default null, p_max integer default null, p_password text default null, p_download boolean default true, p_bg jsonb default null)
returns public.vault_shares
language plpgsql
security definer
set search_path = ''
as $$
declare s public.vault_shares;
begin
  if not exists (select 1 from public.vault_files where id = p_file and owner_id = auth.uid() and deleted_at is null) then raise exception 'File not found'; end if;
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
revoke all on function public.vault_share_create(uuid, timestamptz, integer, text, boolean, jsonb) from public, anon;
grant execute on function public.vault_share_create(uuid, timestamptz, integer, text, boolean, jsonb) to authenticated, service_role;

create or replace function public.vault_share_resolve(p_token text, p_password text default null, p_count text default null)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare s public.vault_shares; f public.vault_files; who text;
begin
  select * into s from public.vault_shares where token = p_token;
  if s.id is null or s.revoked then return json_build_object('ok', false, 'reason', 'missing'); end if;
  select * into f from public.vault_files where id = s.file_id;
  -- A file in the trash is deleted as far as anyone else is concerned: its links open nothing until it is restored.
  if f.id is null or f.deleted_at is not null then return json_build_object('ok', false, 'reason', 'missing'); end if;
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
-- Only the share function on the server asks this: it slows down password guessing first.
revoke all on function public.vault_share_resolve(text, text, text) from public, anon, authenticated;
grant execute on function public.vault_share_resolve(text, text, text) to service_role;

-- ============================================================================
-- 2. The preview of a gift: "column reference "code" is ambiguous", so it never showed one.

create or replace function public.premium_gift_preview(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.premium_gifts;
  wanted text := lower(trim(p_code));
begin
  if wanted is null or wanted = '' then return null; end if;
  select * into g from public.premium_gifts x where x.code = wanted;
  if g.id is null then return null; end if;
  return jsonb_build_object(
    'code', g.code,
    'tier', g.tier,
    'days', g.days,
    'max_claims', g.max_claims,
    'claims', g.claims,
    'expires_at', g.expires_at,
    'remaining', greatest(g.max_claims - g.claims, 0),
    'expired', (g.expires_at is not null and g.expires_at < now()),
    'exhausted', g.claims >= g.max_claims
  );
end;
$$;

-- ============================================================================
-- 3. Blocks in 999 Studio, kept by the database: people who blocked each other don't get each other's presets and songs.

create or replace function public.daw_preset_library(p_query text default '', p_limit integer default 60)
returns table (id uuid, owner_id uuid, name text, category text, data jsonb, updated_ms bigint, owner_name text)
language sql
stable
set search_path = ''
as $$
  select p.id, p.owner_id, p.name, p.category, p.data, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_presets p
    left join public.profiles pf on pf.id = p.owner_id
   where p.is_public
     and (coalesce(p_query, '') = '' or p.name ilike '%' || replace(replace(p_query, '%', ''), '_', '') || '%')
     and not public.is_blocked_between((select auth.uid()), p.owner_id)
   order by p.updated_at desc
   limit least(greatest(coalesce(p_limit, 60), 1), 100);
$$;

create or replace function public.daw_presets_for_me()
returns table (id uuid, owner_id uuid, name text, category text, data jsonb, updated_ms bigint, owner_name text)
language sql
stable
set search_path = ''
as $$
  select p.id, p.owner_id, p.name, p.category, p.data, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_preset_shares s
    join public.daw_presets p on p.id = s.preset_id
    left join public.profiles pf on pf.id = p.owner_id
   where s.user_id = (select auth.uid())
     and not public.is_blocked_between((select auth.uid()), p.owner_id)
   order by s.shared_at desc
   limit 300;
$$;

create or replace function public.daw_shared_projects()
returns table (owner_id uuid, id text, name text, updated_ms bigint, owner_name text)
language sql
stable
set search_path = ''
as $$
  select p.owner_id, p.id, p.name, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_project_members m
    join public.daw_projects p on p.owner_id = m.owner_id and p.id = m.project_id
    left join public.profiles pf on pf.id = p.owner_id
   where m.user_id = (select auth.uid()) and p.deleted_at is null
     and not public.is_blocked_between((select auth.uid()), p.owner_id)
   order by p.updated_ms desc;
$$;

-- Nobody can be put on a song, or sent a preset, by someone they blocked. A code or a link doesn't get around it either:
-- the check sits on the table, so it holds for every way in.
create or replace function public.daw_not_blocked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare owner uuid;
begin
  if tg_table_name = 'daw_project_members' then owner := new.owner_id;
  else select p.owner_id into owner from public.daw_presets p where p.id = new.preset_id;
  end if;
  if public.is_blocked_between(owner, new.user_id) then
    raise exception 'You can''t work together: one of you has blocked the other';
  end if;
  return new;
end;
$$;
revoke all on function public.daw_not_blocked() from public, anon, authenticated;
drop trigger if exists daw_members_not_blocked on public.daw_project_members;
create trigger daw_members_not_blocked before insert on public.daw_project_members for each row execute function public.daw_not_blocked();
drop trigger if exists daw_preset_shares_not_blocked on public.daw_preset_shares;
create trigger daw_preset_shares_not_blocked before insert on public.daw_preset_shares for each row execute function public.daw_not_blocked();

-- Blocking someone also takes them off each other's songs, and takes back presets they sent each other.
create or replace function public.daw_block_parts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.daw_project_members m
   where (m.owner_id = new.blocker_id and m.user_id = new.blocked_id) or (m.owner_id = new.blocked_id and m.user_id = new.blocker_id);
  delete from public.daw_preset_shares s using public.daw_presets p
   where p.id = s.preset_id
     and ((p.owner_id = new.blocker_id and s.user_id = new.blocked_id) or (p.owner_id = new.blocked_id and s.user_id = new.blocker_id));
  return new;
end;
$$;
revoke all on function public.daw_block_parts() from public, anon, authenticated;
drop trigger if exists daw_block_parts on public.user_blocks;
create trigger daw_block_parts after insert on public.user_blocks for each row execute function public.daw_block_parts();

-- ============================================================================
-- 4. Files in chats, when an account is deleted
--
-- They lie in folders of the conversation, so a path doesn't say whose file it is, and a message is no proof either: a
-- forwarded one carries somebody else's. Storage itself remembers who uploaded what. The server asks for this list as
-- the person who is leaving, just before the account goes, and removes those files after it.

create or replace function public.my_attachment_files()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.name), '{}')
    from storage.objects o
   where o.bucket_id = 'attachments'
     and o.owner_id = (select auth.uid())::text
$$;
revoke all on function public.my_attachment_files() from public, anon;
grant execute on function public.my_attachment_files() to authenticated;

-- ============================================================================
-- 5. Doors that were open for no reason

-- Names columns the table doesn't have, so it can only fail. The phone link uses nexus_handset_bg_report.
drop function if exists public.nexus_report_handset_status(uuid, text, integer, timestamptz, text, text, integer, double precision, double precision, text, text, text);
-- An upload rule that nothing uses: the real one has two arguments and looks at the reservation.
drop function if exists public.acetate_upload_allowed(text, text, bigint);

-- Functions that only make sense for someone who is signed in. They refused everyone else already, one by one; now
-- they can't be called at all.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'acetate_mark_notifications', 'acetate_remove_collaborator', 'acetate_reserve_parts',
         'list_pinned_messages', 'purge_deleted_message', 'set_conversation_wallpaper', 'set_group_photo',
         'riftforge_give_items', 'riftforge_grant', 'riftforge_help', 'riftforge_log_afk', 'riftforge_mod_feed', 'riftforge_moderate',
         'riftforge_save', 'riftforge_set_code', 'riftforge_set_game_role', 'riftforge_set_verified', 'riftforge_support', 'riftforge_touch'
       )
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
  -- trigger functions are run by the database, never by a person
  for f in
    select p.oid::regprocedure as sig
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
       and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  -- a function without a fixed search_path can be made to look somewhere else
  for f in
    select p.oid::regprocedure as sig
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('set_updated_at', 'acetate_base_path') and p.proconfig is null
  loop
    execute format('alter function %s set search_path = %L', f.sig, '');
  end loop;
end;
$$;

notify pgrst, 'reload schema';
