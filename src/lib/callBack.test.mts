import assert from "node:assert/strict";
import test from "node:test";
import { needsCallback } from "./callBack.ts";

test("a later outgoing call clears the callback, an earlier one does not", () => {
  const rows = needsCallback([
    { who: "a", name: "Ada", at: 300, dir: "in" },
    { who: "a", name: "Ada", at: 200, dir: "out" },
    { who: "b", name: "Bea", at: 100, dir: "in" },
    { who: "b", name: "Bea", at: 400, dir: "out" },
  ]);
  assert.deepEqual(rows.map((row) => row.who), ["a"]);
});
