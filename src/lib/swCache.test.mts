import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * Service-worker storage cache guard (nightly 2026-12-28): the SW may
 * cache ONLY public storage objects, must stay bounded, and must never
 * cache signed URLs or API traffic. The SW is a static file (no
 * imports), so this pins its source.
 */
const sw = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");

test("the SW caches only public storage object GETs", () => {
  assert.ok(sw.includes('"/storage/v1/object/public/"') || sw.includes("/storage/v1/object/public/"));
  assert.ok(sw.includes('req.method !== "GET"'), "non-GET requests pass through");
  assert.ok(!sw.includes("/object/sign/"), "signed URLs must never be cached");
  assert.ok(!sw.includes("/api/"), "API traffic must never be cached");
});

test("the storage cache is bounded and stale-while-revalidate", () => {
  assert.ok(sw.includes("IMG_CACHE_MAX"), "a cap constant exists");
  assert.ok(sw.includes("cache.delete"), "overflow entries are deleted");
  assert.ok(sw.includes("cache.match"), "cache is consulted before the network result returns");
});

test("push notifications use the current app icon, not the old controller glyph", () => {
  assert.ok(!sw.includes("/icon-512.png"), "icon-512.png is the retired game-controller glyph");
  assert.ok(sw.includes("/icon-1024.png"));
});
