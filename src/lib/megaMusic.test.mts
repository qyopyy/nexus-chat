import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeEqCode,
  encodeEqCode,
  extensionOf,
  parseHistoryEntries,
  pushHistoryEntry,
  pushTunerEntry,
  renameStems,
  stemOf,
  tunerStats,
} from "./megaMusic.ts";

test("EQ codes round-trip and reject junk", () => {
  const code = encodeEqCode({ name: "Bass boost", gains: [6, 5, 4, 2, 0, 0, 1, 2, 3, 4] });
  assert.ok(code.startsWith("NXEQ1."));
  const back = decodeEqCode(code);
  assert.equal(back?.name, "Bass boost");
  assert.deepEqual(back?.gains, [6, 5, 4, 2, 0, 0, 1, 2, 3, 4]);
  assert.equal(decodeEqCode("NXEQ1.%%%"), null);
  assert.equal(decodeEqCode("hello"), null);
  const clamped = decodeEqCode(encodeEqCode({ name: "x", gains: [99, -99, 0, 0, 0, 0, 0, 0, 0, 0] }));
  assert.deepEqual(clamped?.gains.slice(0, 2), [12, -12]);
});

test("tuner history stats", () => {
  let list = pushTunerEntry([], { note: "A4", cents: 3, hz: 440.7, at: 1 });
  list = pushTunerEntry(list, { note: "E2", cents: -20, hz: 80, at: 2 });
  assert.equal(list[0].note, "E2");
  const s = tunerStats(list);
  assert.equal(s.count, 2);
  assert.equal(s.inTunePct, 50);
  assert.equal(s.avgAbsCents, 11.5);
  assert.deepEqual(tunerStats([]), { count: 0, inTunePct: 0, avgAbsCents: 0 });
});

test("stem names and extensions parse", () => {
  assert.equal(stemOf("beat_kick.wav"), "kick");
  assert.equal(stemOf("beat-snare-01.flac"), "01");
  assert.equal(stemOf("melody.wav"), "melody");
  assert.equal(extensionOf("a.b.wav"), ".wav");
  assert.equal(extensionOf("noext"), "");
});

test("renameStems applies tokens and dedupes collisions", () => {
  const plan = renameStems(["song_kick.wav", "song_snare.wav", "other_kick.wav"], "{track} - {stem} {bpm}bpm", { track: "Midnight", bpm: "140" });
  assert.deepEqual(plan.map((p) => p.to), ["Midnight - kick 140bpm.wav", "Midnight - snare 140bpm.wav", "Midnight - kick 140bpm (2).wav"]);
  const numbered = renameStems(["a_hat.wav"], "{n} {stem}", { track: "T" });
  assert.equal(numbered[0].to, "01 hat.wav");
});

test("history entries dedupe by body and cap", () => {
  let h = pushHistoryEntry([], { title: "a", body: "one", at: 1 });
  h = pushHistoryEntry(h, { title: "b", body: "two", at: 2 });
  h = pushHistoryEntry(h, { title: "a2", body: "one", at: 3 });
  assert.deepEqual(h.map((e) => e.at), [3, 2]);
  assert.equal(parseHistoryEntries('[{"title":"t","body":"b","at":1},{"title":2}]').length, 1);
  assert.deepEqual(parseHistoryEntries(null), []);
});
