import test from "node:test";
import assert from "node:assert/strict";
import {
  MAP_FEATURES,
  balancePoint,
  bearingDeg,
  cardinal,
  clusterPins,
  daylightWindow,
  detourOk,
  disambiguate,
  evReach,
  gridCode,
  hillNote,
  homeEtaMinutes,
  leaveBy,
  meetSentence,
  metersBetween,
  missLastRide,
  motorwayLines,
  nightService,
  noteKey,
  paceFromWalk,
  parseGrid,
  rainHold,
  sameBlock,
  scenicCap,
  stepFreeNote,
  sunPosition,
  walkInstead,
  walkMinutes,
  zoneClock,
} from "./mapStudio.ts";

test("the map desk lists 25 distinct tools", () => {
  assert.equal(MAP_FEATURES.length, 25);
  assert.equal(new Set(MAP_FEATURES.map((row) => row.id)).size, 25);
});

test("grid codes round-trip and notes stay on that cell", () => {
  const code = gridCode(47.497, 19.04);
  const back = parseGrid(code);
  assert.ok(back);
  assert.ok(Math.abs(back.lat - 47.497) < 0.01);
  assert.ok(Math.abs(back.lng - 19.04) < 0.01);
  assert.equal(parseGrid("nope"), null);
  assert.match(noteKey(47.497, 19.04), /^nexus\.mapNote\./);
});

test("pace, bearings, sun, and meeting math", () => {
  const here = { lat: 47.5, lng: 19.04 };
  const there = { lat: 47.51, lng: 19.05 };
  assert.ok(metersBetween(here, there) > 1000);
  assert.equal(walkMinutes(1300, 1.3), 17);
  assert.equal(cardinal(bearingDeg(here, there)), "NE");
  const leave = leaveBy(Date.parse("2026-06-01T18:00:00Z"), 20, 10);
  assert.equal(leave, Date.parse("2026-06-01T17:30:00Z"));
  const summer = sunPosition(47.5, 19, new Date("2026-06-21T10:00:00Z"));
  assert.ok(summer.elevation > 40);
  const winter = daylightWindow(47.5, new Date("2026-12-21T12:00:00Z"));
  const june = daylightWindow(47.5, new Date("2026-06-21T12:00:00Z"));
  assert.ok(june.setMin && winter.setMin && june.setMin > winter.setMin);
  const mid = balancePoint([
    { lat: 0, lng: 0 },
    { lat: 0, lng: 2 },
    { lat: 2, lng: 1 },
  ]);
  assert.ok(mid && mid.lat > 0 && mid.lat < 2);
});

test("the rest of the desk", () => {
  const pins = [
    { id: "a", lat: 47.5, lng: 19.04 },
    { id: "b", lat: 47.5004, lng: 19.0402 },
    { id: "c", lat: 48.1, lng: 19.5 },
  ];
  assert.equal(clusterPins(pins, 200).length, 2);
  assert.equal(disambiguate([{ name: "Park", area: "Buda" }, { name: "Park", area: "Pest" }])[0].label, "Park · Buda");
  assert.equal(walkInstead(12, 8), true);
  assert.equal(nightService(1), true);
  assert.equal(nightService(12), false);
  assert.equal(missLastRide(1_000, 1_000 + 5 * 60_000, 10), true);
  assert.deepEqual(motorwayLines(["Continue", "Join the M1 motorway"]), ["Join the M1 motorway"]);
  assert.equal(detourOk(20, 5, 8), true);
  assert.equal(evReach(10, 160, 2000), true);
  assert.equal(evReach(20, 160, 2000), false);
  assert.equal(zoneClock(Date.parse("2026-06-01T12:00:00Z"), 120), "14:00");
  assert.match(meetSentence("Chain Bridge", "ABC-DEFG", 12), /Chain Bridge/);
  assert.match(hillNote(100, 140), /Climb/);
  assert.equal(rainHold(0.5, 0.4), true);
  assert.equal(paceFromWalk(130, 100), 1.3);
  assert.equal(scenicCap(40, 25), 50);
  assert.match(stepFreeNote(2), /2 stair/);
  assert.equal(sameBlock({ lat: 1, lng: 1 }, { lat: 1.0001, lng: 1 }), true);
  assert.equal(homeEtaMinutes(780, 1.3), 10);
  assert.equal(homeEtaMinutes(780, 0), null);
});
