import assert from "node:assert/strict";
import test from "node:test";
import { NEARBY_LADDER, rankPlaces, searchNearbyExpanding } from "./wumpNearbySearch.ts";
import type { NearbyPlace } from "./wumpNearby.ts";

const AT: [number, number] = [47.4979, 19.0402]; // Budapest centre

function place(id: string, lat: number, lng: number, name = id): NearbyPlace {
  return { id, name, kind: "Café", lat, lng, address: null, open: null, website: null };
}

// ~110 m north of AT, ~1.1 km north, ~6.7 km north, ~13 km north (1° lat ≈ 111 km)
const NEAR = place("near", 47.4989, 19.0402);
const MID = place("mid", 47.5079, 19.0402);
const FAR = place("far", 47.5579, 19.0402);
const EDGE = place("edge", 47.6149, 19.0402);

test("the ladder widens 1.2 → 5 → 15 km", () => {
  assert.deepEqual([...NEARBY_LADDER], [1200, 5000, 15000]);
});

test("rankPlaces dedupes, sorts nearest first and drops out-of-radius results", () => {
  const ranked = rankPlaces(AT, [FAR, NEAR, NEAR, MID], 5000);
  assert.deepEqual(
    ranked.map((p) => p.id),
    ["near", "mid"]
  );
  assert.ok(ranked[0].distanceM > 50 && ranked[0].distanceM < 200);
  assert.ok(ranked[1].distanceM > 900 && ranked[1].distanceM < 1300);
});

test("expanding search stops at the first rung with results and reports that radius", async () => {
  const calls: number[] = [];
  const res = await searchNearbyExpanding(AT, async (r) => {
    calls.push(r);
    return r === 1200 ? [] : [MID, NEAR];
  });
  assert.equal(res.status, "found");
  assert.deepEqual(calls, [1200, 5000]);
  if (res.status === "found") {
    assert.equal(res.radius, 5000);
    assert.deepEqual(
      res.places.map((p) => p.id),
      ["near", "mid"]
    );
  }
});

test("a place just outside a rung is not reported until the ladder reaches it", async () => {
  const res = await searchNearbyExpanding(AT, async () => [EDGE]);
  assert.equal(res.status, "found");
  if (res.status === "found") assert.equal(res.radius, 15000);
});

test("genuinely empty at every rung is 'empty' at the widest radius, not a failure", async () => {
  const res = await searchNearbyExpanding(AT, async () => []);
  assert.deepEqual(res, { status: "empty", radius: 15000 });
});

test("when every rung throws the outcome is 'failed' — never masquerades as empty", async () => {
  const res = await searchNearbyExpanding(AT, async () => {
    throw new Error("offline");
  });
  assert.deepEqual(res, { status: "failed", radius: 15000 });
});

test("a failed narrow rung does not poison a wider rung that answers", async () => {
  const res = await searchNearbyExpanding(AT, async (r) => {
    if (r === 1200) throw new Error("mirror busy");
    return r === 5000 ? [MID] : [];
  });
  assert.equal(res.status, "found");
  if (res.status === "found") assert.equal(res.radius, 5000);
});
