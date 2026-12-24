-- One-letter usernames, everywhere (founder request, 2026-12-24).
--
-- Background: migration 20261107094918 (nexus_45) already lowered the RULES
-- function check_username_rules to {1,24} and patched handle_new_user /
-- linkbio_save / linkbio_admin_set_username the same way, so claim_username,
-- change_username and admin_set_username already accept 1-char names at the
-- function layer. What nexus_45 could not reach are the raw TABLE CHECK
-- constraints written back in October, which still demand a minimum of 2
-- characters and therefore reject a 1-char name at INSERT/UPDATE time even
-- though every function says yes:
--
--   profiles.username            ^[a-z0-9_.]{2,32}$   (nexus_01)
--   artist_pages.handle          ^[a-z0-9_.]{2,32}$   (nexus_09a)
--   artist_claim_requests.requested_handle  {2,32}    (nexus_09a)
--   linkbio_pages.username       ^[a-z0-9_]{2,24}$    (linkbio_username_fmt)
--   profiles.forum_name          ^[a-zA-Z0-9_.]{2,24}$ (nexus_08, forum persona)
--
-- This migration relaxes exactly those five constraints to a minimum of 1,
-- restates check_username_rules at {1,24} (idempotent), and re-applies the
-- nexus_45 replace() patch to the three signup/save functions (idempotent
-- no-op when already patched). NOTHING else changes: the character set, the
-- 24-char rules ceiling (32 for the raw profile/artist columns, as before),
-- the reserved-name list, and every uniqueness/collision rule stay exactly
-- as they are — a taken 1-char name is still taken.
--
-- NOT APPLIED by the client batch (v1.86.0) — founder applies it explicitly.
-- Until then the app surfaces the database's real answer for 1-char names.

begin;

-- 1) The rules function, restated verbatim at {1,24} (same body as nexus_45).
create or replace function public.check_username_rules(u text)
returns boolean
language sql
immutable
as $$
  select u ~ '^[a-z0-9_.]{1,24}$'
     and u !~ '^[._]'
     and u !~ '[._]$'
     and u !~ '\.\.';
$$;

-- 2) profiles.username: {2,32} -> {1,32}
alter table public.profiles drop constraint if exists profiles_username_check;
alter table public.profiles
  add constraint profiles_username_check check (username ~ '^[a-z0-9_.]{1,32}$');

-- 3) artist_pages.handle: {2,32} -> {1,32}
alter table public.artist_pages drop constraint if exists artist_pages_handle_check;
alter table public.artist_pages
  add constraint artist_pages_handle_check check (handle ~ '^[a-z0-9_.]{1,32}$');

-- 4) artist_claim_requests.requested_handle: {2,32} -> {1,32}
alter table public.artist_claim_requests drop constraint if exists artist_claim_requests_requested_handle_check;
alter table public.artist_claim_requests
  add constraint artist_claim_requests_requested_handle_check check (requested_handle ~ '^[a-z0-9_.]{1,32}$');

-- 5) linkbio_pages.username: {2,24} -> {1,24} (its save functions were
--    already patched to {1,24} by nexus_45; the table constraint was not)
alter table public.linkbio_pages drop constraint if exists linkbio_username_fmt;
alter table public.linkbio_pages
  add constraint linkbio_username_fmt check (username ~ '^[a-z0-9_]{1,24}$');

-- 6) profiles.forum_name: {2,24} -> {1,24} (forum persona name; same system)
alter table public.profiles drop constraint if exists profiles_forum_name_check;
alter table public.profiles
  add constraint profiles_forum_name_check check (forum_name ~ '^[a-zA-Z0-9_.]{1,24}$');

-- 7) Re-apply the nexus_45 function patch (idempotent): signup naming and
--    the linkbio save functions carry inline {2,24} / `< 2` copies in their
--    original definitions; replace() rewrites them to {1,24} / `< 1` and is
--    a no-op when the live definition is already patched.
do $$
declare
  fn text;
  def text;
  nd text;
begin
  foreach fn in array array['handle_new_user', 'linkbio_save', 'linkbio_admin_set_username']
  loop
    select pg_get_functiondef(p.oid) into def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = fn
     limit 1;
    if def is null then
      raise notice 'one_letter_usernames: % not found, skipping', fn;
      continue;
    end if;
    nd := replace(def, '{2,24}', '{1,24}');
    nd := replace(nd, 'char_length(base) < 2', 'char_length(base) < 1');
    if nd <> def then
      execute nd;
      raise notice 'one_letter_usernames: patched %', fn;
    end if;
  end loop;
end $$;

commit;

-- Verification (run after applying):
--   select public.check_username_rules('a'),   -- expect true
--          public.check_username_rules('ab'),  -- expect true
--          public.check_username_rules('');    -- expect false
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--    where conname in ('profiles_username_check','artist_pages_handle_check',
--          'artist_claim_requests_requested_handle_check','linkbio_username_fmt',
--          'profiles_forum_name_check');        -- all minimums read {1,..}
