import test from "node:test";
import assert from "node:assert/strict";
import { cleanStatus } from "./projectStatusCheck.ts";

test("a status needs text and stays within the limit", () => {
  assert.equal(cleanStatus({ emoji: "", text: "In the studio" })?.text, "In the studio");
  assert.equal(cleanStatus({ emoji: "", text: "" }), null);
  assert.equal(cleanStatus({ emoji: "", text: "x".repeat(81) }), null);
});
