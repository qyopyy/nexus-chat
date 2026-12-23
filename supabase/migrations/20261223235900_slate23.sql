-- Slate 2026-12-23 (v1.59.0) — staff-notice inbox, chat folders, voice-note
-- transcripts, storage cleanup/orphan reports, feature-flag writes.
-- Every client read/write for these features fails soft until this is
-- applied, so the release works before and after the migration.
-- Approved for this run by Martin 2026-12-22 20:44 CET.

-- ── 0. Snow Globe joins the profile-effect allowlist ───────────────────────
alter table public.profiles drop constraint if exists profiles_profile_effect_check;
alter table public.profiles add constraint profiles_profile_effect_check
  check (profile_effect in ('none','aurora','stars','hearts','snow','matrix','confetti','fire','bubbles','neon','snowglobe'));

-- ── 1. Staff notices (Warn finally reaches the member) ─────────────────────
create table if not exists public.staff_notices (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  kind text not null default 'notice' check (kind in ('warn', 'notice', 'action')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 2000),
  ref jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists staff_notices_user_idx on public.staff_notices (user_id, created_at desc);
create index if not exists staff_notices_unread_idx on public.staff_notices (user_id) where read_at is null;
alter table public.staff_notices enable row level security;
revoke all on public.staff_notices from anon, authenticated;
grant select on public.staff_notices to authenticated;
drop policy if exists staff_notices_read_own on public.staff_notices;
create policy staff_notices_read_own on public.staff_notices for select to authenticated
  using (user_id = (select auth.uid()) or (select public.my_rank()) >= 2);

create or replace function public.send_staff_notice(
  p_user uuid, p_kind text, p_title text, p_body text, p_ref jsonb default '{}'
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare nid bigint;
begin
  if (select public.my_rank()) < 2 then raise exception 'Staff only'; end if;
  if p_user = auth.uid() then raise exception 'Use a test account to notice yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'No such user'; end if;
  insert into public.staff_notices (user_id, created_by, kind, title, body, ref)
  values (
    p_user, auth.uid(),
    case when p_kind in ('warn', 'notice', 'action') then p_kind else 'notice' end,
    left(btrim(coalesce(p_title, '')), 160),
    left(btrim(coalesce(p_body, '')), 2000),
    coalesce(p_ref, '{}')
  ) returning id into nid;
  perform public.log_admin(p_user, 'staff_notice', jsonb_build_object('kind', p_kind, 'notice_id', nid));
  return nid;
end $$;
revoke execute on function public.send_staff_notice(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.send_staff_notice(uuid, text, text, text, jsonb) to authenticated;

create or replace function public.my_staff_notices(p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select jsonb_build_object(
    'unread', (select count(*) from public.staff_notices where user_id = auth.uid() and read_at is null),
    'notices', coalesce((
      select jsonb_agg(x order by x.created_at desc) from (
        select n.id, n.kind, n.title, n.body, n.ref, n.read_at, n.created_at, n.created_by,
               p.display_name as from_name, p.username as from_username
        from public.staff_notices n
        left join public.profiles p on p.id = n.created_by
        where n.user_id = auth.uid()
        order by n.created_at desc
        limit least(greatest(coalesce(p_limit, 50), 1), 100)
      ) x
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke execute on function public.my_staff_notices(int) from public, anon;
grant execute on function public.my_staff_notices(int) to authenticated;

create or replace function public.mark_staff_notice_read(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_id is null then
    update public.staff_notices set read_at = now() where user_id = auth.uid() and read_at is null;
  else
    update public.staff_notices set read_at = now() where id = p_id and user_id = auth.uid() and read_at is null;
  end if;
end $$;
revoke execute on function public.mark_staff_notice_read(bigint) from public, anon;
grant execute on function public.mark_staff_notice_read(bigint) to authenticated;

-- ── 2. Chat folders / tags ──────────────────────────────────────────────────
create table if not exists public.chat_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  emoji text not null default '📁' check (char_length(emoji) between 1 and 16),
  position int not null default 0,
  conversation_ids jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_folders_user_idx on public.chat_folders (user_id, position, created_at);
alter table public.chat_folders enable row level security;
revoke all on public.chat_folders from anon;
grant select, insert, update, delete on public.chat_folders to authenticated;
drop policy if exists chat_folders_own on public.chat_folders;
create policy chat_folders_own on public.chat_folders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ── 3. Voice-note transcripts ───────────────────────────────────────────────
alter table public.messages add column if not exists transcript text;
alter table public.messages drop constraint if exists messages_transcript_len;
alter table public.messages add constraint messages_transcript_len
  check (transcript is null or char_length(transcript) <= 4000);

create or replace function public.set_message_transcript(p_message uuid, p_transcript text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.messages where id = p_message and author_id = auth.uid()) then
    raise exception 'Only the author can set a transcript';
  end if;
  update public.messages
    set transcript = nullif(left(btrim(coalesce(p_transcript, '')), 4000), '')
    where id = p_message;
end $$;
revoke execute on function public.set_message_transcript(uuid, text) from public, anon;
grant execute on function public.set_message_transcript(uuid, text) to authenticated;

-- ── 4. Storage breakdown + orphan report (Admin Power) ─────────────────────
create or replace function public.admin_storage_breakdown()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if (select public.my_rank()) < 3 then raise exception 'Admins only'; end if;
  select jsonb_build_object(
    'vault_total_bytes', coalesce((select sum(bytes) from public.vault_files), 0),
    'vault_files', (select count(*) from public.vault_files),
    'by_kind', coalesce((
      select jsonb_agg(x order by x.bytes desc) from (
        select
          case
            when mime like 'audio/%' then 'Music & audio'
            when mime like 'image/%' then 'Photos & images'
            when mime like 'video/%' then 'Media & video'
            else 'Docs & other'
          end as kind,
          count(*) as files, coalesce(sum(bytes), 0) as bytes
        from public.vault_files group by 1
      ) x
    ), '[]'::jsonb),
    'top_owners', coalesce((
      select jsonb_agg(x order by x.bytes desc) from (
        select f.owner_id, p.username, coalesce(sum(f.bytes), 0) as bytes, count(*) as files
        from public.vault_files f left join public.profiles p on p.id = f.owner_id
        group by f.owner_id, p.username order by bytes desc limit 10
      ) x
    ), '[]'::jsonb),
    'objects', coalesce((
      select jsonb_agg(x order by x.bucket) from (
        select bucket_id as bucket, count(*) as objects,
               coalesce(sum((metadata ->> 'size')::bigint), 0) as bytes
        from storage.objects group by bucket_id
      ) x
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_storage_breakdown() from public, anon;
grant execute on function public.admin_storage_breakdown() to authenticated;

-- Orphan = an object in the user-vault bucket that no vault_files row points
-- at (deleted rows, failed cleanups, pre-Drive uploads), or whose owner
-- prefix no longer has a profile. Report-only: staff reap from the report.
create or replace function public.admin_storage_orphans(p_limit int default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if (select public.my_rank()) < 3 then raise exception 'Admins only'; end if;
  select jsonb_build_object(
    'total_objects', (select count(*) from storage.objects o
                      where o.bucket_id = 'user-vault'
                        and not exists (select 1 from public.vault_files f where f.path = o.name)),
    'total_bytes', coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o
                      where o.bucket_id = 'user-vault'
                        and not exists (select 1 from public.vault_files f where f.path = o.name)), 0),
    'rows', coalesce((
      select jsonb_agg(x order by x.bytes desc) from (
        select o.bucket_id as bucket, o.name as path,
               coalesce((o.metadata ->> 'size')::bigint, 0) as bytes,
               o.created_at,
               case
                 when split_part(o.name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
                      and not exists (select 1 from public.profiles p where p.id::text = split_part(o.name, '/', 1))
                   then 'owner account deleted'
                 else 'no Drive row points at it'
               end as reason
        from storage.objects o
        where o.bucket_id = 'user-vault'
          and not exists (select 1 from public.vault_files f where f.path = o.name)
        order by bytes desc
        limit least(greatest(coalesce(p_limit, 200), 1), 500)
      ) x
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_storage_orphans(int) from public, anon;
grant execute on function public.admin_storage_orphans(int) to authenticated;

-- ── 5. Feature-flag writes ──────────────────────────────────────────────────
create or replace function public.admin_set_feature_flag(p_key text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select public.my_rank()) < 3 then raise exception 'Admins only'; end if;
  case p_key
    when 'phone_link' then update public.site_settings set phone_link = p_on where id = 1;
    when 'locator' then update public.site_settings set locator = p_on where id = 1;
    when 'live_stage' then update public.site_settings set live_stage = p_on where id = 1;
    when 'vault_uploads' then update public.site_settings set vault_uploads = p_on where id = 1;
    when 'format_convert' then update public.site_settings set format_convert = p_on where id = 1;
    when 'soundcloud_import' then update public.site_settings set soundcloud_import = p_on where id = 1;
    when 'link_import' then update public.site_settings set link_import = p_on where id = 1;
    when 'distribution_panel' then update public.site_settings set distribution_panel = p_on where id = 1;
    else raise exception 'Unknown feature flag';
  end case;
  perform public.log_admin(null, 'feature_flag', jsonb_build_object('key', p_key, 'on', p_on));
end $$;
revoke execute on function public.admin_set_feature_flag(text, boolean) from public, anon;
grant execute on function public.admin_set_feature_flag(text, boolean) to authenticated;
