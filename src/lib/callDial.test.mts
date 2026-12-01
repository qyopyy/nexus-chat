import assert from "node:assert/strict";
import test from "node:test";
import { speedDial } from "./callDial.ts";

test("speed dial ranks by how often you called, then by the latest call", () => {
  const rows = speedDial([
    { who: "a", name: "Ada", at: 1 },
    { who: "b", name: "Bea", at: 5 },
    { who: "a", name: "Ada", at: 4 },
    { who: "b", name: "", at: 2 },
  ]);
  assert.deepEqual(rows.map((row) => [row.who, row.count]), [["b", 2], ["a", 2]]);
  assert.equal(rows[0]?.name, "Bea");
});
