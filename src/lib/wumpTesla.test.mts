import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blankTelemetry, type TeslaVehicle } from "./teslaFleet.ts";
import {
  TESLA_IPA_HOSTS,
  batteryBand,
  carMotion,
  carStatusLine,
  comfortLine,
  headingDegrees,
  lowBatteryMessage,
  pathMeters,
  pinCaption,
  rangeRingMeters,
  tripFitMessage,
  tripFitsRange,
  arrivalCharge,
  arrivalMessage,
  chargerRadiusMeters,
  driveSummary,
  startDriveLog,
  stepDriveLog,
} from "./wumpTesla.ts";

function car(partial: Partial<TeslaVehicle>): TeslaVehicle {
  return { id: "1", name: "Red", state: "online", ...blankTelemetry(), ...partial };
}

test("range ring, heading, and motion describe the car", () => {
  assert.equal(rangeRingMeters(12.4), 12400);
  assert.equal(rangeRingMeters(900), 800_000);
  assert.equal(rangeRingMeters(0), null);
  assert.equal(headingDegrees(370.2), 10);
  assert.equal(headingDegrees(-20), 340);
  assert.equal(headingDegrees(null), null);
  assert.equal(carMotion(car({ state: "asleep" })), "asleep");
  assert.equal(carMotion(car({ charging: "Charging" })), "charging");
  assert.equal(carMotion(car({ speedKmh: 48, gear: "D" })), "driving");
  assert.equal(carMotion(car({ speedKmh: 0, gear: "P" })), "parked");
});

test("status, pin, comfort, and low battery share one reading", () => {
  const moving = car({ battery: 64, rangeKm: 241, speedKmh: 52, gear: "D", insideC: 21, outsideC: 8, climateOn: true });
  assert.equal(carStatusLine(moving), "Red · 64% · 241 km · Driving · 52 km/h");
  assert.equal(pinCaption(moving), "Red · 64% · 241 km · 52 km/h");
  assert.equal(comfortLine(moving), "Cabin 21° · outside 8° · climate on");
  assert.equal(batteryBand(moving), "ok");
  const cold = car({ battery: 18, usableBattery: 16, rangeKm: 40, charging: "Charging", chargeLimit: 80 });
  assert.equal(batteryBand(cold), "low");
  assert.equal(lowBatteryMessage(cold), "Usable battery is 16%. About 40 km left.");
  assert.equal(pinCaption(cold), "Red · 18% · 40 km · 62% to limit");
});

test("a drawn path is compared with rated range", () => {
  const meters = pathMeters([
    [47.5, 19.04],
    [47.51, 19.04],
  ]);
  assert.ok(meters > 1000 && meters < 1200);
  const fits = tripFitsRange(meters, 10);
  assert.equal(fits.fits, true);
  assert.equal(tripFitMessage(fits, "Red")?.includes("spare"), true);
  const short = tripFitsRange(50_000, 10);
  assert.equal(short.fits, false);
  assert.equal(short.shortfallKm, 40);
  assert.equal(tripFitsRange(10, null).fits, null);
});

test("arrival charge and charger search use rated range", () => {
  assert.equal(chargerRadiusMeters(null), 4000);
  assert.equal(chargerRadiusMeters(40), 2500);
  assert.equal(chargerRadiusMeters(200), 8000);
  const home = arrivalCharge(200, 80, 50_000);
  assert.equal(home?.fits, true);
  assert.equal(home?.arrivalKm, 150);
  assert.equal(home?.arrivalPercent, 60);
  assert.equal(arrivalMessage(home), "About 150 km left on arrival, about 60%.");
  assert.equal(arrivalMessage(arrivalCharge(10, 20, 50_000)), "This drive is past the rated range.");
});

test("a drive log counts movement and power, and skips a long gap", () => {
  const started = startDriveLog("1", 1_000, 70);
  const moved = stepDriveLog(started, { at: 1_000, lat: 47.5, lng: 19.04, powerKw: 20, battery: 70, online: true });
  const next = stepDriveLog(moved, { at: 16_000, lat: 47.51, lng: 19.04, powerKw: 20, battery: 69, online: true });
  assert.ok(next.meters > 1000 && next.meters < 1200);
  assert.ok(next.energyWh > 80 && next.energyWh < 90);
  const jumped = stepDriveLog(next, { at: 31_000, lat: 47.6, lng: 19.04, powerKw: 10, battery: 68, online: true });
  assert.equal(jumped.meters, next.meters);
  const stale = stepDriveLog(jumped, { at: 31_000 + 90_000, lat: 47.61, lng: 19.04, powerKw: 40, battery: 60, online: true });
  assert.equal(stale.meters, jumped.meters);
  assert.equal(stale.energyWh, jumped.energyWh);
  const again = stepDriveLog(next, { at: 16_000, lat: 47.51, lng: 19.04, powerKw: 20, battery: 69, online: true });
  assert.equal(again, next);
  const summary = driveSummary(next);
  assert.equal(summary.km, 1.1);
  assert.equal(summary.whPerKm != null && summary.whPerKm > 60, true);
  assert.equal(summary.batteryDrop, 1);
});

test("the Wump IPA allow list includes Tesla sign-in", () => {
  const config = readFileSync(new URL("../../mobile-bump/capacitor.config.ts", import.meta.url), "utf8");
  for (const host of TESLA_IPA_HOSTS) assert.match(config, new RegExp(host.replace(/[.*]/g, "\\$&")));
});
