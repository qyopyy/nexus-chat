import { test } from "node:test";
import assert from "node:assert/strict";
import { duePending, makePendingSend, sanitizeUndoDelay, secondsLeft, takePending } from "./undoSend.ts";

test("a pending send is due exactly after its delay", () => {
  const p = makePendingSend("conv-1", "  hello  ", 5, 1_000)!;
  assert.equal(p.text, "hello");
  assert.equal(p.dueAt, 6_000);
  assert.deepEqual(duePending([p], 5_999), []);
  assert.deepEqual(duePending([p], 6_000), [p]);
});

test("empty text, no conversation or zero delay never queues", () => {
  assert.equal(makePendingSend("c", "   ", 5), null);
  assert.equal(makePendingSend("", "hi", 5), null);
  assert.equal(makePendingSend("c", "hi", 0), null);
});

test("undo takes the entry out and hands it back", () => {
  const a = makePendingSend("c", "one", 5, 0)!;
  const b = makePendingSend("c", "two", 5, 0)!;
  const { list, taken } = takePending([a, b], a.id);
  assert.equal(taken?.text, "one");
  assert.deepEqual(list, [b]);
  const miss = takePending(list, "nope");
  assert.equal(miss.taken, null);
  assert.deepEqual(miss.list, list);
});

test("delay choice is sanitised to the offered values", () => {
  assert.equal(sanitizeUndoDelay(3), 3);
  assert.equal(sanitizeUndoDelay(10), 10);
  assert.equal(sanitizeUndoDelay(0), 0);
  assert.equal(sanitizeUndoDelay(7), 5);
  assert.equal(sanitizeUndoDelay("5"), 5);
  assert.equal(sanitizeUndoDelay(null), 5);
});

test("countdown label never goes negative", () => {
  const p = makePendingSend("c", "hi", 5, 0)!;
  assert.equal(secondsLeft(p, 0), 5);
  assert.equal(secondsLeft(p, 4_500), 1);
  assert.equal(secondsLeft(p, 9_000), 0);
});
