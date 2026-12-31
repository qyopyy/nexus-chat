import test from "node:test";
import assert from "node:assert/strict";
import { liveVoiceGain, masterDelaySec, tuneParamsFor } from "./dawEngine.ts";
import { createTrack, defaultFx } from "./daw.ts";
import { MASTER_PRESETS } from "./dawSounds.ts";

test("the master channel holds the song back by 16 ms, which recording and the metronome make up for", () => {
  assert.equal(Math.round(masterDelaySec(48000) * 1000), 16);
  assert.ok(masterDelaySec(44100) > masterDelaySec(48000));
});

test("past the master, the live voice is as loud as it would come out of it", () => {
  // what whole mixes measured for a voice at a singing level, in dB (Chrome, 1.112.0)
  const measured: Record<string, number> = { raw: 0, balanced: 2.8, punch: 5.5, air: 3.3, tape: 4.5, loud: 7.8 };
  for (const p of MASTER_PRESETS) {
    const db = 20 * Math.log10(liveVoiceGain(p, 0.85));
    assert.ok(Math.abs(db - measured[p.id]) < 1.2, `${p.id}: ${db.toFixed(1)} dB, measured ${measured[p.id]}`);
  }
  const p = MASTER_PRESETS[0];
  assert.ok(liveVoiceGain(p, 0.4) < liveVoiceGain(p, 0.85), "and it follows the master fader");
});

test("the live voice is tuned by the same rules as a take", () => {
  const track = { ...createTrack("audio"), fx: { ...defaultFx(), tuneOn: true, tuneStyle: "hard" as const, tuneAmt: 1, tuneSpeed: 0, tuneDetune: 12 } };
  assert.deepEqual(tuneParamsFor({ root: 9, scale: "minor" }, track), { root: 9, scale: [0, 2, 3, 5, 7, 8, 10], strength: 1, speedSec: 0, style: "hard", detuneCents: 12 });
  assert.equal(tuneParamsFor({ root: 9, scale: "minor" }, { ...track, fx: { ...track.fx, tuneOn: false } }), null);
});
