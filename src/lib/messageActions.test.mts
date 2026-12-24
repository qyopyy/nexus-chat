import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_MESSAGE_ACTION_ORDER,
  applyMessageActionOrder,
  moveMessageAction,
  sanitizeMessageActionOrder,
} from "./messageActions.ts";

test("sanitize: empty/garbage input yields the default order", () => {
  assert.deepEqual(sanitizeMessageActionOrder(undefined), DEFAULT_MESSAGE_ACTION_ORDER);
  assert.deepEqual(sanitizeMessageActionOrder(null), DEFAULT_MESSAGE_ACTION_ORDER);
  assert.deepEqual(sanitizeMessageActionOrder("reply"), DEFAULT_MESSAGE_ACTION_ORDER);
  assert.deepEqual(sanitizeMessageActionOrder([]), DEFAULT_MESSAGE_ACTION_ORDER);
  assert.deepEqual(sanitizeMessageActionOrder([42, {}, null]), DEFAULT_MESSAGE_ACTION_ORDER);
});

test("sanitize: keeps the user's order, drops unknowns and duplicates, appends missing ids", () => {
  const out = sanitizeMessageActionOrder(["pin", "reply", "pin", "bogus", "forward"]);
  assert.equal(out[0], "pin");
  assert.equal(out[1], "reply");
  assert.equal(out[2], "forward");
  assert.equal(out.length, DEFAULT_MESSAGE_ACTION_ORDER.length);
  assert.deepEqual([...out].sort(), [...DEFAULT_MESSAGE_ACTION_ORDER].sort());
});

test("apply: sorts only the present ids by the stored order", () => {
  const order = ["pin", "reply", "thread"];
  assert.deepEqual(applyMessageActionOrder(["reply", "pin", "save"], order), ["pin", "reply", "save"]);
  // default order when nothing stored
  assert.deepEqual(applyMessageActionOrder(["save", "reply"], []), ["reply", "save"]);
  // unknown present ids sink to the end, stable
  assert.deepEqual(applyMessageActionOrder(["zzz", "reply"], []), ["reply", "zzz"]);
});

test("move: swaps neighbours and clamps at the ends", () => {
  const base = sanitizeMessageActionOrder([]);
  const down = moveMessageAction(base, "reply", 1);
  assert.equal(down[0], "thread");
  assert.equal(down[1], "reply");
  const up = moveMessageAction(base, "thread", -1);
  assert.deepEqual(up, down);
  // already first / last: unchanged
  assert.deepEqual(moveMessageAction(base, "reply", -1), base);
  assert.deepEqual(moveMessageAction(base, "edit", 1), base);
  // works from a partial stored order too (stored ids lead, missing ones follow)
  const partial = moveMessageAction(["edit"], "edit", 1);
  assert.equal(partial[0], "reply");
  assert.equal(partial[1], "edit");
});
