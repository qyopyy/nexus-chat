-- 999 Studio sharing (Studio 2.0, Nexus 1.99.0): working on a song together,
-- and effect presets people save, send to each other, publish and link.
--
-- APPLIED to the Nexus Chat project on 2026-12-26 with Martin's explicit
-- approval (recorded there as `daw_sharing`, plus `daw_presence_user_index`
-- for the index at the end of the collaboration section). It builds on
-- 20270107000000_daw_cloud_projects and must run after it. The client
-- probes for `daw_presets`; on a deployment without this migration presets
-- are kept on the device and the Share buttons explain what is missing.
--
-- What it adds:
--   1. Collaboration. `daw_project_members` (who may open and edit someone's
--      project), `daw_project_invites` (join links) and `daw_presence` (who
--      is in the song right now). Collaborators edit the OWNER'S row — there
--      is one copy of a shared song — and their recordings go into the
--      owner's folder of the `daw-audio` bucket.
--   2. Presets. `daw_presets` (an effects rack with a name) and
--      `daw_preset_shares` (sent to a Nexus user). A preset can also be listed
--      in the public library or opened through a link.
--
-- Design notes:
--   - Policies never query another RLS-protected table directly; they ask
--     small SECURITY DEFINER functions that take only the resource and use
--     auth.uid() themselves (no "is user X allowed" oracle, no policy
--     recursion between a table and its membership table).
--   - A collaborator can change a shared project's content but not who owns
--     it, and cannot delete it (the guard trigger enforces both).
--   - A collaborator can read a recording in the owner's folder only while a
--     project they are on still uses it (or when they uploaded it), and can
--     add recordings but never replace or delete the owner's.
--   - Live editing needs no realtime channel: everyone in a song asks
--     `daw_collab_beat` every couple of seconds for the version and who is
--     there, and writes are compare-and-swap on `updated_ms`.

-- ---------------------------------------------------------------------------
-- 1. Collaboration

create table if not exists public.daw_project_members (
  owner_id uuid not null,
  project_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (owner_id, project_id, user_id),
  foreign key (owner_id, project_id) references public.daw_projects (owner_id, id) on delete cascade
);
create index if not exists daw_project_members_user_idx on public.daw_project_members (user_id);
comment on table public.daw_project_members is '999 Studio: people (other than the owner) who may open and edit a project.';

create table if not exists public.daw_project_invites (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  owner_id uuid not null default auth.uid(),
  project_id text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  foreign key (owner_id, project_id) references public.daw_projects (owner_id, id) on delete cascade
);
create index if not exists daw_project_invites_project_idx on public.daw_project_invites (owner_id, project_id);
comment on table public.daw_project_invites is '999 Studio: join links for a project. Only the owner can see or make them; they are used through daw_join_project.';

create table if not exists public.daw_presence (
  owner_id uuid not null,
  project_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '',
  seen_at timestamptz not null default now(),
  primary key (owner_id, project_id, user_id),
  foreign key (owner_id, project_id) references public.daw_projects (owner_id, id) on delete cascade,
  constraint daw_presence_name_len check (char_length(name) <= 60)
);
comment on table public.daw_presence is '999 Studio: who has a shared project open right now. Read and written only through daw_collab_beat.';
-- covers the user foreign key, so removing an account does not scan the table
create index if not exists daw_presence_user_idx on public.daw_presence (user_id);

-- Is the caller a collaborator on this project? (Not the owner — policies check ownership themselves.)
create or replace function public.daw_is_member(p_owner uuid, p_project text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daw_project_members m
    where m.owner_id = p_owner and m.project_id = p_project and m.user_id = (select auth.uid())
  );
$$;
revoke all on function public.daw_is_member(uuid, text) from public, anon;
grant execute on function public.daw_is_member(uuid, text) to authenticated;

-- Projects: collaborators may read and update the owner's row. Insert stays owner-only.
drop policy if exists daw_projects_select on public.daw_projects;
create policy daw_projects_select on public.daw_projects
  for select to authenticated
  using (owner_id = (select auth.uid()) or public.daw_is_member(owner_id, id));

drop policy if exists daw_projects_update on public.daw_projects;
create policy daw_projects_update on public.daw_projects
  for update to authenticated
  using (owner_id = (select auth.uid()) or public.daw_is_member(owner_id, id))
  with check (owner_id = (select auth.uid()) or public.daw_is_member(owner_id, id));

-- The guard from 20270107 gains two rules for shared projects: a row never
-- changes hands, and only its owner can delete (or restore) it.
create or replace function public.daw_projects_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  live_rows integer;
  all_rows integer;
  me uuid := (select auth.uid());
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
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id or new.id is distinct from old.id then
      raise exception 'A project cannot change owner or id.';
    end if;
    if me is not null and me <> old.owner_id and new.deleted_at is distinct from old.deleted_at then
      raise exception 'Only the owner can delete a shared project.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.daw_projects_guard() from public, anon, authenticated;

-- Members: the owner and the people on a project can see who is on it; the
-- owner adds and removes; anyone can leave.
alter table public.daw_project_members enable row level security;

drop policy if exists daw_members_select on public.daw_project_members;
create policy daw_members_select on public.daw_project_members
  for select to authenticated
  using (owner_id = (select auth.uid()) or user_id = (select auth.uid()) or public.daw_is_member(owner_id, project_id));

drop policy if exists daw_members_insert on public.daw_project_members;
create policy daw_members_insert on public.daw_project_members
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and user_id <> (select auth.uid()));

drop policy if exists daw_members_delete on public.daw_project_members;
create policy daw_members_delete on public.daw_project_members
  for delete to authenticated
  using (owner_id = (select auth.uid()) or user_id = (select auth.uid()));

revoke all on public.daw_project_members from public, anon, authenticated;
grant select, insert, delete on public.daw_project_members to authenticated;

create or replace function public.daw_members_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.daw_project_members m where m.owner_id = new.owner_id and m.project_id = new.project_id and m.user_id = new.user_id)
     and (select count(*) from public.daw_project_members m where m.owner_id = new.owner_id and m.project_id = new.project_id) >= 20 then
    raise exception 'A project can have up to 20 collaborators.';
  end if;
  return new;
end;
$$;
revoke all on function public.daw_members_guard() from public, anon, authenticated;
drop trigger if exists daw_members_guard on public.daw_project_members;
create trigger daw_members_guard
  before insert on public.daw_project_members
  for each row execute function public.daw_members_guard();

-- Invites: the owner's alone. Everyone else only ever presents a token to daw_join_project.
alter table public.daw_project_invites enable row level security;

drop policy if exists daw_invites_owner on public.daw_project_invites;
create policy daw_invites_owner on public.daw_project_invites
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on public.daw_project_invites from public, anon, authenticated;
grant select, insert, delete on public.daw_project_invites to authenticated;

-- Join a project with an invite link. Returns the project it opens.
create or replace function public.daw_join_project(p_token text)
returns table (owner_id uuid, project_id text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  inv public.daw_project_invites;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into inv from public.daw_project_invites i where i.token = p_token and i.expires_at > now();
  if not found then raise exception 'This invite link has expired or was removed.'; end if;
  if not exists (select 1 from public.daw_projects p where p.owner_id = inv.owner_id and p.id = inv.project_id and p.deleted_at is null) then
    raise exception 'That project no longer exists.';
  end if;
  if inv.owner_id <> me then
    insert into public.daw_project_members (owner_id, project_id, user_id)
    values (inv.owner_id, inv.project_id, me)
    on conflict do nothing;
  end if;
  return query select inv.owner_id, inv.project_id;
end;
$$;
revoke all on function public.daw_join_project(text) from public, anon;
grant execute on function public.daw_join_project(text) to authenticated;

-- Projects shared with the caller, with the owner's name.
create or replace function public.daw_shared_projects()
returns table (owner_id uuid, id text, name text, updated_ms bigint, owner_name text)
language sql stable security invoker set search_path = '' as $$
  select p.owner_id, p.id, p.name, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_project_members m
    join public.daw_projects p on p.owner_id = m.owner_id and p.id = m.project_id
    left join public.profiles pf on pf.id = p.owner_id
   where m.user_id = (select auth.uid()) and p.deleted_at is null
   order by p.updated_ms desc;
$$;
revoke all on function public.daw_shared_projects() from public, anon;
grant execute on function public.daw_shared_projects() to authenticated;

-- Presence has no direct access at all.
alter table public.daw_presence enable row level security;
revoke all on public.daw_presence from public, anon, authenticated;

-- One call per couple of seconds from everyone who has a shared project open:
-- "I am here" in, the project's version and who else is here out.
create or replace function public.daw_collab_beat(p_owner uuid, p_project text, p_name text default '', p_leave boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  ver bigint;
  gone boolean;
  peers jsonb;
  wrote integer;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if me <> p_owner and not exists (
    select 1 from public.daw_project_members m where m.owner_id = p_owner and m.project_id = p_project and m.user_id = me
  ) then
    raise exception 'You are not on this project.';
  end if;
  select p.updated_ms, p.deleted_at is not null into ver, gone
    from public.daw_projects p where p.owner_id = p_owner and p.id = p_project;
  if not found then
    return jsonb_build_object('exists', false);
  end if;
  if p_leave then
    delete from public.daw_presence pr where pr.owner_id = p_owner and pr.project_id = p_project and pr.user_id = me;
  else
    insert into public.daw_presence as pr (owner_id, project_id, user_id, name, seen_at)
    values (p_owner, p_project, me, left(coalesce(p_name, ''), 60), now())
    on conflict (owner_id, project_id, user_id) do update
      set name = excluded.name, seen_at = now()
      where pr.seen_at < now() - interval '6 seconds' or pr.name is distinct from excluded.name;
    get diagnostics wrote = row_count;
    if wrote > 0 then
      -- housekeeping while we are writing anyway: forget people who left without saying so
      delete from public.daw_presence pr
       where pr.owner_id = p_owner and pr.project_id = p_project and pr.seen_at < now() - interval '1 hour';
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', pr.user_id, 'name', pr.name) order by pr.user_id), '[]'::jsonb)
    into peers
    from public.daw_presence pr
   where pr.owner_id = p_owner and pr.project_id = p_project and pr.user_id <> me
     and pr.seen_at > now() - interval '20 seconds';
  return jsonb_build_object(
    'exists', true,
    'updated_ms', ver,
    'deleted', gone,
    'peers', peers,
    'members', (select count(*) from public.daw_project_members m where m.owner_id = p_owner and m.project_id = p_project)
  );
end;
$$;
revoke all on function public.daw_collab_beat(uuid, text, text, boolean) from public, anon;
grant execute on function public.daw_collab_beat(uuid, text, text, boolean) to authenticated;

-- Recordings of shared projects live in the owner's folder (<owner uuid>/<clip id>).
-- A collaborator may read a clip while a project they are on uses it, and may add clips.
create or replace function public.daw_can_read_clip(p_folder text, p_clip text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.daw_project_members m
      join public.daw_projects p on p.owner_id = m.owner_id and p.id = m.project_id
     where m.user_id = (select auth.uid())
       and m.owner_id::text = p_folder
       and jsonb_path_exists(p.data, '$.tracks[*].regions[*] ? (@.clipId == $c)', jsonb_build_object('c', p_clip))
  );
$$;
revoke all on function public.daw_can_read_clip(text, text) from public, anon;
grant execute on function public.daw_can_read_clip(text, text) to authenticated;

create or replace function public.daw_can_add_clip(p_folder text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daw_project_members m
     where m.user_id = (select auth.uid()) and m.owner_id::text = p_folder
  );
$$;
revoke all on function public.daw_can_add_clip(text) from public, anon;
grant execute on function public.daw_can_add_clip(text) to authenticated;

drop policy if exists daw_audio_collab_read on storage.objects;
create policy daw_audio_collab_read on storage.objects
  for select to authenticated
  using (bucket_id = 'daw-audio' and public.daw_can_read_clip((storage.foldername(name))[1], storage.filename(name)));

drop policy if exists daw_audio_collab_add on storage.objects;
create policy daw_audio_collab_add on storage.objects
  for insert to authenticated
  with check (bucket_id = 'daw-audio' and public.daw_can_add_clip((storage.foldername(name))[1]));

-- Whoever uploaded a recording can read it back: the upload itself reads the
-- row it just created, before any project points at it. (Written against both
-- names the uploader column has had, like the other storage policies here.)
drop policy if exists daw_audio_uploader_read on storage.objects;
create policy daw_audio_uploader_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'daw-audio'
    and coalesce(nullif(to_jsonb(objects)->>'owner_id', ''), to_jsonb(objects)->>'owner') = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------------
-- 2. Presets

create table if not exists public.daw_presets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  category text not null default 'Voice',
  data jsonb not null,
  is_public boolean not null default false,
  share_token text unique,
  updated_ms bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daw_presets_name_len check (char_length(name) between 1 and 60),
  constraint daw_presets_category_len check (char_length(category) between 1 and 24),
  constraint daw_presets_token_len check (share_token is null or char_length(share_token) between 24 and 64),
  constraint daw_presets_data_size check (pg_column_size(data) <= 16384)
);
create index if not exists daw_presets_owner_idx on public.daw_presets (owner_id);
create index if not exists daw_presets_public_idx on public.daw_presets (updated_at desc) where is_public;
comment on table public.daw_presets is '999 Studio: effect presets people saved. Owner-only unless public, sent to someone, or opened by link.';

create table if not exists public.daw_preset_shares (
  preset_id uuid not null references public.daw_presets (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (preset_id, user_id)
);
create index if not exists daw_preset_shares_user_idx on public.daw_preset_shares (user_id);
comment on table public.daw_preset_shares is '999 Studio: a preset sent to a Nexus user.';

create or replace function public.daw_preset_sent_to_me(p_preset uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.daw_preset_shares s where s.preset_id = p_preset and s.user_id = (select auth.uid()));
$$;
revoke all on function public.daw_preset_sent_to_me(uuid) from public, anon;
grant execute on function public.daw_preset_sent_to_me(uuid) to authenticated;

create or replace function public.daw_owns_preset(p_preset uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.daw_presets p where p.id = p_preset and p.owner_id = (select auth.uid()));
$$;
revoke all on function public.daw_owns_preset(uuid) from public, anon;
grant execute on function public.daw_owns_preset(uuid) to authenticated;

create or replace function public.daw_presets_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- an upsert of a preset that exists arrives here first: only a genuinely new one counts
    if not exists (select 1 from public.daw_presets p where p.id = new.id)
       and (select count(*) from public.daw_presets p where p.owner_id = new.owner_id) >= 300 then
      raise exception 'Preset limit reached (300). Delete a few presets first.';
    end if;
  elsif new.owner_id is distinct from old.owner_id then
    raise exception 'A preset cannot change owner.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.daw_presets_guard() from public, anon, authenticated;
drop trigger if exists daw_presets_guard on public.daw_presets;
create trigger daw_presets_guard
  before insert or update on public.daw_presets
  for each row execute function public.daw_presets_guard();

alter table public.daw_presets enable row level security;

drop policy if exists daw_presets_select on public.daw_presets;
create policy daw_presets_select on public.daw_presets
  for select to authenticated
  using (owner_id = (select auth.uid()) or is_public or public.daw_preset_sent_to_me(id));

drop policy if exists daw_presets_insert on public.daw_presets;
create policy daw_presets_insert on public.daw_presets
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists daw_presets_update on public.daw_presets;
create policy daw_presets_update on public.daw_presets
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists daw_presets_delete on public.daw_presets;
create policy daw_presets_delete on public.daw_presets
  for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.daw_presets from public, anon, authenticated;
grant select, insert, update, delete on public.daw_presets to authenticated;

alter table public.daw_preset_shares enable row level security;

drop policy if exists daw_preset_shares_select on public.daw_preset_shares;
create policy daw_preset_shares_select on public.daw_preset_shares
  for select to authenticated
  using (user_id = (select auth.uid()) or public.daw_owns_preset(preset_id));

drop policy if exists daw_preset_shares_insert on public.daw_preset_shares;
create policy daw_preset_shares_insert on public.daw_preset_shares
  for insert to authenticated
  with check (public.daw_owns_preset(preset_id) and user_id <> (select auth.uid()));

-- the owner takes a share back; the person it was sent to can drop it from their list
drop policy if exists daw_preset_shares_delete on public.daw_preset_shares;
create policy daw_preset_shares_delete on public.daw_preset_shares
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.daw_owns_preset(preset_id));

revoke all on public.daw_preset_shares from public, anon, authenticated;
grant select, insert, delete on public.daw_preset_shares to authenticated;

create or replace function public.daw_preset_shares_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.daw_preset_shares s where s.preset_id = new.preset_id and s.user_id = new.user_id)
     and (select count(*) from public.daw_preset_shares s where s.preset_id = new.preset_id) >= 200 then
    raise exception 'A preset can be sent to up to 200 people. Make it public or use a link instead.';
  end if;
  return new;
end;
$$;
revoke all on function public.daw_preset_shares_guard() from public, anon, authenticated;
drop trigger if exists daw_preset_shares_guard on public.daw_preset_shares;
create trigger daw_preset_shares_guard
  before insert on public.daw_preset_shares
  for each row execute function public.daw_preset_shares_guard();

-- Presets sent to the caller, and the public library, each with the maker's name.
create or replace function public.daw_presets_for_me()
returns table (id uuid, owner_id uuid, name text, category text, data jsonb, updated_ms bigint, owner_name text)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.owner_id, p.name, p.category, p.data, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_preset_shares s
    join public.daw_presets p on p.id = s.preset_id
    left join public.profiles pf on pf.id = p.owner_id
   where s.user_id = (select auth.uid())
   order by s.shared_at desc
   limit 300;
$$;
revoke all on function public.daw_presets_for_me() from public, anon;
grant execute on function public.daw_presets_for_me() to authenticated;

create or replace function public.daw_preset_library(p_query text default '', p_limit integer default 60)
returns table (id uuid, owner_id uuid, name text, category text, data jsonb, updated_ms bigint, owner_name text)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.owner_id, p.name, p.category, p.data, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_presets p
    left join public.profiles pf on pf.id = p.owner_id
   where p.is_public
     and (coalesce(p_query, '') = '' or p.name ilike '%' || replace(replace(p_query, '%', ''), '_', '') || '%')
   order by p.updated_at desc
   limit least(greatest(coalesce(p_limit, 60), 1), 100);
$$;
revoke all on function public.daw_preset_library(text, integer) from public, anon;
grant execute on function public.daw_preset_library(text, integer) to authenticated;

-- A preset opened through its link. The token is the permission, so this one also answers signed-out visitors.
create or replace function public.daw_preset_by_token(p_token text)
returns table (id uuid, owner_id uuid, name text, category text, data jsonb, updated_ms bigint, owner_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.owner_id, p.name, p.category, p.data, p.updated_ms,
         coalesce(nullif(pf.display_name, ''), pf.username, 'Someone')
    from public.daw_presets p
    left join public.profiles pf on pf.id = p.owner_id
   where char_length(coalesce(p_token, '')) >= 24 and p.share_token = p_token;
$$;
revoke all on function public.daw_preset_by_token(text) from public;
grant execute on function public.daw_preset_by_token(text) to anon, authenticated;
