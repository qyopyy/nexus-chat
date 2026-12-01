import assert from "node:assert/strict";
import test from "node:test";
import { addVisit } from "./wumpVisits.ts";

test("a visit can omit a spot, and a half-written coordinate is refused", () => {
  const named = addVisit([], { name: "Keleti", note: "met Ada", day: "2026-12-01", lat: null, lng: null }, 1);
  assert.equal(named.list[0]?.lat, null);
  const half = addVisit([], { name: "Keleti", note: "", day: "2026-12-01", lat: 47.5, lng: null }, 2);
  assert.equal(half.list.length, 0);
  const bad = addVisit([], { name: "Nowhere", note: "", day: "2026-12-01", lat: 120, lng: 10 }, 3);
  assert.match(bad.error ?? "", /not on the map/);
});
