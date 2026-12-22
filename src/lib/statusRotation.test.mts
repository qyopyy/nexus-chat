import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_ROTATION,
  advanceRotation,
  currentRotationStatus,
  nextDue,
  parseRotation,
  sanitizeRotation,
  statusForIndex,
} from "./statusRotation.ts";

test("sanitize clamps items, chars and interval", () => {
  const s = sanitizeRotation({
    enabled: true,
    items: ["  hello  ", "", "x".repeat(120), ...Array.from({ length: 20 }, (_, i) => `s${i}`)],
    intervalMin: 9999,
    index: 99,
    lastAppliedAt: 5,
  });
  assert.equal(s.items.length, 10);
  assert.equal(s.items[0], "hello");
  assert.equal(s.items[1].length, 90);
  assert.equal(s.intervalMin, 240);
  assert.equal(s.index, 9);
  assert.equal(sanitizeRotation({ intervalMin: 1 }).intervalMin, 5);
  assert.deepEqual(sanitizeRotation(null), DEFAULT_ROTATION);
  assert.deepEqual(sanitizeRotation("junk"), DEFAULT_ROTATION);
});

test("parseRotation survives bad JSON", () => {
  assert.deepEqual(parseRotation(null), DEFAULT_ROTATION);
  assert.deepEqual(parseRotation("{nope"), DEFAULT_ROTATION);
  assert.equal(parseRotation('{"enabled":true,"items":["a","b"]}').enabled, true);
});

test("statusForIndex wraps and handles empty", () => {
  const s = sanitizeRotation({ items: ["a", "b", "c"] });
  assert.equal(statusForIndex(s, 0), "a");
  assert.equal(statusForIndex(s, 3), "a");
  assert.equal(statusForIndex(s, -1), "c");
  assert.equal(statusForIndex(sanitizeRotation({ items: [] }), 0), null);
});

test("nextDue needs enabled + 2 items + elapsed interval", () => {
  const base = sanitizeRotation({ enabled: true, items: ["a", "b"], intervalMin: 30, lastAppliedAt: 1_000_000 });
  assert.equal(nextDue(base, 1_000_000 + 29 * 60_000), false);
  assert.equal(nextDue(base, 1_000_000 + 30 * 60_000), true);
  assert.equal(nextDue({ ...base, enabled: false }, 9_999_999_999), false);
  assert.equal(nextDue({ ...base, items: ["only"] }, 9_999_999_999), false);
  assert.equal(nextDue({ ...base, lastAppliedAt: null }, 0), true);
});

test("advanceRotation uses current index first, then steps and wraps", () => {
  const s0 = sanitizeRotation({ enabled: true, items: ["a", "b", "c"], index: 1, lastAppliedAt: null });
  const first = advanceRotation(s0, 100);
  assert.equal(first?.status, "b");
  assert.equal(first?.state.index, 1);
  assert.equal(first?.state.lastAppliedAt, 100);
  const second = advanceRotation(first!.state, 200);
  assert.equal(second?.status, "c");
  const third = advanceRotation(second!.state, 300);
  assert.equal(third?.status, "a");
  assert.equal(advanceRotation(sanitizeRotation({ items: [] }), 0), null);
  assert.equal(currentRotationStatus(s0), "b");
});
