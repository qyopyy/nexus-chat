import test from "node:test";
import assert from "node:assert/strict";
import { cleanLabel } from "./projectLabelsCheck.ts";

test("a label needs a conversation id and a known color", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(cleanLabel({ conversationId: id, label: "Work", color: "gold" })?.label, "Work");
  assert.equal(cleanLabel({ conversationId: id, label: "Work", color: "blue" }), null);
});
