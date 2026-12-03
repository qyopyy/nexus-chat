import test from "node:test";
import assert from "node:assert/strict";
import { SHIELD_FILE_MAX } from "./shieldLimit.ts";

test("a Shield original can be 5 GB", () => {
  assert.equal(SHIELD_FILE_MAX, 5 * 1024 * 1024 * 1024);
});
