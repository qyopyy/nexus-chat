import test from "node:test";
import assert from "node:assert/strict";
import { quietCovers } from "./projectQuiet.ts";

test("a window that crosses midnight still covers the late and early hours", () => {
  assert.equal(quietCovers(23, 22, 7), true);
  assert.equal(quietCovers(6, 22, 7), true);
  assert.equal(quietCovers(12, 22, 7), false);
  assert.equal(quietCovers(12, 9, 17), true);
  assert.equal(quietCovers(12, 9, 9), false);
});
