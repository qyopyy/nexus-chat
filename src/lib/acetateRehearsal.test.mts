import assert from "node:assert/strict";
import test from "node:test";
import { rehearsalPlan, rehearsalText } from "./acetateRehearsal.ts";

test("rehearsal time ignores missing lengths and places a break only after real audio", () => {
  const plan = rehearsalPlan([
    { title: "A", durationSec: 10 * 60 },
    { title: "B", durationSec: null },
    { title: "C", durationSec: 20 * 60 },
  ], 25);
  assert.equal(plan.knownSeconds, 30 * 60);
  assert.equal(plan.missing, 1);
  assert.equal(plan.longest?.title, "C");
  assert.equal(plan.breaks.length, 1);
  assert.equal(plan.breaks[0]?.afterTitle, "C");
  assert.match(rehearsalText(plan), /30 min/);
});
