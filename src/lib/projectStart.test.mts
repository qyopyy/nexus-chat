import test from "node:test";
import assert from "node:assert/strict";
import { startProgress, toggleStep } from "./projectStart.ts";

test("a step toggles and the count stays inside the list", () => {
  assert.deepEqual(toggleStep(["name"], "name"), []);
  assert.deepEqual(toggleStep([], "quiet"), ["quiet"]);
  assert.deepEqual(startProgress(["name", "missing"]), { known: 1, total: 5 });
});
