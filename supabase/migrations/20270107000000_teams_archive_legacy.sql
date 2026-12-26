-- Archive the legacy "teams" experiment so Nexus Teams (1.40.0) can use its table names.
--
-- Production still held an older, EMPTY schema under the same names — teams (slug, description,
-- avatar_url), team_invites (e-mail + token), space_settings (retention_days) — with its own
-- policies and RPCs. 20261222003000_teams.sql uses `create table if not exists`, so it skipped
-- them and the app stayed in its device-local "setup pending" fallback.
--
-- Nothing is deleted: the old tables (with their policies, triggers and indexes) and RPCs move
-- to the legacy_teams schema, which the API does not expose. The move refuses to run if any of
-- the old tables holds a row. On a database that never had the legacy shape this is a no-op.
-- Run it BEFORE 20261222003000_teams.sql on a database that has the legacy tables.
do $$
declare fn record;
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teams' and column_name = 'slug') then
    return; -- already the Nexus Teams shape, or no teams table yet
  end if;
  perform set_config('lock_timeout', '4s', true);
  if exists (select 1 from public.teams) or exists (select 1 from public.team_members)
     or exists (select 1 from public.team_invites) or exists (select 1 from public.space_settings)
     or exists (select 1 from public.spaces where team_id is not null) then
    raise exception 'legacy teams tables are not empty — refusing to archive them';
  end if;
  create schema if not exists legacy_teams;
  comment on schema legacy_teams is
    'Pre-1.40 teams experiment, archived empty on 2026-12-26 when Nexus Teams took over the table names. Safe to drop.';
  -- spaces.team_id pointed at the old teams table; it is NULL everywhere and the column stays.
  alter table public.spaces drop constraint if exists spaces_team_id_fkey;
  alter table if exists public.team_invites set schema legacy_teams;
  alter table if exists public.team_members set schema legacy_teams;
  alter table if exists public.teams set schema legacy_teams;
  alter table if exists public.space_settings set schema legacy_teams;
  for fn in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname in ('accept_team_invite', 'revoke_team_invite', 'send_team_invite', 'is_team_member', 'is_team_admin', 'is_space_team_admin')
           or (p.proname = 'create_team' and pg_get_function_identity_arguments(p.oid) like '%p_slug%'))
  loop
    execute format('alter function public.%I(%s) set schema legacy_teams', fn.proname, fn.args);
  end loop;
end $$;
