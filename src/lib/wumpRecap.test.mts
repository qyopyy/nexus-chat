import assert from "node:assert/strict";
import test from "node:test";
import { buildWeekRecap, recapCopy } from "./wumpRecap.ts";

// 2026-12-21 is a Monday.
const NOW = new Date(2026, 11, 21, 15, 0, 0);

test("recap counts only days inside the Monday-start week", () => {
  const r = buildWeekRecap(["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-25"], { now: NOW });
  assert.equal(r.weekStart, "2026-12-21");
  assert.equal(r.activeDays, 2);
  assert.equal(r.label, "Dec 21 – 27");
});

test("recap carries distance, places, and lifetime longest streak", () => {
  const r = buildWeekRecap(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-21"], { now: NOW, distanceM: 2450, places: 3 });
  assert.equal(r.distanceM, 2450);
  assert.equal(r.places, 3);
  assert.equal(r.longestStreak, 3);
  assert.equal(r.activeDays, 1);
  assert.match(recapCopy(r), /1 active day/);
  assert.match(recapCopy(r), /2.5 km walked/);
  assert.match(recapCopy(r), /3 places/);
});

test("recap clamps bad numbers and spans month ends in the label", () => {
  const r = buildWeekRecap([], { now: NOW, distanceM: -5, places: 2.7 });
  assert.equal(r.distanceM, 0);
  assert.equal(r.places, 3);
  assert.equal(recapCopy(buildWeekRecap([], { now: NOW })), "0 active days");
  const newYear = buildWeekRecap([], { now: new Date(2026, 11, 29, 12) });
  assert.equal(newYear.weekStart, "2026-12-28");
  assert.equal(newYear.label, "Dec 28 – Jan 3");
});
