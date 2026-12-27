-- 999 Studio join codes (Nexus 1.105.0): a six-digit code that puts someone
-- on a song. The owner reads it out or types it in a chat; whoever enters it
-- in their own 999 Studio becomes a collaborator, exactly as if they had been
-- added by name or had opened the invite link.
--
-- APPLIED to the Nexus Chat project on 2026-12-27 with Martin's explicit
-- approval (recorded there as `daw_join_codes`). It builds on
-- 20270108000000_daw_sharing and must run after it. The client probes for
-- `daw_join_codes`; on a deployment without this migration the share sheet
-- says the code needs a database update and the other two ways in (Nexus
-- friends / usernames, the invite link) work as before.
--
-- Why a code needs more care than a link. A link's token is 32 hex digits and
-- cannot be guessed; six digits can (a million of them). So:
--   - a code lives 15 minutes, a song has one at a time, and an account can
--     have codes on 5 songs at once: few live codes, each for a short while;
--   - an account gets 5 wrong tries in 15 minutes and 30 in a day, then waits;
--   - nobody can write a code directly: they are made by a function that
--     draws the digits from the database's own random source, so a client can
--     neither pick an easy code nor give one a long life;
--   - joining never raises on a wrong code, it answers with a status, so the
--     wrong try is recorded instead of being rolled back with the error.
-- The owner still sees everyone who joined in the share sheet and can remove
-- them, as with the other two ways in.
--
-- Design notes (same as daw_sharing): no policy queries another protected
-- table; functions are SECURITY DEFINER with an empty search_path, take only
-- the resource and use auth.uid() themselves.

create table if not exists public.daw_join_codes (
  code text primary key,
  owner_id uuid not null,
  project_id text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  constraint daw_join_codes_six_digits check (code ~ '^[0-9]{6}$'),
  -- one code per song; this also indexes the foreign key below
  constraint daw_join_codes_one_per_song unique (owner_id, project_id),
  foreign key (owner_id, project_id) references public.daw_projects (owner_id, id) on delete cascade
);
comment on table public.daw_join_codes is '999 Studio: the six-digit join code of a song, good for 15 minutes. Made only by daw_create_join_code, used only through daw_join_by_code; the owner can read and remove their own.';

create table if not exists public.daw_join_tries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  tried_at timestamptz not null default now()
);
create index if not exists daw_join_tries_user_idx on public.daw_join_tries (user_id, tried_at);
comment on table public.daw_join_tries is '999 Studio: wrong join codes an account entered, so guessing can be slowed down. Read and written only by daw_join_by_code.';

-- Codes: the owner may look at and switch off their own. Nobody inserts or updates directly.
alter table public.daw_join_codes enable row level security;

drop policy if exists daw_join_codes_owner_select on public.daw_join_codes;
create policy daw_join_codes_owner_select on public.daw_join_codes
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists daw_join_codes_owner_delete on public.daw_join_codes;
create policy daw_join_codes_owner_delete on public.daw_join_codes
  for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.daw_join_codes from public, anon, authenticated;
grant select, delete on public.daw_join_codes to authenticated;

-- Tries have no direct access at all.
alter table public.daw_join_tries enable row level security;
revoke all on public.daw_join_tries from public, anon, authenticated;

-- Make (or replace) the join code of one of the caller's songs.
create or replace function public.daw_create_join_code(p_project text)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  fresh text;
  good_until timestamptz := now() + interval '15 minutes';
  attempt integer := 0;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not exists (select 1 from public.daw_projects p where p.owner_id = me and p.id = p_project and p.deleted_at is null) then
    raise exception 'Only the owner of a song can make a join code for it.';
  end if;
  -- housekeeping while we are writing anyway: codes that ran out, anyone's
  delete from public.daw_join_codes c where c.expires_at <= now();
  if (select count(*) from public.daw_join_codes c where c.owner_id = me and c.project_id <> p_project) >= 5 then
    raise exception 'You have join codes on 5 songs right now. Switch one off, or wait for it to run out.';
  end if;
  loop
    attempt := attempt + 1;
    -- six digits from 60 random bits (the bias of the remainder is under one in a trillion)
    fresh := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 15))::bit(60)::bigint % 1000000)::text, 6, '0');
    begin
      insert into public.daw_join_codes as c (code, owner_id, project_id, created_at, expires_at)
      values (fresh, me, p_project, now(), good_until)
      on conflict on constraint daw_join_codes_one_per_song do update
        set code = excluded.code, created_at = excluded.created_at, expires_at = excluded.expires_at;
      exit;
    exception when unique_violation then
      -- another song has those six digits right now: draw again
      if attempt >= 25 then
        raise exception 'Couldn''t make a join code right now. Try again in a moment.';
      end if;
    end;
  end loop;
  return query select fresh, good_until;
end;
$$;
revoke all on function public.daw_create_join_code(text) from public, anon;
grant execute on function public.daw_create_join_code(text) to authenticated;

-- Use a join code. Answers with a status instead of raising:
--   ok    — the caller is on the song now (or already was); owner_id and project_id say which
--   wrong — no song has that code right now (it was mistyped, ran out, or was switched off)
--   wait  — too many wrong codes from this account; nothing was looked up
--   gone  — the song the code belonged to was deleted
create or replace function public.daw_join_by_code(p_code text)
returns table (status text, owner_id uuid, project_id text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  digits text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  hit public.daw_join_codes;
begin
  if me is null then raise exception 'Sign in required'; end if;
  -- one try at a time per account: a burst of parallel guesses cannot all slip in under the count below
  perform pg_advisory_xact_lock(hashtextextended('daw_join_by_code:' || me::text, 0));
  if (select count(*) from public.daw_join_tries t where t.user_id = me and t.tried_at > now() - interval '15 minutes') >= 5
     or (select count(*) from public.daw_join_tries t where t.user_id = me and t.tried_at > now() - interval '1 day') >= 30 then
    return query select 'wait'::text, null::uuid, null::text;
    return;
  end if;
  -- not six digits: no code looks like that, so there is nothing to guess at and nothing to count
  if digits !~ '^[0-9]{6}$' then
    return query select 'wrong'::text, null::uuid, null::text;
    return;
  end if;
  select c.* into hit from public.daw_join_codes c where c.code = digits and c.expires_at > now();
  if not found then
    insert into public.daw_join_tries (user_id) values (me);
    -- housekeeping while we are writing anyway
    delete from public.daw_join_tries t where t.user_id = me and t.tried_at < now() - interval '2 days';
    return query select 'wrong'::text, null::uuid, null::text;
    return;
  end if;
  if not exists (select 1 from public.daw_projects p where p.owner_id = hit.owner_id and p.id = hit.project_id and p.deleted_at is null) then
    delete from public.daw_join_codes c where c.code = hit.code;
    return query select 'gone'::text, null::uuid, null::text;
    return;
  end if;
  if hit.owner_id <> me then
    -- the 20-collaborator limit of daw_members_guard applies here too, and says so itself
    insert into public.daw_project_members (owner_id, project_id, user_id)
    values (hit.owner_id, hit.project_id, me)
    on conflict do nothing;
  end if;
  return query select 'ok'::text, hit.owner_id, hit.project_id;
end;
$$;
revoke all on function public.daw_join_by_code(text) from public, anon;
grant execute on function public.daw_join_by_code(text) to authenticated;
