/**
 * GIPHY quota economy (1.48.0) — pure logic shared by the /api/gifs route
 * and its tests.
 *
 * The connected GIPHY plan allows only 100 provider calls per HOUR for the
 * whole service (every Nexus user shares that budget), so provider calls
 * are treated as precious:
 *  - trending is cached server-side for 60 minutes,
 *  - each search (normalized query + offset) is cached for 30 minutes,
 *  - once the rolling-hour budget passes 80% the route serves cache /
 *    starter pack only and flags `savingQuota`,
 *  - a provider 429 parks provider calls until the window resets.
 *
 * Worst case with a cold cache: ≤100 provider calls/hour by construction
 * (the guard stops at the hard budget), and in practice far fewer —
 * trending costs ≤1 call/hour and repeat searches cost 0.
 */

export const GIPHY_HOURLY_BUDGET = 100;
/** Serve cache-only once usage passes this fraction of the budget. */
export const GIPHY_SOFT_FRACTION = 0.8;
export const GIPHY_WINDOW_MS = 60 * 60_000;
export const TRENDING_TTL_MS = 60 * 60_000;
export const SEARCH_TTL_MS = 30 * 60_000;
export const GIF_PAGE_SIZE = 24;

/** Normalized cache key for a GIF query: trimmed, lowercased, single-spaced. */
export function normalizeGifQuery(q: string | null | undefined): string {
  return (q ?? "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80);
}

/** Cache key for one page of results. Trending is the empty query at offset 0. */
export function gifCacheKey(query: string | null | undefined, offset = 0): string {
  const q = normalizeGifQuery(query);
  const off = Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  return `${q}|${off}`;
}

/** How long a cached page stays fresh: trending 60 min, searches 30 min. */
export function gifCacheTtlMs(query: string | null | undefined): number {
  return normalizeGifQuery(query) === "" ? TRENDING_TTL_MS : SEARCH_TTL_MS;
}

/** CDN cache header for a route response: edge absorbs repeats, SWR on top. */
export function gifCdnCacheControl(query: string | null | undefined): string {
  const ttl = Math.floor(gifCacheTtlMs(query) / 1000);
  return `public, max-age=60, s-maxage=${ttl}, stale-while-revalidate=${ttl}`;
}

export type QuotaDecision =
  | { action: "fetch" }
  | { action: "cache-only"; reason: "soft-cap" | "hard-cap" | "backoff" };

/**
 * Rolling-window provider-call budget. `calls` are the timestamps (ms) of
 * provider calls already made; `backoffUntil` parks calls after a 429.
 * Pure — the route keeps the timestamps in module state and passes them in.
 */
export class GifQuotaWindow {
  calls: number[] = [];
  backoffUntil = 0;
  readonly budget: number;
  readonly softFraction: number;
  readonly windowMs: number;

  constructor(budget = GIPHY_HOURLY_BUDGET, softFraction = GIPHY_SOFT_FRACTION, windowMs = GIPHY_WINDOW_MS) {
    this.budget = budget;
    this.softFraction = softFraction;
    this.windowMs = windowMs;
  }

  /** Calls still inside the rolling window at `now`. */
  used(now: number): number {
    const floor = now - this.windowMs;
    this.calls = this.calls.filter((t) => t > floor);
    return this.calls.length;
  }

  /** Fraction of the hourly budget used (0..1+). */
  fraction(now: number): number {
    return this.budget > 0 ? this.used(now) / this.budget : 1;
  }

  /** True once usage passes the soft cap — the route serves cache only. */
  savingQuota(now: number): boolean {
    return this.fraction(now) >= this.softFraction || now < this.backoffUntil;
  }

  /** May the route spend one provider call right now? */
  decide(now: number): QuotaDecision {
    if (now < this.backoffUntil) return { action: "cache-only", reason: "backoff" };
    const used = this.used(now);
    if (used >= this.budget) return { action: "cache-only", reason: "hard-cap" };
    if (used >= Math.floor(this.budget * this.softFraction)) return { action: "cache-only", reason: "soft-cap" };
    return { action: "fetch" };
  }

  /** Record one spent provider call. */
  record(now: number): void {
    this.calls.push(now);
  }

  /** Provider said 429: park calls until the current window has drained. */
  backOff(now: number): void {
    this.backoffUntil = now + this.windowMs;
  }
}
