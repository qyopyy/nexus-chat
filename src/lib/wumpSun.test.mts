import { test } from "node:test";
import assert from "node:assert/strict";
import { sunChipLabel, sunNextLabel, sunTimes } from "./wumpSun.ts";

// Budapest — known almanac values, asserted in UTC so the suite passes in
// any machine timezone (04:47 CEST = 02:47 UTC; 07:28 CET = 06:28 UTC).
const BP = { lat: 47.4979, lng: 19.0402 };
const utcMinutesOf = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();

test("Budapest summer solstice: early rise, late set", () => {
  const t = sunTimes(BP.lat, BP.lng, new Date(Date.UTC(2026, 5, 21, 12)));
  assert.equal(t.polar, null);
  assert.ok(t.sunrise && t.sunset);
  assert.ok(Math.abs(utcMinutesOf(t.sunrise!) - (2 * 60 + 47)) <= 8, `sunrise ${t.sunrise}`);
  assert.ok(Math.abs(utcMinutesOf(t.sunset!) - (18 * 60 + 44)) <= 8, `sunset ${t.sunset}`);
});

test("Budapest winter solstice: late rise, early set", () => {
  const t = sunTimes(BP.lat, BP.lng, new Date(Date.UTC(2026, 11, 21, 12)));
  assert.ok(t.sunrise && t.sunset);
  assert.ok(Math.abs(utcMinutesOf(t.sunrise!) - (6 * 60 + 28)) <= 8, `sunrise ${t.sunrise}`);
  assert.ok(Math.abs(utcMinutesOf(t.sunset!) - (14 * 60 + 55)) <= 8, `sunset ${t.sunset}`);
});

test("sunrise is before sunset on a normal day", () => {
  const t = sunTimes(BP.lat, BP.lng, new Date(Date.UTC(2026, 3, 15, 12)));
  assert.ok(t.sunrise! < t.sunset!);
});

test("polar day and polar night are reported, not faked", () => {
  const day = sunTimes(78.2, 15.6, new Date(Date.UTC(2026, 5, 21, 12))); // Svalbard in June
  assert.equal(day.polar, "day");
  assert.equal(day.sunrise, null);
  const night = sunTimes(78.2, 15.6, new Date(Date.UTC(2026, 11, 21, 12)));
  assert.equal(night.polar, "night");
  assert.match(sunChipLabel(night), /Polar night/);
});

test("invalid coordinates yield no times", () => {
  const t = sunTimes(999, 0);
  assert.equal(t.sunrise, null);
  assert.equal(t.polar, null);
});

test("chip + next labels read sensibly", () => {
  const t = sunTimes(BP.lat, BP.lng, new Date(Date.UTC(2026, 5, 21, 12)));
  assert.match(sunChipLabel(t), /^☀ .+ · 🌙 .+$/);
  assert.match(sunNextLabel(t, new Date(t.sunrise!.getTime() + 3_600_000)) ?? "", /Daylight until/);
  assert.match(sunNextLabel(t, new Date(t.sunset!.getTime() + 3_600_000)) ?? "", /tomorrow/);
});
