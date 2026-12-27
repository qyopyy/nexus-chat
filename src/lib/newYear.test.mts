import { test } from "node:test";
import assert from "node:assert/strict";
import { BIG_SECONDS, FINAL_SECONDS, FIREWORK_HUES, MIDNIGHT_SHOW_MS, fireworkSound, fireworkVolley, newYearSeasonOn, newYearState, newYearTickMs, shellsFor } from "./newYear.ts";

const at = (y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0) => new Date(y, m - 1, d, h, mi, s, ms);

test("the season runs from 26 December to 2 January and is off the rest of the year", () => {
  assert.equal(newYearSeasonOn(at(2026, 12, 25, 23, 59)), false);
  assert.equal(newYearSeasonOn(at(2026, 12, 26)), true);
  assert.equal(newYearSeasonOn(at(2026, 12, 31, 23, 59, 59)), true);
  assert.equal(newYearSeasonOn(at(2027, 1, 1)), true);
  assert.equal(newYearSeasonOn(at(2027, 1, 2, 23, 59)), true);
  assert.equal(newYearSeasonOn(at(2027, 1, 3)), false);
  assert.equal(newYearSeasonOn(at(2027, 7, 14)), false);
  assert.equal(newYearState(at(2027, 3, 1)).phase, "off");
  assert.equal(newYearState(at(2027, 3, 1)).label, "");
});

test("the countdown counts to local midnight and words itself by how far off it is", () => {
  const far = newYearState(at(2026, 12, 27, 11, 15));
  assert.equal(far.phase, "counting");
  assert.equal(far.year, 2027);
  assert.deepEqual([far.days, far.hours, far.minutes], [4, 12, 45]);
  assert.equal(far.label, "4d 12h until 2027 🎆");
  assert.equal(newYearState(at(2026, 12, 31, 9, 5)).label, "14h 55m until 2027 🎆");
  assert.equal(newYearState(at(2026, 12, 31, 23, 12, 30)).label, "47:30 until 2027 🎆");
  assert.equal(newYearState(at(2026, 12, 31, 0, 0)).label, "1d 0h until 2027 🎆");
});

test("the last minute counts whole seconds the way a clock on the wall does", () => {
  const sixty = newYearState(at(2026, 12, 31, 23, 59, 0));
  assert.equal(sixty.phase, "final");
  assert.equal(sixty.seconds, FINAL_SECONDS);
  assert.equal(newYearState(at(2026, 12, 31, 23, 58, 59, 500)).phase, "counting");
  // ten shows from 10.0 s left until 9.0 s left
  assert.equal(newYearState(at(2026, 12, 31, 23, 59, 50, 0)).seconds, 10);
  assert.equal(newYearState(at(2026, 12, 31, 23, 59, 50, 999)).seconds, 10);
  assert.equal(newYearState(at(2026, 12, 31, 23, 59, 51, 0)).seconds, 9);
  assert.equal(newYearState(at(2026, 12, 31, 23, 59, 59, 1)).seconds, 1);
  assert.equal(newYearState(at(2026, 12, 31, 23, 59, 59, 999)).label, "1 s to 2027! 🎆");
  assert.ok(BIG_SECONDS <= FINAL_SECONDS);
});

test("midnight strikes, the sky is lit for ten minutes, and the greeting stays for two days", () => {
  const struck = newYearState(at(2027, 1, 1, 0, 0, 0));
  assert.equal(struck.phase, "midnight");
  assert.equal(struck.year, 2027);
  assert.equal(struck.msLeft, 0);
  assert.equal(struck.label, "Happy New Year 2027! 🎆");
  assert.equal(newYearState(new Date(at(2027, 1, 1).getTime() + MIDNIGHT_SHOW_MS - 1)).phase, "midnight");
  assert.equal(newYearState(new Date(at(2027, 1, 1).getTime() + MIDNIGHT_SHOW_MS)).phase, "newyear");
  assert.equal(newYearState(at(2027, 1, 2, 18)).label, "Happy New Year 2027! 🎆");
  assert.equal(newYearState(at(2027, 1, 3)).phase, "off");
  // next year's season rings in the year after
  assert.equal(newYearState(at(2027, 12, 30)).year, 2028);
});

test("the pill wakes every second inside the last hour and on the minute before that", () => {
  const far = at(2026, 12, 28, 10, 0, 20, 0);
  assert.equal(newYearTickMs(newYearState(far), far), 40_000);
  const near = at(2026, 12, 31, 23, 30, 0, 250);
  assert.equal(newYearTickMs(newYearState(near), near), 750);
  const off = at(2027, 5, 5);
  assert.equal(newYearTickMs(newYearState(off), off), 60_000);
  const onTheSecond = at(2026, 12, 31, 23, 59, 30, 0);
  assert.equal(newYearTickMs(newYearState(onTheSecond), onTheSecond), 1000);
});

test("a volley of fireworks is spread across the sky, bursts in its upper half, and is the same for the same seed", () => {
  const v = fireworkVolley(7, 8);
  assert.equal(v.length, 8);
  assert.deepEqual(fireworkVolley(7, 8), v);
  assert.notDeepEqual(fireworkVolley(8, 8), v);
  const xs = v.map((s) => s.x).sort((a, b) => a - b);
  for (const s of v) {
    assert.ok(s.x > 0.05 && s.x < 0.95, `x ${s.x}`);
    assert.ok(s.peak >= 0.12 && s.peak <= 0.42, `peak ${s.peak}`);
    assert.ok((FIREWORK_HUES as readonly number[]).includes(s.hue));
    assert.ok(s.sparks >= 44 && s.sparks < 84);
    assert.ok(s.delay >= 0 && s.delay <= 1800);
  }
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] > 0.02, "no two on the same spot");
  assert.equal(v.filter((s) => s.delay === 0).length, 1, "one goes first");
  assert.equal(fireworkVolley(1, 0).length, 0);
  assert.equal(fireworkVolley(1, 1)[0].delay, 0);
  assert.equal(fireworkVolley(1, 999).length, 24, "never more than two dozen");
});

test("a wider screen gets more shells, and a device asked to go easy gets few", () => {
  assert.equal(shellsFor(320), 3);
  assert.ok(shellsFor(1440) > shellsFor(393));
  assert.ok(shellsFor(4000) <= 10);
  assert.ok(shellsFor(1920, true) <= 4);
});

test("a tap on the countdown is heard: a whistle up, a thump, then crackle that dies away", () => {
  const a = fireworkSound(7);
  assert.ok(a.whistle.to > a.whistle.from * 2, "the whistle rises more than an octave");
  assert.ok(a.whistle.dur > 0.2 && a.whistle.dur < 0.5);
  assert.equal(a.pop.at, a.whistle.dur, "the shell goes off as the whistle ends");
  assert.ok(a.pop.to < a.pop.from);
  assert.equal(a.crackles.length, 14);
  for (let i = 1; i < a.crackles.length; i++) assert.ok(a.crackles[i].at > a.crackles[i - 1].at, "crackles in order");
  assert.ok(a.crackles[0].at > a.pop.at, "crackle follows the shell");
  assert.ok(a.crackles[13].gain < a.crackles[0].gain, "and dies away");
  assert.ok(a.crackles[13].at < 1.2, "all over in about a second");
  assert.deepEqual(fireworkSound(7), a, "the same seed sounds the same");
  assert.notEqual(fireworkSound(8).whistle.from, a.whistle.from, "another seed, another pitch");
});
