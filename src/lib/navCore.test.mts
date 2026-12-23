import assert from "node:assert/strict";
import test from "node:test";
import {
  ARRIVE_WITHIN_M,
  OFF_ROUTE_M,
  OFF_ROUTE_SUSTAIN_MS,
  buildPath,
  hasArrived,
  offRouteDue,
  offRouteSince,
  remaining,
  routeProgress,
  stepStarts,
  upcoming,
} from "./navCore.ts";
import { orsProfile, osrmProfile, osrmUrl, valhallaCosting } from "./wumpRoutePlan.ts";
import { cleanRecentRoutes, pushRecentRoute, type RecentRouteEntry } from "./wumpRecentRoutes.ts";

/* ---------- travel-mode → provider profile mapping (v1.67.0) ---------- */

test("every mode maps to its own routing profile — drive is never foot", () => {
  assert.equal(osrmProfile("drive"), "driving");
  assert.equal(osrmProfile("walk"), "foot");
  assert.equal(osrmProfile("bike"), "bike");
  assert.equal(orsProfile("drive"), "driving-car");
  assert.equal(orsProfile("walk"), "foot-walking");
  assert.equal(orsProfile("bike"), "cycling-regular");
  assert.equal(valhallaCosting("drive"), "auto");
  assert.equal(valhallaCosting("walk"), "pedestrian");
  assert.equal(valhallaCosting("bike"), "bicycle");
});

test("the OSRM URL follows the mode: car router for drive, foot router for walk", () => {
  const stops: [number, number][] = [
    [47.17, 18.95],
    [47.16, 18.94],
  ];
  assert.match(osrmUrl("drive", stops), /^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\//);
  assert.match(osrmUrl("walk", stops), /routed-foot/);
  assert.match(osrmUrl("bike", stops), /routed-bike/);
});

/* ---------- sustained off-route detection ---------- */

test("a single stray fix off the line does not count as a reroute", () => {
  const t0 = 1_000_000;
  let since = offRouteSince(null, OFF_ROUTE_M.drive + 40, OFF_ROUTE_M.drive, t0);
  assert.equal(since, t0);
  // back on the line 2 s later — clock resets, nothing is due
  since = offRouteSince(since, 5, OFF_ROUTE_M.drive, t0 + 2_000);
  assert.equal(since, null);
  assert.equal(offRouteDue(since, t0 + 60_000), false);
});

test("staying off the line past the sustain window is due a reroute", () => {
  const t0 = 5_000;
  let since = offRouteSince(null, 120, OFF_ROUTE_M.drive, t0);
  since = offRouteSince(since, 130, OFF_ROUTE_M.drive, t0 + 4_000);
  assert.equal(offRouteDue(since, t0 + OFF_ROUTE_SUSTAIN_MS - 1), false);
  assert.equal(offRouteDue(since, t0 + OFF_ROUTE_SUSTAIN_MS), true);
});

test("off-route limits are per-mode and walking is the tightest", () => {
  assert.ok(OFF_ROUTE_M.walk < OFF_ROUTE_M.bike);
  assert.ok(OFF_ROUTE_M.bike < OFF_ROUTE_M.drive);
});

/* ---------- step advancement ---------- */

const steps = [
  { text: "Head out on Main Street", distance: 300 },
  { text: "Turn left onto Oak Avenue", distance: 500 },
  { text: "Arrive at your destination", distance: 200 },
];

test("the guide advances to the next maneuver as you travel", () => {
  const path = buildPath([
    [47.0, 19.0],
    [47.01, 19.01],
    [47.02, 19.02],
  ]);
  const starts = stepStarts(steps, path.total);
  const atStart = upcoming(steps, starts, 0, path.total);
  assert.equal(atStart.index, 0);
  // partway along the first leg: the second maneuver is next
  const midway = upcoming(steps, starts, 500, path.total);
  assert.equal(midway.index, 1);
  assert.match(midway.text, /Oak Avenue/);
  // near the end the arrival step is the instruction
  const nearEnd = upcoming(steps, starts, path.total - 40, path.total);
  assert.equal(nearEnd.index, 2);
  assert.equal(nearEnd.arrive, true);
});

test("remaining shrinks with progress and never goes negative", () => {
  assert.deepEqual(remaining(1000, 600, 250), { meters: 750, seconds: 450 });
  assert.deepEqual(remaining(1000, 600, 1400), { meters: 0, seconds: 0 });
  assert.equal(routeProgress(250, 1000), 0.25);
  assert.equal(routeProgress(0, 0), 0);
  assert.equal(routeProgress(2000, 1000), 1);
});

/* ---------- arrival ---------- */

test("arrival needs real travel, then a short remainder", () => {
  assert.equal(hasArrived(0, 0), false); // route that starts at the door
  assert.equal(hasArrived(ARRIVE_WITHIN_M + 5, 500), false);
  assert.equal(hasArrived(ARRIVE_WITHIN_M, 500), true);
  assert.equal(hasArrived(4, 20_000), true);
});

/* ---------- recent routes store ---------- */

const entry = (to: [number, number], mode: "walk" | "bike" | "drive", at: number): RecentRouteEntry => ({
  fromName: "Current location",
  toName: "Somewhere",
  from: [47.17, 18.95],
  to,
  mode,
  at,
});

test("recent routes dedupe by destination + mode and cap at five", () => {
  let list: RecentRouteEntry[] = [];
  list = pushRecentRoute(list, entry([47.1, 19.0], "drive", 1));
  list = pushRecentRoute(list, entry([47.2, 19.0], "drive", 2));
  list = pushRecentRoute(list, entry([47.1, 19.0], "drive", 3)); // same place again → moves to front, no dupe
  assert.equal(list.length, 2);
  assert.equal(list[0]?.at, 3);
  list = pushRecentRoute(list, entry([47.1, 19.0], "walk", 4)); // same place, other mode → separate entry
  assert.equal(list.length, 3);
  for (let i = 0; i < 5; i++) list = pushRecentRoute(list, entry([47.3 + i, 19.0], "drive", 10 + i));
  assert.equal(list.length, 5);
});

test("stored recent routes are validated before use", () => {
  const cleaned = cleanRecentRoutes([
    entry([47.1, 19.0], "drive", 1),
    { toName: "Broken", from: ["x", 1], to: [47, 19], mode: "drive", at: 2 },
    { toName: "NoMode", fromName: "Here", from: [47, 19], to: [47.5, 19.5], at: 3 },
    "junk",
    null,
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[1]?.mode, "drive"); // unknown mode falls back to drive, never walk
  assert.deepEqual(cleanRecentRoutes("nope"), []);
});
