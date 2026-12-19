import assert from "node:assert/strict";
import test from "node:test";
import { allowBurst } from "./callFlood.ts";

test("a burst under the cap is kept and the rest is dropped until the window moves", () => {
  const bucket = new Map<string, { n: number; t: number }>();
  assert.equal(allowBurst(bucket, "ice", 2, 0), true);
  assert.equal(allowBurst(bucket, "ice", 2, 10), true);
  assert.equal(allowBurst(bucket, "ice", 2, 20), false);
  assert.equal(allowBurst(bucket, "ice", 2, 1000), true);
});
