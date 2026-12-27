import { test } from "node:test";
import assert from "node:assert/strict";
import { activeLineAt, clipProgress, clipSupport, clipWindow, syncedLines } from "./karaokeClip.ts";

const lines = [
  { t: 10, text: "one" },
  { t: 14, text: "two" },
  { t: 18, text: "three" },
  { t: 22, text: "four" },
  { t: 26, text: "five" },
  { t: 30, text: "six" },
  { t: 34, text: "seven" },
];

test("syncedLines drops untimed and blank lines and sorts", () => {
  const out = syncedLines([{ t: null, text: "x" }, { t: 5, text: "b" }, { t: 1, text: "a" }, { t: 3, text: "  " }]);
  assert.deepEqual(out.map((l) => l.text), ["a", "b"]);
});

test("active line is the last one whose time passed", () => {
  assert.equal(activeLineAt(lines, 0), -1);
  assert.equal(activeLineAt(lines, 10), 0);
  assert.equal(activeLineAt(lines, 17.9), 1);
  assert.equal(activeLineAt(lines, 99), 6);
});

test("the window centres the active line and clamps at the ends", () => {
  const mid = clipWindow(lines, 23);
  assert.equal(mid.lines.length, 5);
  assert.equal(mid.lines[mid.active].text, "four");
  const start = clipWindow(lines, 10);
  assert.equal(start.lines[0].text, "one");
  assert.equal(start.active, 0);
  const end = clipWindow(lines, 34);
  assert.equal(end.lines[end.active].text, "seven");
  assert.deepEqual(clipWindow([], 0), { lines: [], active: -1 });
});

test("progress clamps and support needs both APIs", () => {
  assert.equal(clipProgress(1000, 1000), 0);
  assert.equal(clipProgress(1000, 16000), 1);
  assert.equal(clipProgress(1000, 8500), 0.5);
  assert.equal(clipSupport(true, true), true);
  assert.equal(clipSupport(true, false), false);
});
