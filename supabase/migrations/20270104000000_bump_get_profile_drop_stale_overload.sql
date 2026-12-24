-- B1 cleanup: drop the stale 1-argument bump_get_profile overload.
--
-- Migration 20261108155033 (wump_plus_profile_privacy) was supposed to replace
-- public.bump_get_profile(uuid) with the privacy-aware
-- public.bump_get_profile(uuid, text default null), but the live database
-- still carries BOTH overloads. A client call that omits p_password is then
-- ambiguous and PostgREST refuses it ("Could not choose the best candidate
-- function"), which broke the Wump People tab.
--
-- The v1.85.0 client already works without this migration (it always sends
-- both arguments, which names exactly one candidate). This file only removes
-- the stale overload server-side so the ambiguity can never come back, and
-- restates the intended overload's grants. It is a no-op on databases where
-- the stale overload is already gone.
--
-- NOT APPLIED by the v1.85.0 batch — needs Martin's separate approval.

drop function if exists public.bump_get_profile(uuid);

-- The intended overload keeps its lockdown: authenticated callers only.
revoke execute on function public.bump_get_profile(uuid, text) from public, anon;
grant execute on function public.bump_get_profile(uuid, text) to authenticated;
