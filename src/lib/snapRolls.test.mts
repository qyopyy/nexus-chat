import assert from "node:assert/strict";
import test from "node:test";
import { addRoll, assignShot, rollProgress } from "./snapRolls.ts";

test("a roll keeps a shot in one place and counts only shots that still exist", () => {
  const rolls = assignShot(assignShot(addRoll([], "Cover", 1), "roll-1", "s1"), "roll-1", "s1");
  assert.equal(rolls[0]?.shotIds.length, 1);
  const moved = assignShot(addRoll(rolls, "Street", 2), "roll-2", "s1");
  assert.deepEqual(moved.find((roll) => roll.id === "roll-1")?.shotIds, []);
  const progress = rollProgress(moved.find((roll) => roll.id === "roll-2")!, [
    { id: "s1", title: "Door", done: true },
  ]);
  assert.equal(progress.done, 1);
  assert.equal(progress.share, 1);
  assert.equal(rollProgress({ id: "x", name: "Empty", shotIds: [] }, []).share, null);
});
