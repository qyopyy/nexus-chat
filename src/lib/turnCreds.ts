/**
 * Ephemeral TURN credentials (nightly 2026-12-28).
 *
 * The durable fix for the long-lived TURN credential that used to ship
 * to every client under NEXT_PUBLIC_TURN_CREDENTIAL: coturn's
 * `use_auth_secret` scheme, where the *server* mints short-lived
 * credentials — username is the expiry timestamp, credential is
 * base64(HMAC-SHA1(secret, username)). The secret stays server-only
 * (TURN_SECRET in Vercel + the same secret in coturn's config).
 *
 * This module holds the pure pieces: minting (server route) and the
 * client-side cache that call.ts / live.ts read synchronously when
 * building ICE servers. Until Martin sets TURN_SECRET, the route
 * answers { configured: false } and callers fall back to today's
 * static configuration — nothing about calls changes tonight except
 * that the app is ready.
 *
 * The minting core is pure (key + username in, credential out) and is
 * unit-tested against node:crypto; the route wraps it with WebCrypto
 * for the edge/node runtime.
 */

/** How long a minted credential stays valid (coturn checks the username expiry). */
export const TURN_TTL_SECONDS = 3600;

/** coturn username for a credential expiring at `expiresAtSec` (unix seconds), optionally user-tagged. */
export function turnUsername(expiresAtSec: number, tag?: string): string {
  const base = String(Math.floor(expiresAtSec));
  return tag ? `${base}:${tag}` : base;
}

/** Expiry (unix seconds) for a credential minted at `nowMs` with the standard TTL. */
export function turnExpiry(nowMs: number, ttlSeconds = TURN_TTL_SECONDS): number {
  return Math.floor(nowMs / 1000) + ttlSeconds;
}

export type EphemeralTurn = {
  urls: string[];
  username: string;
  credential: string;
  /** Epoch ms when this credential stops being accepted. */
  expiresAtMs: number;
};

/** Parse the /api/turn-credentials answer; null when it isn't a usable credential set. */
export function parseTurnAnswer(json: unknown, now = Date.now()): EphemeralTurn | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { configured?: unknown; urls?: unknown; username?: unknown; credential?: unknown; ttlSeconds?: unknown };
  if (o.configured !== true) return null;
  const urls = Array.isArray(o.urls) ? o.urls.filter((u): u is string => typeof u === "string" && u.length > 0) : [];
  if (!urls.length || typeof o.username !== "string" || !o.username || typeof o.credential !== "string" || !o.credential) return null;
  const ttl = typeof o.ttlSeconds === "number" && o.ttlSeconds > 60 ? o.ttlSeconds : TURN_TTL_SECONDS;
  // The username carries the expiry (unix seconds) in coturn's scheme.
  const expSec = Number.parseInt(o.username.split(":")[0], 10);
  const expiresAtMs = Number.isFinite(expSec) && expSec > 0 ? expSec * 1000 : now + ttl * 1000;
  if (expiresAtMs <= now) return null;
  return { urls, username: o.username, credential: o.credential, expiresAtMs };
}

/** True while the cached credential is fresh enough to hand to a new peer connection. */
export function turnFresh(turn: EphemeralTurn | null, now = Date.now()): boolean {
  if (!turn) return false;
  // Never start a call on a credential in its last minutes: keep a
  // safety margin so a long call doesn't outlive its relay login.
  const remaining = turn.expiresAtMs - now;
  return remaining > 5 * 60_000;
}

/* ── Client cache (browser) ─────────────────────────────────────────── */

let cached: EphemeralTurn | null = null;
let priming: Promise<void> | null = null;

/** The cached ephemeral credential, when one is fresh. Synchronous — safe inside iceServers(). */
export function ephemeralTurnSync(now = Date.now()): EphemeralTurn | null {
  return turnFresh(cached, now) ? cached : null;
}

/**
 * Fetch fresh credentials from /api/turn-credentials (once per
 * half-life; concurrent callers share the flight). Never throws: an
 * unconfigured server simply leaves the cache empty and callers use
 * the static fallback.
 */
export function primeTurnCredentials(now = Date.now()): Promise<void> {
  if (ephemeralTurnSync(now)) return Promise.resolve();
  if (priming) return priming;
  priming = (async () => {
    try {
      const r = await fetch("/api/turn-credentials", { headers: { accept: "application/json" } });
      if (r.ok) {
        const turn = parseTurnAnswer((await r.json().catch(() => null)) as unknown, now);
        if (turn) cached = turn;
      }
    } catch {
      /* offline or unconfigured: static fallback stays in charge */
    } finally {
      priming = null;
    }
  })();
  return priming;
}

/** Test hook: drop the cached credential. */
export function resetTurnCache(): void {
  cached = null;
  priming = null;
}
