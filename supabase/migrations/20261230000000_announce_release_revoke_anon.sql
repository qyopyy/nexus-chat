-- Security audit 1.76.0: announce_release should not be callable by anon.
--
-- WRITTEN BUT NOT APPLIED — needs Martin's separate approval.
--
-- Today (migration 20261107171714) the function is granted to anon,
-- authenticated and service_role. The two legitimate callers are:
--   * signed-in clients (liveUpdate.ts / AdminManage) — authenticated, and
--   * the Vercel deploy webhook (/api/deploy-hook), which since 1.76.0
--     prefers SUPABASE_SERVICE_ROLE_KEY and only falls back to the anon key.
-- The anon grant lets anyone holding the public anon key insert fake
-- app_releases rows (bounded by the function's own 30/hour cap and the
-- build-format check), which makes every open client re-check /api/version
-- and show an "update available" pill for a build that does not exist.
-- Revoking anon removes that; authenticated clients and the webhook's
-- service-role path are unaffected. Apply AFTER a production deploy that
-- includes the 1.76.0 deploy-hook change, and confirm
-- SUPABASE_SERVICE_ROLE_KEY is set in Vercel first.

revoke execute on function public.announce_release(text, text) from anon;
