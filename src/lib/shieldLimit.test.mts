import test from "node:test";
import assert from "node:assert/strict";
import { SHIELD_FILE_MAX, SHIELD_FILE_MAX_LABEL } from "./shieldLimit.ts";

test("a Shield original can be 50 GB", () => {
  assert.equal(SHIELD_FILE_MAX, 50 * 1024 * 1024 * 1024);
  assert.equal(SHIELD_FILE_MAX_LABEL, "50 GB");
});
