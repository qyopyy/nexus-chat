import test from "node:test";
import assert from "node:assert/strict";
import { cleanPrefs } from "./projectPrefsCheck.ts";

test("prefs reject an unknown accent and an hour past 23", () => {
  assert.equal(cleanPrefs({ accent: "teal", quietStart: 22, quietEnd: 7 })?.accent, "teal");
  assert.equal(cleanPrefs({ accent: "blue", quietStart: 22, quietEnd: 7 }), null);
  assert.equal(cleanPrefs({ accent: "teal", quietStart: 24, quietEnd: 7 }), null);
});
