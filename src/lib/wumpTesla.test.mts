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

test("the Wump IPA allow list includes Tesla sign-in", () => {
  const config = readFileSync(new URL("../../mobile-bump/capacitor.config.ts", import.meta.url), "utf8");
  for (const host of TESLA_IPA_HOSTS) assert.match(config, new RegExp(host.replace(/[.*]/g, "\\$&")));
});
