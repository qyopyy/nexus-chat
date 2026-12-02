import test from "node:test";
import assert from "node:assert/strict";
import { accentById } from "./projectThemes.ts";

test("an unknown accent falls back to teal", () => {
  assert.equal(accentById("gold").hex, "#f0b232");
  assert.equal(accentById("nope").id, "teal");
});
