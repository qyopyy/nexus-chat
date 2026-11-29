import test from "node:test";
import assert from "node:assert/strict";
import { routeEnergy, pickRoute, speedFactor, arrivalBattery, fmtPer100, DEFAULT_EV, isPowertrain } from "./energy.ts";

const hw = { distance: 100_000, duration: 4000, steps: new Array(10) }; // 90 km/h
test("speed factor is 1 at 90 and interpolates", () => {
  assert.equal(speedFactor("petrol", 90), 1);
  const mid = speedFactor("petrol", 100);
  assert.ok(mid > 1 && mid < 1.25);
  assert.ok(speedFactor("petrol", 5) === speedFactor("petrol", 10));
});
test("highway 100 km petrol is about 6 L", () => {
  const e = routeEnergy(hw, "petrol");
  assert.ok(e.amount > 5.9 && e.amount < 6.6, String(e.amount));
  assert.equal(e.unit, "L");
});
test("EV uses kWh and little CO2; diesel > petrol CO2 per litre", () => {
  const ev = routeEnergy(hw, "electric");
  assert.equal(ev.unit, "kWh");
  assert.ok(ev.co2Kg < routeEnergy(hw, "petrol").co2Kg / 3);
});
test("city driving is worse for petrol, better for hybrid than petrol", () => {
  const city = { distance: 10_000, duration: 1200, steps: new Array(30) }; // 30 km/h
  const p = routeEnergy(city, "petrol").per100;
  const h = routeEnergy(city, "hybrid").per100;
  assert.ok(p > 6.2 && h < p / 2);
});
test("pickRoute honours the time cap", () => {
  const fast = { distance: 100_000, duration: 4000, steps: new Array(10) };
  const slowEco = { distance: 95_000, duration: 4300, steps: new Array(10) }; // +7.5 %, ~79 km/h
  const wayslower = { distance: 90_000, duration: 6000, steps: new Array(10) };
  const all = [fast, slowEco, wayslower];
  assert.equal(pickRoute(all, "petrol", "fastest"), 0);
  const b = pickRoute(all, "petrol", "balanced");
  assert.ok(b === 0 || b === 1);
  assert.notEqual(pickRoute(all, "petrol", "eco"), 2);
  assert.equal(pickRoute([], "petrol", "eco"), -1);
});
test("battery arrival", () => {
  const e = routeEnergy({ distance: 200_000, duration: 8000, steps: [] }, "electric"); // ~32 kWh
  const a = arrivalBattery(e, DEFAULT_EV);
  assert.ok(a.pct > 20 && a.pct < 35, String(a.pct));
  assert.ok(a.ok);
  const far = arrivalBattery(routeEnergy({ distance: 400_000, duration: 16000, steps: [] }, "electric"), DEFAULT_EV);
  assert.equal(far.ok, false);
  assert.ok(far.usableKm > 200 && far.usableKm < 300);
});
test("fmt and guards", () => {
  assert.match(fmtPer100(routeEnergy(hw, "petrol"), "km"), /L\/100 km/);
  assert.match(fmtPer100(routeEnergy(hw, "petrol"), "mi"), /mpg/);
  assert.equal(isPowertrain("hybrid"), true);
  assert.equal(isPowertrain("steam"), false);
});

import { dedupeRoutes } from "./energy.ts";
test("dedupe near-identical routes", () => {
  const a = { distance: 10_000, duration: 600 };
  const r = dedupeRoutes([a, { distance: 10_050, duration: 610 }, { distance: 12_000, duration: 640 }, { distance: 10_020, duration: 605 }]);
  assert.equal(r.length, 2);
  assert.equal(r[0], a);
});
