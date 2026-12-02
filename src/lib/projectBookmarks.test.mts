import test from "node:test";
import assert from "node:assert/strict";
import { cleanUuid } from "./projectUuid.ts";

test("a bookmark id must be a uuid", () => {
  assert.equal(cleanUuid("11111111-1111-4111-8111-111111111111"), "11111111-1111-4111-8111-111111111111");
  assert.equal(cleanUuid("nope"), null);
});
