import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NEXUS_RELEASE, RELEASE_HIGHLIGHT_COUNT, releaseHasMore, releaseHighlights, type ReleaseNote } from "./releaseNotes.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const whatsNew = readFileSync(join(root, "src", "components", "ui", "WhatsNew.tsx"), "utf8");
const updatesHub = readFileSync(join(root, "src", "components", "UpdatesHub.tsx"), "utf8");

const note = (count: number): ReleaseNote => ({
  app: "Nexus",
  version: "0.0.0",
  items: Array.from({ length: count }, (_, i) => ({ title: `Item ${i + 1}`, body: `Body ${i + 1}` })),
});

test("highlights are the first items of the release, in the notes' own order, capped", () => {
  assert.equal(RELEASE_HIGHLIGHT_COUNT, 4);
  const highlights = releaseHighlights(NEXUS_RELEASE);
  assert.equal(highlights.length, RELEASE_HIGHLIGHT_COUNT);
  assert.deepEqual(highlights, NEXUS_RELEASE.items.slice(0, RELEASE_HIGHLIGHT_COUNT));
  assert.equal(releaseHasMore(NEXUS_RELEASE), true);
});

test("short releases show everything as highlights and report nothing more", () => {
  const small = note(2);
  assert.deepEqual(releaseHighlights(small), small.items);
  assert.equal(releaseHasMore(small), false);

  const exact = note(RELEASE_HIGHLIGHT_COUNT);
  assert.deepEqual(releaseHighlights(exact), exact.items);
  assert.equal(releaseHasMore(exact), false);

  const oneOver = note(RELEASE_HIGHLIGHT_COUNT + 1);
  assert.equal(releaseHighlights(oneOver).length, RELEASE_HIGHLIGHT_COUNT);
  assert.equal(releaseHasMore(oneOver), true);
});

test("the on-open What's New sheet renders highlights, not the full log", () => {
  assert.match(whatsNew, /releaseHighlights\(release\)/);
  assert.match(whatsNew, /releaseHasMore\(release\)/);
  assert.match(whatsNew, /See all changes/);
  // The full list may only appear behind the explicit expansion fallback.
  assert.match(whatsNew, /expanded \? release\.items : releaseHighlights\(release\)/);
});

test("the full change log lives in the Updates tab", () => {
  // UpdatesHub renders every item of the current release with its body text,
  // so "See all changes" lands on the complete log, not just titles.
  assert.match(updatesHub, /NEXUS_RELEASE\.items\.map/);
  assert.match(updatesHub, /\{item\.body\}/);
});
