import test from "node:test";
import assert from "node:assert/strict";
import { cleanUntil } from "./projectMutesCheck.ts";

test("a mute time has to be a real future time", () => {
  assert.equal(cleanUntil("not-a-date"), null);
  assert.equal(cleanUntil("2000-01-01T00:00:00.000Z"), null);
  assert.ok(cleanUntil("2099-01-01T00:00:00.000Z"));
});
