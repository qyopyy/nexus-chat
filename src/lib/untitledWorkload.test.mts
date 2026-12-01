import assert from "node:assert/strict";
import test from "node:test";
import { workload, workloadText } from "./untitledWorkload.ts";

test("workload uses listen counts, track counts, and the stored update time", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const report = workload([
    { title: "Fresh", trackCount: 2, listenCount: 3, visibility: "private", updatedAt: "2026-11-28T00:00:00Z" },
    { title: "Old", trackCount: 0, listenCount: 0, visibility: "public", updatedAt: "2026-10-01T00:00:00Z" },
  ], now);
  assert.deepEqual(report.unheard, ["Old"]);
  assert.deepEqual(report.empty, ["Old"]);
  assert.equal(report.shared, 1);
  assert.deepEqual(report.stale, ["Old"]);
  assert.match(workloadText(report), /Never heard: Old/);
});
