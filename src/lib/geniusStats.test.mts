import { test } from "node:test";
import assert from "node:assert/strict";
import { bumpPlays, bumpViews, emptyStats, sanitizeGeniusStats, toggleHeart } from "./geniusStats.ts";

test("bumps are pure and per-profile", () => {
  const m0 = {};
  const m1 = bumpViews(m0, "u1");
  assert.deepEqual(m0, {});
  assert.deepEqual(m1, { u1: { plays: 0, views: 1, hearts: 0, hearted: false } });
  const m2 = bumpPlays(bumpPlays(m1, "u1"), "u2");
  assert.equal(m2.u1.plays, 1);
  assert.equal(m2.u2.plays, 1);
  assert.equal(m2.u1.views, 1);
});

test("heart toggles on and off with the count", () => {
  const on = toggleHeart({}, "u1");
  assert.deepEqual(on.u1, { plays: 0, views: 0, hearts: 1, hearted: true });
  const off = toggleHeart(on, "u1");
  assert.deepEqual(off.u1, { plays: 0, views: 0, hearts: 0, hearted: false });
});

test("sanitize clamps junk and keeps hearted consistent", () => {
  const m = sanitizeGeniusStats({
    u1: { plays: 3.9, views: -2, hearts: 0, hearted: true },
    u2: { plays: "x", views: 5, hearts: 2, hearted: "yes" },
    u3: "junk",
    "": { plays: 1 },
  });
  assert.deepEqual(m.u1, { plays: 3, views: 0, hearts: 1, hearted: true });
  assert.deepEqual(m.u2, { plays: 0, views: 5, hearts: 2, hearted: false });
  assert.equal(m.u3, undefined);
  assert.deepEqual(sanitizeGeniusStats(null), {});
  assert.deepEqual(emptyStats(), { plays: 0, views: 0, hearts: 0, hearted: false });
});
