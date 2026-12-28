import test from "node:test";
import assert from "node:assert/strict";
import { binLabel, coverCrop, deletedText, keepOf } from "./snapThumbRules.ts";

test("a tile gets the middle of a picture", () => {
  assert.deepEqual(coverCrop(4000, 3000), { x: 500, y: 0, side: 3000 });
  assert.deepEqual(coverCrop(1080, 1920), { x: 0, y: 420, side: 1080 });
  assert.equal(coverCrop(0, 10), null);
  assert.equal(coverCrop(NaN, 10), null);
});

test("only the signed-in person's small pictures stay, the newest of them", () => {
  const row = (id: string, owner: string, at: number) => ({ id, owner, at });
  const rows = [row("a", "me", 1), row("b", "me", 3), row("c", "you", 9), row("d", "me", 2)];
  assert.deepEqual(keepOf(rows, "me", 2), { keep: ["b", "d"], drop: ["a", "c"] });
  assert.deepEqual(keepOf(rows, null), { keep: [], drop: ["a", "b", "c", "d"] });
  assert.deepEqual(keepOf([], "me"), { keep: [], drop: [] });
});

test("what the bin says", () => {
  assert.equal(binLabel(30), "30 days left");
  assert.equal(binLabel(1), "1 day left");
  assert.equal(binLabel(0), "Goes today");
  assert.equal(binLabel(-3), "Goes today");
  assert.equal(deletedText(1, true), "1 snap deleted");
  assert.equal(deletedText(4, true), "4 snaps deleted");
  assert.equal(deletedText(2, false), "2 snaps deleted for good");
});
