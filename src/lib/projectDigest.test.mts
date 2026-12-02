import test from "node:test";
import assert from "node:assert/strict";
import { nextDigest } from "./projectDigest.ts";

test("the next digest is 05:00 UTC today or tomorrow", () => {
  const morning = nextDigest(new Date("2026-12-03T04:00:00.000Z"));
  assert.equal(morning, "2026-12-03T05:00:00.000Z");
  const evening = nextDigest(new Date("2026-12-03T06:00:00.000Z"));
  assert.equal(evening, "2026-12-04T05:00:00.000Z");
});
