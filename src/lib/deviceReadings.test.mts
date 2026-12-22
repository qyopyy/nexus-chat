import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STALE_MS,
  ageLabel,
  airpodsFreshestAt,
  chargeEtaMinutes,
  drainRatePerHour,
  freshestReading,
  healthSnapshot,
  linkExpiresAt,
  linkLive,
  lowerBud,
  makeLinkCode,
  makeReading,
  mergeReading,
  parseBatteryServiceValue,
  parseLinkOffer,
  readingState,
  readingsForDevice,
  readingsToCsv,
  sparkPointsWindow,
  windowReadings,
  type AirpodsLink,
  type BatteryReading,
} from "./deviceReadings.ts";

const T = Date.parse("2026-12-22T12:00:00Z");
const rd = (deviceId: string, pct: number, at: number, charging = false): BatteryReading => ({ deviceId, pct, charging, at, source: "native" });

test("readings are per-device: another phone's reading never becomes this phone's current", () => {
  // The reported bug: an old iPhone11,8 record at 55% sat next to the current iPhone16,1.
  const rows = [rd("iphone11", 55, T - 2 * 24 * 3600_000), rd("iphone16", 88, T - 30_000)];
  assert.equal(freshestReading(rows, "iphone16")?.pct, 88);
  assert.equal(freshestReading(rows, "iphone11")?.pct, 55);
  assert.equal(freshestReading(rows, "unknown"), null);
  assert.deepEqual(readingsForDevice(rows, "iphone16").map((r) => r.pct), [88]);
});

test("staleness: >10 min old is stale, and age labels are honest", () => {
  const fresh = rd("a", 88, T - 30_000);
  const old = rd("a", 55, T - STALE_MS - 1);
  assert.equal(readingState(fresh, T), "fresh");
  assert.equal(readingState(rd("a", 80, T - 5 * 60_000), T), "aging");
  assert.equal(readingState(old, T), "stale");
  assert.equal(readingState(null, T), "none");
  assert.equal(ageLabel(T - 12_000, T), "12s ago");
  assert.equal(ageLabel(T - 2 * 24 * 3600_000, T), "2 d ago");
  assert.equal(ageLabel(null, T), "never");
});

test("merge keeps timestamp order: a late, older reading never displaces the newest", () => {
  let h: BatteryReading[] = [];
  h = mergeReading(h, rd("a", 88, T), T);
  h = mergeReading(h, rd("a", 55, T - 3600_000), T); // stale value arrives late
  assert.equal(freshestReading(h, "a")?.pct, 88);
  h = mergeReading(h, rd("a", 87, T), T); // same timestamp: incoming wins (dedupe)
  assert.equal(h.length, 2);
  assert.equal(freshestReading(h, "a")?.pct, 87);
});

test("makeReading refuses missing/invalid percents instead of inventing one", () => {
  assert.equal(makeReading("a", null, false, T, "web"), null);
  assert.equal(makeReading("a", Number.NaN, false, T, "web"), null);
  assert.equal(makeReading("", 50, false, T, "web"), null);
  assert.equal(makeReading("a", 140, false, T, "web")?.pct, 100);
});

test("drain rate and charge ETA come only from real stretches", () => {
  const drain = [rd("a", 90, T - 2 * 3600_000), rd("a", 80, T - 3600_000), rd("a", 70, T)];
  assert.equal(drainRatePerHour(drain), 10);
  assert.equal(drainRatePerHour([rd("a", 90, T - 60_000), rd("a", 89, T)]), null); // too short
  assert.equal(drainRatePerHour([rd("a", 90, T - 3600_000, true), rd("a", 80, T)]), null); // charging break
  const charging = [rd("a", 50, T - 3600_000, true), rd("a", 75, T, true)];
  assert.equal(chargeEtaMinutes(charging), 60); // +25%/h → 25% left = 60 min
  assert.equal(chargeEtaMinutes(charging, 1800), 30); // OS estimate wins when present
  assert.equal(chargeEtaMinutes(drain), null);
});

test("health snapshot is computed from readings only", () => {
  const rows = [rd("a", 100, T - 48 * 3600_000), rd("a", 40, T - 24 * 3600_000), rd("a", 90, T - 12 * 3600_000, true), rd("a", 85, T)];
  const s = healthSnapshot(rows);
  assert.equal(s.samples, 4);
  assert.equal(s.totalDropPct, 60); // 100→40 only: the 90→85 step spans a charge→discharge switch and is not counted either way
  assert.equal(s.totalChargePct, 50); // 40→90 while charging
  assert.equal(s.estCycles, 0.6); // (60+50)/200 = 0.55 → 0.6
  assert.equal(s.lowest, 40);
  assert.equal(s.highest, 100);
  assert.equal(healthSnapshot([]).samples, 0);
});

test("windows, sparkline and CSV use the same readings", () => {
  const rows = [rd("a", 90, T - 30 * 3600_000), rd("a", 80, T - 2 * 3600_000), rd("a", 70, T)];
  assert.equal(windowReadings(rows, 24, T).length, 2);
  assert.equal(windowReadings(rows, 24 * 7, T).length, 3);
  assert.ok(sparkPointsWindow(rows, 24, T).length > 0);
  assert.equal(sparkPointsWindow([rd("a", 70, T)], 24, T), "");
  const csv = readingsToCsv(rows);
  assert.ok(csv.startsWith("time_iso,percent,charging,source"));
  assert.ok(csv.includes(",70,"));
});

test("airpods parts: lower bud and freshest timestamp", () => {
  const b = {
    l: { pct: 62, at: T - 1000, source: "nexus-link" as const },
    r: { pct: 41, at: T - 2000, source: "nexus-link" as const },
    c: { pct: null, at: null, source: null },
  };
  assert.equal(lowerBud(b), 41);
  assert.equal(airpodsFreshestAt(b), T - 1000);
  assert.equal(lowerBud({ l: { pct: null, at: null, source: null }, r: { pct: null, at: null, source: null }, c: { pct: 90, at: T, source: "manual" } }), null);
});

test("bluetooth battery service value is a single uint8 percent", () => {
  assert.equal(parseBatteryServiceValue(new DataView(new Uint8Array([88]).buffer)), 88);
  assert.equal(parseBatteryServiceValue(new DataView(new Uint8Array([250]).buffer)), null);
  assert.equal(parseBatteryServiceValue(new DataView(new ArrayBuffer(0))), null);
});

test("nexus link codes: format, clamped expiry, live check, offer round-trip", () => {
  assert.equal(makeLinkCode(() => 0), "AAAAAA");
  assert.match(makeLinkCode(), /^[A-Z0-9]{6}$/);
  assert.equal(linkExpiresAt(T, 999), T + 24 * 3600_000); // clamped to a choice
  assert.equal(linkExpiresAt(T, 72), T + 72 * 3600_000);
  const link: AirpodsLink = { itemId: "item1", code: "ABC234", phoneDeviceId: null, createdAt: T, expiresAt: T + 3600_000, revoked: false };
  assert.equal(linkLive(link, T), true);
  assert.equal(linkLive({ ...link, revoked: true }, T), false);
  assert.equal(linkLive(link, T + 3600_000), false);
  const offer = parseLinkOffer(`nexus://airpods-link?code=ABC234&item=item1&exp=${Math.round((T + 3600_000) / 1000)}`, T);
  assert.deepEqual(offer, { code: "ABC234", itemId: "item1", expiresAt: T + 3600_000 });
  assert.equal(parseLinkOffer(`nexus://airpods-link?code=ABC234&item=item1&exp=${Math.round((T - 1000) / 1000)}`, T), null); // expired
  assert.equal(parseLinkOffer("https://example.com", T), null);
});
