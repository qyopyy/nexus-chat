import assert from "node:assert/strict";
import test from "node:test";
import { addTripNote, overLimit } from "./mapNotebook.ts";

test("a trip note does not invent a lateness when either time is missing", () => {
  const saved = addTripNote([], { from: "Keleti", to: "Győr", note: "seat", limitMin: 90, actualMin: 110 }, 1);
  assert.equal(overLimit(saved.list[0]!), 20);
  const open = addTripNote([], { from: "Déli", to: "Kelenföld", note: "", limitMin: null, actualMin: 12 }, 2);
  assert.equal(overLimit(open.list[0]!), null);
  assert.equal(addTripNote([], { from: "", to: "Győr", note: "", limitMin: null, actualMin: null }, 3).error?.includes("both"), true);
});
