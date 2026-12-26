-- 999 Studio cloud projects (Studio 2.0, Nexus 1.99.0).
--
-- APPLIED to the Nexus Chat project on 2026-12-26 with Martin's explicit
-- approval (recorded there as `daw_cloud_projects`). The client still
-- handles both worlds, for any other deployment: where the daw_projects
-- table does not exist, cloudStatus() in src/lib/dawCloud.ts finds that out
-- and every sync feature stays off (projects and recordings live on the
-- device exactly as in 1.97.0, and the home screen says so); where it does,
-- projects save to the signed-in Nexus account and open on every device —
-- web and the iPhone app.
--
-- What it adds:
--   1. public.daw_projects — one row per project per owner. `data` is the
--      whole project document (tracks, regions, notes, mixer, effects —
--      the same JSON the device stores); `updated_ms` is the client's
--      last-edit time and decides which side wins a sync.
--   2. A private storage bucket `daw-audio` for recordings and imported
--      audio, one object per clip under <owner uuid>/<clip id>.
--
-- Design notes:
--   - Deletes are tombstones (deleted_at set, data emptied), not row
--     deletes, so a phone that was offline learns the project was removed
--     instead of re-uploading it. There is deliberately no DELETE grant.
--   - RLS is owner-only on both the table and the bucket. Nothing here is
--     readable by anon. Sharing a finished song goes through Cutroom
--     (untitled_*), which already has its own share-link model.
--   - Caps keep one account from bloating the database: 500 live projects
--     per owner, 5000 rows per owner counting delete markers (so years of
--     creating and deleting never lock anyone out), and 4 MB of project
--     JSON per row. Audio never goes in the row.

create table if not exists public.daw_projects (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null default 'Untitled 999',
  data jsonb not null default '{}'::jsonb,
  updated_ms bigint not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id),
  constraint daw_projects_id_len check (char_length(id) between 1 and 80),
  constraint daw_projects_name_len check (char_length(name) <= 120),
  constraint daw_projects_data_size check (pg_column_size(data) <= 4194304)
);

comment on table public.daw_projects is '999 Studio projects synced across devices. Owner-only; deletes are tombstones.';

-- Caps + updated_at. Security invoker: the counts run under the caller's
-- RLS, which only ever shows the caller's own rows. The client saves with
-- INSERT ... ON CONFLICT DO UPDATE, and Postgres fires BEFORE INSERT
-- triggers before it notices the conflict — so the caps only apply when the
-- row is genuinely new, otherwise an account at the limit could no longer
-- save the projects it already has.
create or replace function public.daw_projects_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  live_rows integer;
  all_rows integer;
begin
  if tg_op = 'INSERT' and not exists (
    select 1 from public.daw_projects p where p.owner_id = new.owner_id and p.id = new.id
  ) then
    select count(*) filter (where p.deleted_at is null), count(*)
      into live_rows, all_rows
      from public.daw_projects p
     where p.owner_id = new.owner_id;
    if new.deleted_at is null and live_rows >= 500 then
      raise exception 'Project limit reached (500). Delete a few projects first.';
    end if;
    if all_rows >= 5000 then
      raise exception 'Project history limit reached (5000 rows).';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.daw_projects_guard() from public, anon, authenticated;

drop trigger if exists daw_projects_guard on public.daw_projects;
create trigger daw_projects_guard
  before insert or update on public.daw_projects
  for each row execute function public.daw_projects_guard();

alter table public.daw_projects enable row level security;

drop policy if exists daw_projects_select on public.daw_projects;
create policy daw_projects_select on public.daw_projects
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists daw_projects_insert on public.daw_projects;
create policy daw_projects_insert on public.daw_projects
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists daw_projects_update on public.daw_projects;
create policy daw_projects_update on public.daw_projects
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on public.daw_projects from public, anon, authenticated;
grant select, insert, update on public.daw_projects to authenticated;

-- Recordings and imported audio. Private; 200 MB per clip.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'daw-audio',
  'daw-audio',
  false,
  209715200,
  array[
    'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave',
    'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
    'audio/ogg', 'audio/flac', 'audio/x-flac', 'audio/webm', 'audio/aiff', 'audio/x-aiff',
    'video/mp4', 'application/octet-stream'
  ]
)
on conflict (id) do nothing;

drop policy if exists daw_audio_own on storage.objects;
create policy daw_audio_own on storage.objects
  for all to authenticated
  using (bucket_id = 'daw-audio' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'daw-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
