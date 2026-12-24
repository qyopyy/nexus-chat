import { test } from "node:test";
import assert from "node:assert/strict";
import { openStatus } from "./wumpHours.ts";

// 2026-12-24 is a Thursday.
const thu = (h: number, m = 0) => new Date(2026, 11, 24, h, m);

test("24/7 is always open", () => {
  assert.deepEqual(openStatus("24/7", thu(3)), { open: true, label: "Open 24/7" });
});

test("weekday range: open mid-morning, closed after close", () => {
  assert.deepEqual(openStatus("Mo-Fr 08:00-22:00", thu(10)), { open: true, label: "Open now · closes 22:00" });
  assert.deepEqual(openStatus("Mo-Fr 08:00-22:00", thu(23)), { open: false, label: "Closed · opens 08:00 tomorrow" });
});

test("weekend closed: next opening names the weekday", () => {
  const sat = new Date(2026, 11, 26, 12); // Saturday
  assert.deepEqual(openStatus("Mo-Fr 08:00-22:00", sat), { open: false, label: "Closed · opens Mon 08:00" });
});

test("overnight range spills past midnight", () => {
  assert.deepEqual(openStatus("Mo-Su 18:00-02:00", thu(23)), { open: true, label: "Open now · closes 02:00" });
  assert.deepEqual(openStatus("Mo-Su 18:00-02:00", thu(1)), { open: true, label: "Open now · closes 02:00" });
  assert.deepEqual(openStatus("Mo-Su 18:00-02:00", thu(12)), { open: false, label: "Closed · opens 18:00" });
});

test("split day with a lunch break", () => {
  const s = "Mo-Fr 08:00-12:00,13:00-17:00";
  assert.equal(openStatus(s, thu(11))?.open, true);
  assert.deepEqual(openStatus(s, thu(12, 30)), { open: false, label: "Closed · opens 13:00" });
});

test("off day wins over a general rule", () => {
  const s = "Mo-Su 08:00-20:00; Th off";
  assert.deepEqual(openStatus(s, thu(10)), { open: false, label: "Closed · opens 08:00 tomorrow" });
});

test("fancy rules bail to null instead of guessing", () => {
  assert.equal(openStatus("Dec 25 off", thu(10)), null);
  assert.equal(openStatus("sunrise-sunset", thu(10)), null);
  assert.equal(openStatus("", thu(10)), null);
  assert.equal(openStatus(null, thu(10)), null);
  assert.equal(openStatus("whenever", thu(10)), null);
});
