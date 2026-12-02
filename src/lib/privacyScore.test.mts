import test from "node:test";
import assert from "node:assert/strict";
import { privacyScore, watchLimit } from "./privacyScore.ts";

const empty = {
  twoFactor: false,
  passkey: false,
  stripTrackers: false,
  mediaProxy: false,
  relayCalls: false,
  watchlist: false,
  spotifyWatch: false,
  sealPhotos: false,
  friendsOnlyCalls: false,
  hideListening: false,
  confirmDownloads: false,
  manualDone: 0,
  manualTotal: 5,
};

test("a finished privacy check scores 100 and lists nothing left", () => {
  const marks = { ...empty, manualDone: 5 };
  for (const key of Object.keys(marks) as (keyof typeof marks)[]) {
    if (key === "manualDone" || key === "manualTotal") continue;
    (marks as Record<string, boolean | number>)[key] = true;
  }
  const score = privacyScore(marks);
  assert.equal(score.pct, 100);
  assert.equal(score.gaps.length, 0);
});

test("missing switches are named, and the watchlist grows with the plan", () => {
  const score = privacyScore({ ...empty, twoFactor: true, manualDone: 1 });
  assert.ok(score.pct > 0 && score.pct < 100);
  assert.ok(score.gaps.some((gap) => gap.id === "sealPhotos"));
  assert.equal(watchLimit(0), 5);
  assert.equal(watchLimit(1), 15);
  assert.equal(watchLimit(2), 25);
});
