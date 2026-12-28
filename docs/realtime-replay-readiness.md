# Realtime Replay — rollout readiness report

**Status: PROTOTYPE ONLY.** This document accompanies the unmerged prototype in
`src/lib/realtimeReplay.ts`. Nothing in the prototype is wired into the app,
nothing was deployed, and no migration was applied. Production behaviour is
unchanged.

**Goal:** when a user joins or reconnects, Nexus Chat should be able to catch
them up on up to 100 missed messages via
[Supabase Realtime Replay](https://supabase.com/blog/realtime-replay-generally-available)
(GA 2026-12-11): sends opt into storage with `persist`, and the joining client
requests the backlog with `config.broadcast.replay = { since, limit }` on a
**private** Broadcast channel. Replayed messages arrive through the same
broadcast handler with `meta.replayed === true` (and a `meta.id`).

---

## What the prototype proves

- **A suitable private Broadcast path already exists.** The per-conversation
  channel `chat:${convId}` in `src/lib/realtime.ts` (`useTypingChannel`) is
  created with `private: true` and already carries Broadcast events (`typing`,
  `live`, `five`). Replay/persist only work on private channels, so no new
  channel or chat rewrite is needed for this path. The prototype mirrors that
  channel's topic, privacy and event set exactly.
- **The API shapes compile against the installed client.** Channel config
  (`broadcast.replay = { since, limit: 100 }`), persisted sends
  (`send({ type: "broadcast", event, payload, persist: true })`), and the
  `meta.replayed` binding field all typecheck against the installed
  `@supabase/realtime-js` types, and the prototype's unit tests pass
  (config cap = 100, persist present on sends, fencing switch off).
- **The prototype is fenced.** `REPLAY_PROTOTYPE_ENABLED` is a compile-time
  `false`, the module is imported nowhere, and the production channel in
  `realtime.ts` is untouched. Merging this branch by mistake would change no
  runtime behaviour.
- **A side-effect policy for backlog exists and is tested.** Replayed
  high-fives (`five`) are dropped (no re-fired fireworks/toasts); replayed
  `typing`/`live` are state-only (their state maps are keyed by user id, so
  applying backlog is idempotent); live events apply fully.

## What remains unproven

- **No live round-trip has ever run.** The prototype was never connected to
  the production (or any) Supabase project. Whether the server accepts
  `persist` sends and actually replays on rejoin — for this project, these
  topics, and these policies — is untested.
- **RLS coverage of the `persistence` extension is unverified.** Per Supabase's
  GA guidance, storing a message requires an INSERT policy on
  `realtime.messages` that allows both the `broadcast` and `persistence`
  extension values. Nexus's existing policies ("app topics read" / "app topics
  write", migration `20261023125910`) gate on `public.can_access_topic(topic)`
  and do not mention `extension`, which *should* allow both — but this has not
  been confirmed against the live database, and restrictive PIN-call policies
  (`20261218195052`) also exist on the same table.
- **Replay for real chat messages is not prototyped.** Chat messages
  themselves do not travel over Broadcast today — they are rows in
  `public.messages`, delivered via `postgres_changes` and refetched from the
  database. The prototype covers the Broadcast *signal* path only. Catching up
  on missed **chat messages** after a reconnect is a different problem (see
  "Channel choice" below) and may not need Replay at all.
- **Ordering, dedup and overlap behaviour are untested.** Replayed messages
  carry `meta.id`, but no dedup between backlog and live delivery, and no
  ordering guarantees relative to `postgres_changes` inserts, have been
  exercised.
- **Client-version headroom is zero** (see below).

## supabase-js version finding

- Installed: `@supabase/supabase-js` **2.119.0** (specifier `^2.119.0` in
  `package.json`, resolved to exactly 2.119.0 in `package-lock.json`).
- Requirement: sending with `persist` requires supabase-js **>= 2.119.0**
  (Supabase GA post, 2026-12-11). Replay *requests* in channel config existed
  earlier (2.74.0+), but persisted client sends did not.
- **Standing: the requirement is met, exactly at the floor.** Replay with
  `persist` is supported on the installed version — and would silently stop
  being supported if supabase-js were ever downgraded below 2.119.0. A rollout
  should pin or floor the dependency (`>=2.119.0`) and re-check this before
  every future downgrade/reinstall. Self-hosted Realtime would additionally
  need Realtime >= v2.180.0 (not applicable to this hosted project).

## What a full launch still needs

### Channel choice(s)

- Decide the actual catch-up target:
  1. **Broadcast signals (prototyped):** `chat:${convId}` typing/live/five.
     Honest value is low — these are ephemeral, expire in seconds, and the
     client already sweeps them. Replaying them is mostly a protocol proof.
  2. **Missed chat messages (the user-facing goal):** messages are database
     rows. The realistic options are (a) keep/strengthen the existing
     refetch-on-reconnect from `public.messages` (no Replay involved), or
     (b) add a persisted Broadcast `message` event sent alongside each insert
     and replay that. Option (b) duplicates the source of truth and needs the
     dedup work below; it should only be chosen if (a) measurably fails
     (e.g. reconnect storms, ordering gaps).
- If Replay ships at all, ship it first on ONE channel/event with the
  prototype's fencing replaced by a remote kill switch, not a compile-time
  constant.

### Security / RLS policy work

- Verify against the live database that the existing `realtime.messages`
  policies permit INSERT with `extension = 'persistence'` for a conversation
  member on a `chat:` topic, and SELECT (replay read) for the same — with a
  real two-user test, including a non-member negative test.
- Confirm the restrictive PIN-call policies do not interfere with `chat:`
  topics once persistence rows exist.
- Decide retention deliberately: `persist: true` stores for 72 h. For
  ephemeral signals use a short `{ ttl }`; for anything message-like, a
  privacy review is needed before storing content server-side for replay —
  persisted Broadcast payloads are stored in `realtime.messages` and readable
  by anyone the SELECT policy admits.
- Never persist payloads containing secrets, tokens or personal data beyond
  what the channel already broadcasts.

### Migration(s) required

- **None are included in the prototype PR, and none were applied.**
- If live verification shows the existing policies do not cover the
  `persistence` extension, a small migration adjusting the
  `realtime.messages` INSERT/SELECT policies will be required. Writing it is
  easy; **applying it needs Martin's separate, explicit approval** — the
  approval on record for this prototype does not cover any migration.
- Careful: an extension-restricting policy written naively (e.g.
  `extension in ('broadcast','persistence')`) could break Presence
  (`extension = 'presence'`) on the private `online` channel. Any policy
  change must enumerate every extension in use today.

### Testing still to do

- Live two-client round-trip: persisted send → disconnect → reconnect →
  backlog arrives once, in order, flagged `meta.replayed`, capped at 100.
- Limit/window behaviour: >100 stored messages, `since` older than retention
  (72 h), `since` in the future, clock skew between clients.
- Dedup: same event delivered live AND in backlog (join race), using
  `meta.id`; duplicate application must be impossible for non-idempotent
  events.
- Reconnect storms: app background/foreground cycles on mobile (the known
  fragile path for this app), channel rejoin loops, and the interaction with
  the existing Gentle Updates / Data Saver machinery.
- Load: replay cost on busy channels (server advertises ~7 ms median replay;
  verify with Nexus-scale and worst-case 100-message replays on join).
- Negative tests: non-member cannot read or persist to a `chat:` topic;
  banned user cannot persist (policies use `can_access_topic` — confirm it
  covers bans for the persistence extension too).
- Regression: full existing suite plus the prototype tests; production build;
  on-device check that the un-flipped prototype changes nothing.

---

## Decision — 2026-12-28 (nightly "Review-week hardening" batch)

**Parked.** The prototype stays fenced on main (`REPLAY_PROTOTYPE_ENABLED =
false`, imported nowhere) and PR #433 stays unmerged. Rationale, verified
against the current codebase on 2026-12-28:

- **The user-facing goal is already covered without Replay.** Missed *chat
  messages* are database rows, and production already resyncs them: when the
  main realtime channel resubscribes after a reconnect, `src/lib/realtime.ts`
  refetches the open conversation (`loadMessages`, "Reconnect resync",
  1.31.0), and older history pages in on demand. That is option (a) in
  "Channel choice" above, and it works today.
- **What Replay would add is the low-value half.** The prototyped path covers
  only the Broadcast *signals* (typing / live / five) — ephemeral events the
  client already sweeps within seconds. No user-visible gap was identified
  that replaying them would close.
- **The hard gates are still open.** The `realtime.messages` RLS coverage of
  the `persistence` extension has never been verified against the live
  database, and no live two-client round-trip has ever run. Both need a live
  Supabase session and, if the policies fall short, a migration — which needs
  Martin's separate explicit approval either way.
- **The version floor is now guarded by a test.** `realtimeReplay.test.mts`
  asserts the installed supabase-js stays at or above 2.119.0 (the `persist`
  floor), so a future downgrade fails CI instead of silently breaking a
  future rollout.

**Reopen when:** Martin decides the signal backlog (or a persisted-Broadcast
message path) is worth it, AND a live verification session can run the
two-client round-trip + RLS checks listed under "Testing still to do". Until
then, no code changes here — the fence is the feature.
