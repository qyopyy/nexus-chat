import { test } from "node:test";
import assert from "node:assert/strict";
import { SPOTLIGHT_RELEASE, daysSinceRelease, spotlightCredit, spotlightVariant, spotlightVisible } from "./spotlight.ts";

const dec25 = Date.parse("2026-12-25T12:00:00Z");

test("the spotlight is the verified GRINCH release", () => {
  assert.equal(SPOTLIGHT_RELEASE.title, "GRINCH");
  assert.equal(SPOTLIGHT_RELEASE.spotifyUrl, "https://open.spotify.com/track/52BYD6vBY8G8TbY5ndzmFE");
  assert.equal(SPOTLIGHT_RELEASE.artists, "kicsiden, Martin & mxteen");
});

test("visible on release day and through the window", () => {
  assert.equal(spotlightVisible(SPOTLIGHT_RELEASE, null, dec25), true);
  assert.equal(spotlightVisible(SPOTLIGHT_RELEASE, null, dec25 + 14 * 86_400_000), true);
  assert.equal(spotlightVisible(SPOTLIGHT_RELEASE, null, dec25 + 15 * 86_400_000), false);
});

test("hidden before release and after dismissal", () => {
  assert.equal(spotlightVisible(SPOTLIGHT_RELEASE, null, dec25 - 86_400_000), false);
  assert.equal(spotlightVisible(SPOTLIGHT_RELEASE, SPOTLIGHT_RELEASE.id, dec25), false);
  assert.equal(spotlightVisible(SPOTLIGHT_RELEASE, "some-other-release", dec25), true);
});

test("day math and credit line", () => {
  assert.equal(daysSinceRelease(SPOTLIGHT_RELEASE, dec25), 0);
  assert.equal(daysSinceRelease(SPOTLIGHT_RELEASE, dec25 + 3 * 86_400_000), 3);
  assert.equal(spotlightCredit(SPOTLIGHT_RELEASE), "kicsiden, Martin & mxteen · from “psychoman”");
});

test("week 2 rotation swaps the copy, accent and clip prompt", () => {
  const w1 = spotlightVariant(SPOTLIGHT_RELEASE, dec25 + 2 * 86_400_000);
  assert.equal(w1.week, 1);
  assert.equal(w1.clipPrompt, false);
  const w2 = spotlightVariant(SPOTLIGHT_RELEASE, dec25 + 9 * 86_400_000);
  assert.equal(w2.week, 2);
  assert.equal(w2.clipPrompt, true);
  assert.notEqual(w2.accent, w1.accent);
  assert.match(w2.line, /karaoke/);
});
