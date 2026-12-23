import assert from "node:assert/strict";
import test from "node:test";
import {
  appendTripPoint,
  autoStyleForHour,
  beaconActive,
  bearingDeg,
  checkinStreaks,
  cyberToMapStyle,
  effectiveCyberStyle,
  etaMinutes,
  formatArea,
  formatDuration,
  groupMidpoint,
  haversineMeters,
  loadCollections,
  loadCyberSettings,
  loadSnapshots,
  loadTrips,
  newBeacon,
  pathMeters,
  polygonAreaM2,
  radarBlips,
  saveCollections,
  saveCyberSettings,
  saveSnapshot,
  saveTrip,
  shareViewText,
  CYBER_SETTINGS_DEFAULTS,
  type Trip,
} from "./wumpCyber.ts";

// minimal localStorage + window shims for the persistence helpers
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
(globalThis as unknown as { window: unknown }).window = { dispatchEvent: () => true };
(globalThis as unknown as { CustomEvent: unknown }).CustomEvent = class {
  type: string;
  init?: unknown;
  constructor(type: string, init?: unknown) {
    this.type = type;
    this.init = init;
  }
};

test("haversine: Budapest to Vienna is ~214 km", () => {
  const d = haversineMeters(47.4979, 19.0402, 48.2082, 16.3738);
  assert.ok(d > 205_000 && d < 225_000, `got ${d}`);
  assert.equal(haversineMeters(47.5, 19.04, 47.5, 19.04), 0);
});

test("bearing: east is ~90, north is ~0", () => {
  assert.ok(Math.abs(bearingDeg(47.5, 19.0, 47.5, 19.1) - 90) < 3);
  assert.ok(Math.abs(bearingDeg(47.5, 19.0, 47.6, 19.0)) < 3);
  assert.ok(Math.abs(bearingDeg(47.5, 19.0, 47.4, 19.0) - 180) < 3);
});

test("path + polygon area", () => {
  const sq: [number, number][] = [
    [47.5, 19.04],
    [47.5, 19.05],
    [47.501, 19.05],
    [47.501, 19.04],
  ];
  assert.ok(pathMeters(sq.slice(0, 2)) > 700 && pathMeters(sq.slice(0, 2)) < 800);
  const area = polygonAreaM2(sq);
  assert.ok(area > 70_000 && area < 90_000, `area ${area}`);
  assert.equal(polygonAreaM2(sq.slice(0, 2)), 0);
  assert.match(formatArea(area), /ha|m²|km²/);
});

test("eta + midpoint + group midpoint", () => {
  assert.equal(etaMinutes(0), 0);
  assert.ok(etaMinutes(1000) >= 10 && etaMinutes(1000) <= 14); // walking
  assert.ok(etaMinutes(20_000) < etaMinutes(1000) * 4); // driving pace kicks in
  const mid = groupMidpoint([
    { lat: 47, lng: 19 },
    { lat: 48, lng: 20 },
  ]);
  assert.deepEqual(mid, { lat: 47.5, lng: 19.5 });
  assert.equal(groupMidpoint([]), null);
});

test("radar blips project friends around me and handle empty", () => {
  const empty = radarBlips({ lat: 47.5, lng: 19.04 }, []);
  assert.deepEqual(empty.blips, []);
  assert.equal(empty.rangeM, 1000);
  const { blips, rangeM } = radarBlips({ lat: 47.5, lng: 19.04 }, [
    { id: "a", lat: 47.51, lng: 19.04, live: true, label: "A" },
    { id: "b", lat: 47.5, lng: 19.05, live: false, label: "B" },
  ]);
  assert.equal(blips.length, 2);
  assert.ok(rangeM >= 1000);
  assert.ok(Math.abs(blips[0].x) < 0.05 && blips[0].y < 0); // north = up
  assert.ok(blips[1].x > 0.5 && Math.abs(blips[1].y) < 0.2); // east
});

test("trip recorder: spacing filter + persistence round-trip", () => {
  store.clear();
  let trip: Trip = { id: "t1", startedAt: 1000, endedAt: null, points: [], distanceM: 0 };
  trip = appendTripPoint(trip, 47.5, 19.04);
  trip = appendTripPoint(trip, 47.50001, 19.04001); // < 8 m — dropped
  assert.equal(trip.points.length, 1);
  trip = appendTripPoint(trip, 47.501, 19.04);
  assert.equal(trip.points.length, 2);
  assert.ok(trip.distanceM > 100);
  saveTrip({ ...trip, endedAt: 2000 });
  const trips = loadTrips();
  assert.equal(trips.length, 1);
  assert.equal(trips[0].id, "t1");
});

test("check-in streaks", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  const s = checkinStreaks(["2026-12-23", "2026-12-22", "2026-12-21", "2026-12-10", "2026-12-09"], now);
  assert.equal(s.current, 3);
  assert.equal(s.longest, 3);
  assert.equal(s.total, 5);
  assert.deepEqual(checkinStreaks([], now), { current: 0, longest: 0, total: 0 });
});

test("beacon ttl", () => {
  const b = newBeacon(47.5, 19.04, 1_000_000);
  assert.equal(b.expiresAt, 1_000_000 + 30 * 60 * 1000);
  assert.equal(beaconActive(b, 1_000_000 + 60_000), true);
  assert.equal(beaconActive(b, b.expiresAt + 1), false);
  assert.equal(beaconActive(null), false);
});

test("settings: defaults, round-trip, bad style sanitised", () => {
  store.clear();
  assert.deepEqual(loadCyberSettings(), CYBER_SETTINGS_DEFAULTS);
  saveCyberSettings({ ...CYBER_SETTINGS_DEFAULTS, style: "vice-sunset", sound: true });
  const loaded = loadCyberSettings();
  assert.equal(loaded.style, "vice-sunset");
  assert.equal(loaded.sound, true);
  store.set("nexus.wump.cyber.v1", JSON.stringify({ style: "bogus" }));
  assert.equal(loadCyberSettings().style, CYBER_SETTINGS_DEFAULTS.style);
});

test("auto style by hour + effective style", () => {
  assert.equal(autoStyleForHour(22), "neon-night");
  assert.equal(autoStyleForHour(3), "neon-night");
  assert.equal(autoStyleForHour(12), "vice-sunset");
  const s = { ...CYBER_SETTINGS_DEFAULTS, autoStyle: false, style: "satellite-neon" as const };
  assert.equal(effectiveCyberStyle(s, new Date("2026-12-23T23:00:00")), "satellite-neon");
  assert.equal(cyberToMapStyle("satellite-neon"), "hybrid");
  assert.equal(cyberToMapStyle("neon-night"), "dark");
  assert.equal(cyberToMapStyle("vice-sunset"), "dark");
  assert.equal(cyberToMapStyle("daylight"), "streets");
});

test("defaults: white Daylight map, no auto style, no scanlines (v1.65.2)", () => {
  assert.equal(CYBER_SETTINGS_DEFAULTS.style, "daylight");
  assert.equal(CYBER_SETTINGS_DEFAULTS.autoStyle, false);
  assert.equal(CYBER_SETTINGS_DEFAULTS.scanlines, false);
  // autoStyle off means the effective style is the picked one at any hour
  assert.equal(effectiveCyberStyle({ ...CYBER_SETTINGS_DEFAULTS }, new Date("2026-12-23T23:00:00")), "daylight");
  assert.equal(effectiveCyberStyle({ ...CYBER_SETTINGS_DEFAULTS }, new Date("2026-12-23T12:00:00")), "daylight");
});

test("settings migration: untouched v1.65.0 style defaults move to Daylight, explicit picks respected", () => {
  store.clear();
  // A record persisted by v1.65.0 when the user only toggled an unrelated
  // switch: style fields are still the old forced defaults.
  store.set(
    "nexus.wump.cyber.v1",
    JSON.stringify({ style: "neon-night", autoStyle: true, scanlines: true, radar: false, sound: true }),
  );
  const migrated = loadCyberSettings();
  assert.equal(migrated.style, "daylight");
  assert.equal(migrated.autoStyle, false);
  assert.equal(migrated.scanlines, false);
  assert.equal(migrated.radar, false); // unrelated user choices survive
  assert.equal(migrated.sound, true);

  store.clear();
  // Picking a style in v1.65.0 also turned autoStyle off — that record is an
  // explicit pick and must be respected.
  store.set(
    "nexus.wump.cyber.v1",
    JSON.stringify({ style: "neon-night", autoStyle: false, scanlines: true }),
  );
  const picked = loadCyberSettings();
  assert.equal(picked.style, "neon-night");
  assert.equal(picked.autoStyle, false);
  assert.equal(picked.scanlines, true);
});

test("collections + snapshots persistence handle empty state", () => {
  store.clear();
  assert.deepEqual(loadCollections(), []);
  assert.deepEqual(loadSnapshots(), []);
  saveCollections([{ id: "c1", name: "Faves", icon: "star", placeKeys: ["p1"] }]);
  assert.equal(loadCollections()[0].name, "Faves");
  const snaps = saveSnapshot({ id: "s1", name: "Home view", lat: 47.5, lng: 19.04, zoom: 15, savedAt: 1, places: [] });
  assert.equal(snaps.length, 1);
  assert.equal(loadSnapshots()[0].id, "s1");
});

test("share view text + duration format", () => {
  const t = shareViewText({ lat: 47.49791, lng: 19.04023, place: "Deák tér", live: true });
  assert.match(t, /pin=47\.49791,19\.04023/);
  assert.match(t, /Live now/);
  assert.equal(formatDuration(65_000), "1:05");
  assert.equal(formatDuration(3_725_000), "1:02:05");
});

/* ── v1.66.0 additions ── */
import {
  ACHIEVEMENT_MILESTONES,
  buildTimeline,
  crossedAchievements,
  monthKeyOf,
  nearestByMeters,
  placeBusyHint,
  wrappedStats,
} from "./wumpCyber.ts";
import { parseAvoid, orsAvoidFeatures, valhallaAvoidOptions } from "./wumpRoutePlan.ts";

test("nearestByMeters picks the smallest distance and survives empty lists", () => {
  assert.equal(nearestByMeters([]), null);
  const best = nearestByMeters([
    { meters: 900, tag: "far" },
    { meters: 120, tag: "near" },
    { meters: 450, tag: "mid" },
  ]);
  assert.equal(best?.tag, "near");
});

test("placeBusyHint reads my own check-in history only", () => {
  const mine = [
    { name: "A", lat: 47.5, lng: 19.05, created_at: "2026-12-20T10:15:00" },
    { name: "A", lat: 47.5005, lng: 19.0504, created_at: "2026-12-21T10:45:00" },
    { name: "B", lat: 48.2, lng: 20.1, created_at: "2026-12-21T18:00:00" },
  ];
  const hint = placeBusyHint(mine, 47.5, 19.05);
  assert.equal(hint?.visits, 2);
  assert.equal(hint?.peakHour, 10);
  assert.equal(placeBusyHint(mine, 40.0, 10.0), null);
  assert.equal(placeBusyHint([], 47.5, 19.05), null);
});

test("crossedAchievements reports only newly crossed milestones", () => {
  assert.deepEqual(ACHIEVEMENT_MILESTONES, [1, 5, 10, 25, 50]);
  assert.deepEqual(crossedAchievements(0.4, []), []);
  assert.deepEqual(crossedAchievements(6, []), [1, 5]);
  assert.deepEqual(crossedAchievements(6, [1, 5]), []);
  assert.deepEqual(crossedAchievements(52, [1, 5, 10]), [25, 50]);
});

test("wrappedStats aggregates a month of trips and check-ins", () => {
  const trips: Trip[] = [
    { id: "t1", startedAt: new Date("2026-12-03T10:00:00").getTime(), endedAt: new Date("2026-12-03T10:30:00").getTime(), points: [[47.5, 19.05]], distanceM: 1200 },
    { id: "t2", startedAt: new Date("2026-11-03T10:00:00").getTime(), endedAt: null, points: [], distanceM: 900 },
  ];
  const checkins = [
    { name: "Studio", lat: 47.5, lng: 19.05, created_at: "2026-12-05T12:00:00" },
    { name: "Studio", lat: 47.5, lng: 19.05, created_at: "2026-12-06T12:00:00" },
    { name: "Gym", lat: 47.6, lng: 19.1, created_at: "2026-12-06T18:00:00" },
    { name: "Old", lat: 47.6, lng: 19.1, created_at: "2026-11-06T18:00:00" },
  ];
  const s = wrappedStats(trips, checkins, "2026-12");
  assert.equal(s.trips, 1);
  assert.equal(s.tripDistanceM, 1200);
  assert.equal(s.checkins, 3);
  assert.equal(s.activeDays, 3); // Dec 3 (trip), Dec 5, Dec 6
  assert.equal(s.topPlace, "Studio");
  assert.equal(s.topPlaceCount, 2);
  assert.equal(monthKeyOf(new Date("2026-12-23T10:00:00")), "2026-12");
});

test("buildTimeline merges trips, check-ins and visits newest-first", () => {
  const entries = buildTimeline({
    trips: [{ id: "t1", startedAt: 1000, endedAt: 2000, points: [], distanceM: 500 }],
    checkins: [{ name: "Cafe", lat: 1, lng: 2, created_at: new Date(3000).toISOString() }],
    visits: [{ id: "v1", name: "Park", note: "", day: "", lat: 1, lng: 2, at: 500 }],
  });
  assert.deepEqual(entries.map((e) => e.kind), ["checkin", "trip", "visit"]);
});

test("route avoid helpers map to provider options", () => {
  assert.deepEqual(parseAvoid("tolls,highways"), ["tolls", "highways"]);
  assert.deepEqual(parseAvoid("bogus"), []);
  assert.deepEqual(parseAvoid(null), []);
  assert.deepEqual(orsAvoidFeatures(["tolls"]), ["tollways"]);
  assert.deepEqual(orsAvoidFeatures(["highways"]), ["highways"]);
  assert.deepEqual(valhallaAvoidOptions(["tolls", "highways"]), { use_tolls: 0, use_highways: 0 });
  assert.deepEqual(valhallaAvoidOptions([]), {});
});
