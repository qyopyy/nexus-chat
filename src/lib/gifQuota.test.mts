import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GIPHY_HOURLY_BUDGET,
  SEARCH_TTL_MS,
  TRENDING_TTL_MS,
  GifQuotaWindow,
  gifCacheKey,
  gifCacheTtlMs,
  gifCdnCacheControl,
  normalizeGifQuery,
} from "./gifQuota.ts";

test("cache keys normalize case, whitespace and offset", () => {
  assert.equal(normalizeGifQuery("  Funny   CATS "), "funny cats");
  assert.equal(normalizeGifQuery(null), "");
  assert.equal(gifCacheKey("Funny Cats", 0), "funny cats|0");
  assert.equal(gifCacheKey("funny cats", 24), "funny cats|24");
  assert.equal(gifCacheKey("", 0), "|0");
  assert.equal(gifCacheKey("x", -5), "x|0");
});

test("TTLs: trending 60 min, search 30 min, CDN header follows", () => {
  assert.equal(gifCacheTtlMs(""), TRENDING_TTL_MS);
  assert.equal(gifCacheTtlMs("   "), TRENDING_TTL_MS);
  assert.equal(gifCacheTtlMs("cats"), SEARCH_TTL_MS);
  assert.match(gifCdnCacheControl(""), /s-maxage=3600/);
  assert.match(gifCdnCacheControl("cats"), /s-maxage=1800/);
  assert.match(gifCdnCacheControl("cats"), /stale-while-revalidate/);
});

test("quota guard: fetch under the soft cap, cache-only at/above it", () => {
  const now = 1_700_000_000_000;
  const w = new GifQuotaWindow(100, 0.8, 3_600_000);
  for (let i = 0; i < 79; i++) w.record(now - i * 1000);
  assert.deepEqual(w.decide(now), { action: "fetch" });
  assert.equal(w.savingQuota(now), false);
  w.record(now);
  assert.equal(w.used(now), 80);
  assert.deepEqual(w.decide(now), { action: "cache-only", reason: "soft-cap" });
  assert.equal(w.savingQuota(now), true);
});

test("quota guard: hard cap at the full budget", () => {
  const now = 1_700_000_000_000;
  const w = new GifQuotaWindow(100, 1.5, 3_600_000); // soft cap above budget isolates the hard cap
  for (let i = 0; i < 100; i++) w.record(now - i * 100);
  assert.deepEqual(w.decide(now), { action: "cache-only", reason: "hard-cap" });
});

test("quota guard: old calls fall out of the rolling window", () => {
  const now = 1_700_000_000_000;
  const w = new GifQuotaWindow(100, 0.8, 3_600_000);
  for (let i = 0; i < 95; i++) w.record(now - 3_600_001 - i);
  assert.equal(w.used(now), 0);
  assert.deepEqual(w.decide(now), { action: "fetch" });
});

test("quota guard: a 429 backs off for the rest of the window", () => {
  const now = 1_700_000_000_000;
  const w = new GifQuotaWindow();
  assert.equal(GIPHY_HOURLY_BUDGET, 100);
  w.backOff(now);
  assert.deepEqual(w.decide(now + 60_000), { action: "cache-only", reason: "backoff" });
  assert.equal(w.savingQuota(now + 60_000), true);
  assert.deepEqual(w.decide(now + 3_600_001), { action: "fetch" });
});
