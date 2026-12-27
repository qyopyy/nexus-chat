import assert from "node:assert/strict";
import test from "node:test";
import { COACH_BAD_SAMPLES, coachStep, emptyCoachState, statIsBad, type CoachState } from "./callCoach.ts";

const BAD = { rttMs: 300, lossPct: 12, jitterMs: 40 };
const GOOD = { rttMs: 60, lossPct: 0.4, jitterMs: 12 };

function feed(state: CoachState, stat: typeof BAD, lowBandwidth = false) {
  return coachStep(state, { peer1: stat }, { lowBandwidth });
}

test("bad means high loss or high jitter, null stats are not bad", () => {
  assert.equal(statIsBad(BAD), true);
  assert.equal(statIsBad({ rttMs: 90, lossPct: 1, jitterMs: 95 }), true);
  assert.equal(statIsBad(GOOD), false);
  assert.equal(statIsBad(null), false);
  assert.equal(statIsBad(undefined), false);
});

test("advice fires only after the bad streak reaches the threshold", () => {
  let s = emptyCoachState();
  for (let i = 0; i < COACH_BAD_SAMPLES - 1; i++) {
    const r = feed(s, BAD);
    s = r.state;
    assert.equal(r.advice, null);
  }
  const r = feed(s, BAD);
  assert.ok(r.advice);
  assert.match(r.advice.message, /Low-bandwidth/);
});

test("advice fires once per peer per call", () => {
  let s = emptyCoachState();
  let lastAdvice = null;
  for (let i = 0; i < COACH_BAD_SAMPLES + 3; i++) {
    const r = feed(s, BAD);
    s = r.state;
    if (r.advice) lastAdvice = r.advice;
  }
  // It fired (exactly the threshold crossing matters); later steps stay quiet.
  const after = feed(s, BAD);
  assert.equal(after.advice, null);
  assert.ok(lastAdvice);
});

test("a good sample resets the streak, and low-bandwidth suppresses advice", () => {
  let s = emptyCoachState();
  s = feed(s, BAD).state;
  s = feed(s, BAD).state;
  s = feed(s, GOOD).state;
  assert.equal(s.streaks.peer1, 0);
  let s2 = emptyCoachState();
  for (let i = 0; i < COACH_BAD_SAMPLES; i++) {
    const r = feed(s2, BAD, true);
    s2 = r.state;
    assert.equal(r.advice, null);
  }
});
