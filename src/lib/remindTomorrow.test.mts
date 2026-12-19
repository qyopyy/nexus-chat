import assert from "node:assert/strict";
import test from "node:test";
import { minutesUntilTomorrowMorning } from "./remindTomorrow.ts";

test("remind tomorrow lands at 9:00 the next local morning", () => {
  const now = new Date("2026-12-19T15:00:00");
  const minutes = minutesUntilTomorrowMorning(now);
  const at = new Date(now.getTime() + minutes * 60_000);
  assert.equal(at.getHours(), 9);
  assert.equal(at.getDate(), 20);
  assert.ok(minutes > 60 * 12);
});
