import test from "node:test";
import assert from "node:assert/strict";
import { matchShortcut } from "./projectShortcuts.ts";

test("an empty query returns every shortcut and a word filters them", () => {
  assert.equal(matchShortcut("").length, 5);
  assert.equal(matchShortcut("composer").length, 2);
  assert.equal(matchShortcut("no-such-key").length, 0);
});
