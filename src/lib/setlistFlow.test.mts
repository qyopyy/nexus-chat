import assert from "node:assert/strict";
import test from "node:test";
import { bestSlot, emptyTrack, parseCamelot, scoreTransition, setStats } from "./setlistFlow.ts";

const track = (bpm: number, camelot: string) => ({ ...emptyTrack(), title: "t", bpm, camelot, seconds: 200 });

test("parseCamelot accepts wheel codes only", () => {
  assert.deepEqual(parseCamelot("8a"), { num: 8, letter: "A" });
  assert.deepEqual(parseCamelot(" 11B "), { num: 11, letter: "B" });
  assert.equal(parseCamelot("13A"), null);
  assert.equal(parseCamelot("Cmaj"), null);
});

test("same key + same tempo is a perfect transition", () => {
  const s = scoreTransition(track(140, "8A"), track(141, "8A"));
  assert.equal(s.label, "Perfect");
  assert.ok(s.score >= 95);
});

test("tritone + big tempo jump clashes", () => {
  const s = scoreTransition(track(100, "8A"), track(150, "2A"));
  assert.equal(s.label, "Clash");
});

test("double-time tempo counts as matched", () => {
  const s = scoreTransition(track(70, "8A"), track(140, "8A"));
  assert.ok(s.score >= 95, `score was ${s.score}`);
});

test("setStats averages transition scores", () => {
  const stats = setStats([track(140, "8A"), track(140, "8A"), track(140, "9A")]);
  assert.equal(stats.seconds, 600);
  assert.ok(stats.avgScore !== null && stats.avgScore >= 85);
  assert.equal(stats.clashes, 0);
});

test("bestSlot puts a matching track next to its key neighbours", () => {
  const tracks = [track(140, "8A"), track(150, "2A"), track(140, "8A")];
  const slot = bestSlot(tracks, track(140, "8A"));
  assert.ok(slot === 0 || slot === 1 || slot === 3, `slot ${slot}`);
});
