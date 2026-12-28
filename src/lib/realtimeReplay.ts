/**
 * PROTOTYPE — Supabase Realtime Replay for Nexus Chat. DO NOT SHIP AS-IS.
 *
 * DECISION (2026-12-28, nightly review-week batch): PARKED. The
 * user-facing goal — catching up on missed chat messages after a
 * reconnect — is already served in production by the reconnect resync
 * in realtime.ts (on SUBSCRIBED after a drop, the open conversation
 * refetches from public.messages) plus windowed history pagination.
 * Replay would only add backlog for ephemeral Broadcast signals
 * (typing / live / five), whose value is low and which the client
 * already sweeps. The two hard gates remain open and unmet: (1) the
 * realtime.messages RLS coverage of the `persistence` extension has
 * never been verified against the live database, and (2) no live
 * round-trip has ever run. PR #433 stays unmerged; this module stays
 * fenced and imported nowhere. Reopen only with Martin's decision plus
 * a live two-client verification — see
 * docs/realtime-replay-readiness.md ("Decision — 2026-12-28").
 *
 * Purpose: prove that a user who joins or reconnects to a conversation can
 * catch up on up to 100 missed Broadcast messages, using Supabase Realtime
 * Replay on the existing PRIVATE per-conversation Broadcast channel
 * (`chat:${convId}` in src/lib/realtime.ts — the channel that already carries
 * the `typing`, `live` and `five` events).
 *
 * How Replay works (Supabase docs, "Realtime Replay", GA 2026-12-11):
 *  - Sends opt into storage with `persist` on the send call:
 *    `channel.send({ type: "broadcast", event, payload, persist: true })`.
 *    `persist: true` keeps the message for the maximum retention (72 h);
 *    `persist: { ttl }` keeps it for `ttl` seconds. Sending with `persist`
 *    requires @supabase/supabase-js >= 2.119.0 — this repo installs exactly
 *    2.119.0 (package.json "^2.119.0", lockfile 2.119.0), so the floor is met
 *    with no headroom: do NOT downgrade supabase-js below 2.119.0.
 *  - A joining/reconnecting client asks for the backlog in the channel config:
 *    `config.broadcast.replay = { since: <epoch ms>, limit: <= 100 }`
 *    (25 by default, 100 max since the GA release).
 *  - Replayed messages arrive through the SAME `broadcast` handler as live
 *    ones, with `meta.replayed === true` on the binding payload, so handlers
 *    can suppress side effects (sounds, toasts) for backlog.
 *  - Replay and `persist` only work on PRIVATE channels (`private: true`),
 *    and the server checks the RLS policies on `realtime.messages` before it
 *    stores or replays a message. Nexus already has "app topics read/write"
 *    policies gated by `public.can_access_topic(topic)`; whether they cover
 *    the `persistence` extension in production is UNVERIFIED — see
 *    docs/realtime-replay-readiness.md before any rollout.
 *
 * Fencing: this module is imported by NOTHING in the app. The production
 * channel in realtime.ts is untouched and behaves exactly as before. The
 * master switch below is a compile-time `false`; even if this file were
 * merged by mistake, every entry point no-ops / falls back to today's
 * behaviour unless the switch is flipped in code.
 */

import type { RealtimeChannel } from "@supabase/supabase-js";

/** Master switch for the prototype. Keep `false` until a rollout is approved. */
export const REPLAY_PROTOTYPE_ENABLED = false;

/** Hard cap requested from the server on join/reconnect (GA maximum). */
export const REPLAY_LIMIT = 100;

/**
 * Default catch-up window for the prototyped path: the `chat:` channel's
 * events are ephemeral signals (typing / live-typing / high-fives), so the
 * prototype only asks for the last 15 minutes. A rollout for real chat
 * messages would instead pass the user's last-seen timestamp as `since`.
 */
export const REPLAY_WINDOW_MS = 15 * 60 * 1000;

/** Mirrors `RealtimeBroadcastPersist` in @supabase/realtime-js. */
export type BroadcastPersist = boolean | { ttl?: number };

/** Structural minimum of a RealtimeChannel this prototype needs to send. */
export interface BroadcastSender {
  send: (args: {
    type: "broadcast";
    event: string;
    payload?: unknown;
    persist?: BroadcastPersist;
  }) => Promise<unknown>;
}

/** Structural minimum of the Supabase client this prototype needs. */
export interface ChannelFactory {
  channel: (name: string, opts?: { config: Record<string, unknown> }) => RealtimeChannel;
}

/**
 * Channel config for the replay-enabled variant of the conversation channel:
 * same topic and privacy as production, plus the replay request capped at
 * REPLAY_LIMIT messages back to `since`.
 */
export function replayChannelConfig(since: number) {
  return {
    private: true,
    broadcast: {
      self: false,
      replay: { since, limit: REPLAY_LIMIT },
    },
  } as const;
}

/** `since` for a join/reconnect happening at `now` (ms epoch). */
export function replaySince(now: number, windowMs: number = REPLAY_WINDOW_MS): number {
  return Math.max(0, now - windowMs);
}

/**
 * Send a broadcast that the server stores for replay. This is the ONLY send
 * shape the prototype adds: identical to today's sends plus `persist`.
 * `persist: true` = maximum retention (72 h). Callers on the prototyped path
 * should pass a short `{ ttl }` for ephemeral events instead — see the
 * readiness report.
 */
export function sendPersisted(
  channel: BroadcastSender,
  event: string,
  payload: unknown,
  persist: BroadcastPersist = true,
): Promise<unknown> {
  return channel.send({ type: "broadcast", event, payload, persist });
}

/** True when a broadcast binding payload is a replayed (backlog) message. */
export function isReplayed(meta: unknown): boolean {
  return (
    typeof meta === "object" &&
    meta !== null &&
    (meta as { replayed?: unknown }).replayed === true
  );
}

export type ReplayedHandling = "apply" | "state-only" | "drop";

/**
 * Side-effect policy for replayed events on the prototyped path:
 *  - live (not replayed) events: "apply" — full handling, sounds and all.
 *  - replayed `five` (high-five): "drop" — replaying a minutes-old high-five
 *    must not re-fire fireworks, haptics or a toast.
 *  - replayed `typing` / `live`: "state-only" — they may refresh the
 *    typing/live state maps (which are keyed by user id, so applying them is
 *    idempotent and cannot duplicate messages), but must not trigger sounds,
 *    haptics or toasts.
 *  - any other replayed event: "state-only" — safe default.
 */
export function replayedHandling(event: string, replayed: boolean): ReplayedHandling {
  if (!replayed) return "apply";
  if (event === "five") return "drop";
  return "state-only";
}

export interface ReplayHandlers {
  /** Called for events that pass the side-effect policy. `replayed` is true for backlog. */
  onEvent: (event: string, payload: unknown, replayed: boolean) => void;
}

/**
 * Create the replay-enabled variant of the production `chat:${convId}`
 * channel. Mirrors the production channel's topic, privacy and event set;
 * the only differences are the `replay` request in the config and that
 * handlers are told which deliveries are backlog.
 *
 * Returns null while the prototype switch is off, so a caller can fall back
 * to the production channel — this function is not called anywhere yet.
 */
export function createReplayConversationChannel(
  client: ChannelFactory,
  convId: string,
  handlers: ReplayHandlers,
  now: number = Date.now(),
): RealtimeChannel | null {
  if (!REPLAY_PROTOTYPE_ENABLED) return null;
  const ch = client.channel(`chat:${convId}`, {
    config: replayChannelConfig(replaySince(now)),
  });
  for (const event of ["typing", "live", "five"] as const) {
    ch.on("broadcast", { event }, (binding: { payload: unknown; meta?: unknown }) => {
      const replayed = isReplayed(binding?.meta);
      if (replayedHandling(event, replayed) === "drop") return;
      handlers.onEvent(event, binding?.payload, replayed);
    });
  }
  return ch;
}
