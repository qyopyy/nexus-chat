import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSection, sanitizeSections, sectionAtBar, sectionStepRange } from "./dawSections.ts";

test("sanitize keeps valid sections, drops junk and clamps to the song", () => {
  const out = sanitizeSections(
    [
      { id: "a", name: "Intro", startBar: 0, endBar: 4, color: "#22c55e" },
      { id: "b", name: "", startBar: 4, endBar: 8 },
      { id: "c", name: "Hook", startBar: 4, endBar: 99 },
      { id: "d", name: "Broken", startBar: 6, endBar: 6 },
      "nope",
    ],
    16,
  );
  assert.equal(out.length, 2);
  assert.equal(out[0].name, "Intro");
  assert.equal(out[1].endBar, 16);
});

test("sanitize sorts by start bar and survives non-arrays", () => {
  const out = sanitizeSections(
    [
      { id: "b", name: "Hook", startBar: 8, endBar: 12 },
      { id: "a", name: "Intro", startBar: 0, endBar: 4 },
    ],
    16,
  );
  assert.deepEqual(out.map((s) => s.name), ["Intro", "Hook"]);
  assert.deepEqual(sanitizeSections(null, 16), []);
  assert.deepEqual(sanitizeSections(undefined, 0), []);
});

test("next section chains after the last one and stops at the end", () => {
  const first = nextSection([], 16)!;
  assert.equal(first.startBar, 0);
  assert.equal(first.endBar, 4);
  const second = nextSection([first], 16)!;
  assert.equal(second.startBar, 4);
  const tail = { ...first, id: "x", startBar: 12, endBar: 16 };
  assert.equal(nextSection([tail], 16), null);
});

test("section lookup and step ranges", () => {
  const secs = sanitizeSections([{ id: "a", name: "Verse", startBar: 4, endBar: 8 }], 16);
  assert.equal(sectionAtBar(secs, 3), null);
  assert.equal(sectionAtBar(secs, 4)?.name, "Verse");
  assert.equal(sectionAtBar(secs, 8), null);
  assert.deepEqual(sectionStepRange(secs[0], 16), { from: 64, to: 128 });
});
