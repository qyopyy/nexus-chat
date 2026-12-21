import assert from "node:assert/strict";
import test from "node:test";
import { escapeIlike, ilikePattern, messageSearchOrFilter } from "./searchNeedle.ts";

test("wildcards and filter grammar characters cannot leak into the pattern", () => {
  assert.equal(escapeIlike("100%_x"), "100\\%\\_x");
  assert.equal(escapeIlike("a,b(c)d"), "a b c d");
  assert.equal(escapeIlike("back\\slash"), "back\\\\slash");
});

test("patterns need at least two searchable characters", () => {
  assert.equal(ilikePattern("a"), null);
  assert.equal(ilikePattern(" , "), null);
  assert.equal(ilikePattern("beat"), "%beat%");
  assert.equal(messageSearchOrFilter("wav"), "content.ilike.%wav%,attachment_name.ilike.%wav%");
});
