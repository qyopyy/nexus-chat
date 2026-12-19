import assert from "node:assert/strict";
import test from "node:test";
import { exploreMilestoneCopy, nextExploreMilestone } from "./exploreMilestones.ts";

test("explore milestones fire once at each threshold", () => {
  assert.equal(nextExploreMilestone(9, []), null);
  assert.equal(nextExploreMilestone(10, []), 10);
  assert.equal(nextExploreMilestone(26, [10]), 25);
  assert.equal(nextExploreMilestone(80, []), 75);
  assert.equal(nextExploreMilestone(80, [10, 25, 50]), 75);
  assert.equal(nextExploreMilestone(100, [10, 25, 50, 75]), 100);
  assert.equal(nextExploreMilestone(100, [10, 25, 50, 75, 100]), null);
});

test("milestone copy stays short", () => {
  assert.match(exploreMilestoneCopy(50), /Halfway/);
  assert.match(exploreMilestoneCopy(100), /whole nearby/);
});
