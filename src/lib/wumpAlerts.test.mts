import assert from "node:assert/strict";
import test from "node:test";
import { ALERTS_ON, allowHourlyAlert } from "./wumpAlerts.ts";

test("hourly pings and promos start on", () => {
  assert.equal(ALERTS_ON.hourly, true);
  assert.equal(ALERTS_ON.promos, true);
});

test("hourly pings stop when the switch is off or quiet hours are on", () => {
  assert.equal(allowHourlyAlert({ hourly: false, promos: true }, false), false);
  assert.equal(allowHourlyAlert({ hourly: true, promos: true }, true), false);
  assert.equal(allowHourlyAlert({ hourly: true, promos: false }, false), true);
});
