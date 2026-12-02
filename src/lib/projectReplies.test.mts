import test from "node:test";
import assert from "node:assert/strict";
import { cleanReply } from "./projectRepliesCheck.ts";

test("a reply needs a title and a body", () => {
  assert.equal(cleanReply({ title: "Thanks", body: "On it" })?.title, "Thanks");
  assert.equal(cleanReply({ title: "", body: "On it" }), null);
});
