import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD_H, CARD_W, countdownCardModel } from "./countdownCard.ts";

const now = Date.parse("2026-12-27T12:00:00Z");

test("an upcoming release becomes a countdown card", () => {
  const m = countdownCardModel({ title: "Midnight Tape", date: "2027-01-08T00:00:00Z" }, "Martin", now);
  assert.ok(m);
  assert.equal(m.title, "Midnight Tape");
  assert.equal(m.artist, "Martin");
  assert.equal(m.big, "11d 12h");
  assert.equal(m.outNow, false);
  assert.match(m.dateLine, /8 January 2027/);
});

test("release day reads OUT NOW, old news disappears", () => {
  const out = countdownCardModel({ title: "X", date: "2026-12-27T00:00:00Z" }, "A", now);
  assert.equal(out?.big, "OUT NOW");
  assert.equal(out?.outNow, true);
  assert.equal(countdownCardModel({ title: "X", date: "2026-12-20T00:00:00Z" }, "A", now), null);
  assert.equal(countdownCardModel(null, "A", now), null);
});

test("the card is story-sized", () => {
  assert.equal(CARD_W, 1080);
  assert.equal(CARD_H, 1350);
});
