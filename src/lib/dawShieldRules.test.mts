import test from "node:test";
import assert from "node:assert/strict";
import { planLine, readEntries, shieldState, withEntry } from "./dawShieldRules.ts";

const e = (work: string, version: number) => ({ song: "prj_a", work, version, at: 1, sealed: true });

test("a song is protected as it was: changes made since are not", () => {
  assert.equal(shieldState([], 5), "none");
  assert.equal(shieldState([e("w", 5)], 5), "current");
  assert.equal(shieldState([e("w", 5)], 6), "changed");
  assert.equal(shieldState([e("w", 5), e("v", 6)], 6), "current");
});

test("entries are kept once, newest first, and junk is dropped", () => {
  const all = withEntry([e("a", 1), e("b", 2)], e("a", 9));
  assert.deepEqual(all.map((x) => [x.work, x.version]), [["a", 9], ["b", 2]]);
  assert.deepEqual(readEntries("no"), []);
  assert.deepEqual(readEntries([null, { song: "x" }, e("w", 3)]), [e("w", 3)]);
});

test("what each plan allows, said as the database will", () => {
  assert.match(planLine(0, 0, false) ?? "", /Premium/);
  assert.equal(planLine(2, 9, false), null);
  assert.match(planLine(2, 10, false) ?? "", /10 songs/);
  assert.equal(planLine(3, 10, false), null);
  assert.match(planLine(3, 25, false) ?? "", /25 songs/);
  assert.equal(planLine(5, 4000, false), null);
});

test("the iPhone app never points to a purchase", () => {
  for (const t of [planLine(0, 0, true), planLine(2, 10, true), planLine(3, 25, true)]) assert.ok(t && !/premium|plan|buy|upgrade|get it/i.test(t), t ?? "");
});
