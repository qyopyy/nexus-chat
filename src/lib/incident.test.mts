import assert from "node:assert/strict";
import test from "node:test";
import { cleanIncident, incidentVisible } from "./incidentCore.ts";

test("incident visibility: needs text and an unexpired window", () => {
  const now = 1_000_000;
  assert.equal(incidentVisible(null, now), false);
  assert.equal(incidentVisible({ text: "  ", tone: "info", until: null }, now), false);
  assert.equal(incidentVisible({ text: "Deploy in progress", tone: "info", until: null }, now), true);
  assert.equal(incidentVisible({ text: "Old", tone: "warning", until: now - 1 }, now), false);
  assert.equal(incidentVisible({ text: "Live", tone: "outage", until: now + 1000 }, now), true);
});

test("cleanIncident clamps text and tone", () => {
  const c = cleanIncident("x".repeat(300), "bogus", null);
  assert.equal(c.text.length, 240);
  assert.equal(c.tone, "info");
  assert.equal(cleanIncident(" ok ", "resolved", 5).tone, "resolved");
});
