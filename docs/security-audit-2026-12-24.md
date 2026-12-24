# Backend security audit — December 24, 2026 (v1.76.0)

Scope: Supabase migrations (RLS + SECURITY DEFINER functions), Next.js API
routes under `src/app/api`, edge functions under `supabase/functions`, and
server-side key handling. Every claim below points at code that was read
during the audit.

## Fixed in this batch

1. **Cron authorization trusted a spoofable header** — `authorizeCron`
   (`src/lib/apiGuard.ts`) accepted `x-vercel-cron: 1` on its own, accepted
   the CRON_SECRET as a `?secret=` query parameter (which lands in access
   logs), and compared it with `===`. The header is set by Vercel on real
   cron invocations, but it is also just a header any HTTP client can send.
   Now: when `CRON_SECRET` is configured, only
   `Authorization: Bearer <secret>` authorizes (constant-time compare) —
   Vercel Cron sends exactly that header automatically when the env var
   exists. With no secret configured, production stays closed, as before.
   Affected routes: `/api/cache/purge`, `/api/project/digest`,
   `/api/project/health`.
2. **Deploy webhook used the public anon key for a privileged RPC** —
   `/api/deploy-hook` now prefers `SUPABASE_SERVICE_ROLE_KEY` (already
   configured for daily-stats and account deletion) when calling
   `announce_release`, falling back to the anon key so nothing breaks
   before the companion migration is applied.
3. **Unauthenticated proxy/probe routes had no rate limit** — 50 of 85 API
   routes already used the shared `rateLimit`; the outliers that fetch or
   probe third parties did not. Added per-IP limits: `/api/img` (image
   proxy, 180/min), `/api/youtube` (60/min), `/api/browser/dns` (60/min),
   `/api/browser/search` (30/min), `/api/dns-test` (30/min).

## Needs a migration (written, NOT applied — needs Martin's approval)

4. **`announce_release` is callable by `anon`** — migration
   `20261107171714` grants it to anon, authenticated and service_role. The
   function is internally capped (30 announcements/hour, strict build-id
   format), so impact is a nuisance fake "update available" pill, not a
   breach — but the anon grant serves no legitimate caller. Fix written in
   `supabase/migrations/20261230000000_announce_release_revoke_anon.sql`
   (revokes anon only). Apply after the 1.76.0 deploy, with
   `SUPABASE_SERVICE_ROLE_KEY` confirmed set in Vercel.

## Needs Martin's decision

5. **TURN credentials ship to every client** — `NEXT_PUBLIC_TURN_URL`,
   `NEXT_PUBLIC_TURN_USERNAME` and `NEXT_PUBLIC_TURN_CREDENTIAL`
   (`src/lib/call.ts`, `src/lib/live.ts`) are public by construction, so
   anyone can extract the long-lived TURN credential and relay their own
   traffic through the TURN server at the project's cost. The durable fix
   is short-lived credentials (coturn's REST/HMAC scheme) issued by an
   authenticated API route: it needs the TURN shared secret as a
   server-only env var and the TURN server configured for it, so it cannot
   be completed from the repo alone.

## Accepted risks (reviewed, with reasoning)

6. **`first_user_owner` bootstrap trigger** — the first profile created
   while no owner exists is promoted to owner (migration
   `20261023130047`). By design for a fresh install. The risk only
   materializes if the owner profile row is ever deleted while signups are
   open; mitigation is operational — never delete the owner row.
7. **Vault edge-function token compare is not constant-time**
   (`supabase/functions/vault/index.ts` compares HMACs with `!==`). The
   tokens are full HMAC-SHA256 values; a network timing attack against
   them is not practical. Noted, not changed.
8. **Signup edge function's abuse brake is per-isolate in-memory**
   (`supabase/functions/signup/index.ts` says so itself). Real protection
   is Supabase Auth's own rate limits / captcha settings in the dashboard,
   which live outside this repo.
9. **Public storage buckets are public by design** — `gram` (social feed)
   and `avatars` (profile media, including Genius songs) are world-readable
   buckets; private data sits in non-public buckets (`user-vault` was
   verified `public = false`). Anything uploaded to a public bucket must be
   treated as published.

## Verified good (checked, no finding)

- All SECURITY DEFINER function definitions in the migrations pin
  `set search_path` (778 definitions scanned, 0 exceptions).
- Every table created in the migrations has row level security enabled
  (name-by-name comparison of `create table` vs `enable row level
  security` across all migrations).
- Profile rank/ban columns cannot be self-edited: the
  `protect_profile_columns` trigger rejects changes to `site_role`,
  `banned_until`, `muted_until`, `member_no`, `username` and `id` outside
  the `nexus.admin_write` server path — no self-promotion to staff.
- The service-role key appears only in server route files
  (`/api/account/delete`, `/api/admin/*`, `/api/acetate/share`,
  `/s/[token]`) and edge functions; the only client-side mention is an
  error-message string in `src/lib/acetate.ts`. It is never shipped to the
  browser.
- SSRF-sensitive routes validate targets: `/api/unfurl` and `/api/img`
  go through `netGuard` (public-host checks, manual redirect
  re-validation, content-type allowlist, size caps), `/api/subvito`
  allowlists three hosts, `/api/dns-test` validates custom DoH endpoints
  with `publicHost`, browser DNS endpoints are fixed presets.
- Webhooks verify signatures: `/api/deploy-hook` (HMAC, Vercel's scheme),
  `tunearo-webhook` edge function (HMAC-SHA256, constant-time compare).
- Admin API routes require a staff session (`/api/admin/health` checks
  rank ≥ 2 server-side; `/api/admin/daily-stats` uses the SHA-256
  timing-safe token compare).
- Account deletion identifies the caller only from their verified access
  token and scopes storage cleanup to the caller's own `${uid}/` prefix —
  there is no parameter that can point it at another user.
- Edge functions that act for users (`takedown`, `defender`, `vault`)
  verify the caller's JWT with the service-role client before doing work.
