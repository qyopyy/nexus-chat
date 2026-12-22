import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_HAND_QUEUE,
  nextUp,
  queuePosition,
  resetHandQueue,
  sharedQueuePosition,
  syncQueue,
  syncSharedQueue,
} from "./handQueue.ts";

test("first raises get sequence order, queue sorted by raise time", () => {
  const { state, queue } = syncQueue(EMPTY_HAND_QUEUE, ["ana", "bo"]);
  assert.deepEqual(queue, ["ana", "bo"]);
  assert.equal(state.seq.ana, 1);
  assert.equal(state.seq.bo, 2);
  assert.equal(nextUp(queue), "ana");
});

test("lowered hands drop out; later raises go to the back", () => {
  let r = syncQueue(EMPTY_HAND_QUEUE, ["ana", "bo"]);
  r = syncQueue(r.state, ["bo"]); // ana lowered
  assert.deepEqual(r.queue, ["bo"]);
  r = syncQueue(r.state, ["bo", "cy", "ana"]); // cy new, ana re-raised
  assert.deepEqual(r.queue, ["bo", "cy", "ana"]);
  assert.equal(queuePosition(r.state, r.queue, "cy"), 2);
  assert.equal(queuePosition(r.state, r.queue, "nobody"), null);
});

test("order is stable across re-syncs with shuffled input order", () => {
  let r = syncQueue(EMPTY_HAND_QUEUE, ["ana", "bo", "cy"]);
  r = syncQueue(r.state, ["cy", "ana", "bo"]);
  assert.deepEqual(r.queue, ["ana", "bo", "cy"]);
});

test("empty queue has no next up", () => {
  const { queue } = syncQueue(EMPTY_HAND_QUEUE, []);
  assert.deepEqual(queue, []);
  assert.equal(nextUp(queue), null);
});

test("shared singleton syncs and resets", () => {
  resetHandQueue();
  assert.deepEqual(syncSharedQueue(["x", "y"]), ["x", "y"]);
  assert.equal(sharedQueuePosition("y"), 2);
  assert.deepEqual(syncSharedQueue(["y"]), ["y"]);
  resetHandQueue();
  assert.equal(sharedQueuePosition("y"), null);
});
