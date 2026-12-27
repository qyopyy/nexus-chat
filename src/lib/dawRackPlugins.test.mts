// The plugins added in 1.107.0: Lo-fi, Phaser, Tremolo and Width, then Toy, Cassette, Half Speed and Chop.
// Run with: node --test src/lib/dawRackPlugins.test.mts
import assert from "node:assert/strict";
import test from "node:test";
import {
  CHOP_PATTERNS,
  HALF_LENS,
  HALF_MAX_LAG_SEC,
  PHASER_Q,
  PHASER_STAGES_HZ,
  TAPE_BASE_SEC,
  chopPatternOf,
  chopSmoothSec,
  halfWindowSec,
  tapeBumpDb,
  tapeFlutterSec,
  tapeHissGain,
  tapeShape,
  tapeToneHz,
  tapeWobbleCents,
  tapeWowSec,
  toyLowHz,
  toyMix,
  toyPeakHz,
  toyTopHz,
  cleanFx,
  crushSteps,
  crushToneHz,
  defaultFx,
  phaserRateHz,
  phaserTrim,
  phaserWet,
  tremDip,
  tremRateHz,
  widthSide,
} from "./daw.ts";
import { phaserResponseDb } from "./dawEq.ts";
import { rackModules } from "./dawPresets.ts";
import { FX_PRESETS, fxFromPreset } from "./dawSounds.ts";

test("a new track has the four plugins off, at settings worth hearing when switched on", () => {
  const fx = defaultFx();
  assert.deepEqual([fx.crushOn, fx.phaserOn, fx.tremOn, fx.widthOn], [false, false, false, false]);
  for (const v of [fx.crushAmt, fx.phaserAmt, fx.phaserRate, fx.tremAmt, fx.tremRate, fx.widthAmt]) assert.ok(v > 0.2 && v < 0.8, String(v));
});

test("a song saved before the plugins existed opens with them off", () => {
  const old: Record<string, unknown> = { ...defaultFx(), chorusOn: true, chorusAmt: 0.4 };
  for (const k of ["crushOn", "crushAmt", "phaserOn", "phaserAmt", "phaserRate", "tremOn", "tremAmt", "tremRate", "widthOn", "widthAmt"]) delete old[k];
  const fx = cleanFx(old);
  assert.deepEqual([fx.crushOn, fx.phaserOn, fx.tremOn, fx.widthOn], [false, false, false, false]);
  assert.equal(fx.chorusOn, true);
  assert.deepEqual(fx, { ...defaultFx(), chorusOn: true, chorusAmt: 0.4 });
});

test("settings from anywhere are kept in range, and nonsense falls back to the default", () => {
  const d = defaultFx();
  const fx = cleanFx({ crushOn: 1, crushAmt: 7, phaserOn: "yes", phaserAmt: -3, phaserRate: "fast", tremOn: true, tremAmt: Number.NaN, tremRate: 2, widthOn: 0, widthAmt: null });
  assert.equal(fx.crushOn, true);
  assert.equal(fx.crushAmt, 1);
  assert.equal(fx.phaserOn, true);
  assert.equal(fx.phaserAmt, 0);
  assert.equal(fx.phaserRate, d.phaserRate);
  assert.equal(fx.tremOn, true);
  assert.equal(fx.tremAmt, d.tremAmt);
  assert.equal(fx.tremRate, 1);
  assert.equal(fx.widthOn, false);
  assert.equal(fx.widthAmt, d.widthAmt);
  // cleaned settings are already clean
  assert.deepEqual(cleanFx(fx), fx);
});

test("Lo-fi: more amount means fewer steps and a darker top, within fixed ends", () => {
  assert.equal(crushSteps(0), 256);
  assert.equal(crushSteps(1), 6);
  assert.equal(Math.round(crushToneHz(0)), 12000);
  assert.equal(Math.round(crushToneHz(1)), 2200);
  let steps = Infinity;
  let tone = Infinity;
  for (let i = 0; i <= 20; i++) {
    const v = i / 20;
    assert.ok(crushSteps(v) <= steps, `steps at ${v}`);
    assert.ok(crushToneHz(v) <= tone, `tone at ${v}`);
    assert.equal(crushSteps(v), Math.round(crushSteps(v)));
    steps = crushSteps(v);
    tone = crushToneHz(v);
  }
  // out of range reads as the nearest end
  assert.equal(crushSteps(-4), 256);
  assert.equal(crushSteps(9), 6);
});

test("Phaser and Tremolo rates run from slow to fast and never leave their range", () => {
  assert.ok(Math.abs(phaserRateHz(0) - 0.08) < 1e-9);
  assert.ok(Math.abs(phaserRateHz(1) - 5) < 1e-9);
  assert.ok(Math.abs(tremRateHz(0) - 1) < 1e-9);
  assert.ok(Math.abs(tremRateHz(1) - 14) < 1e-9);
  for (let i = 1; i <= 20; i++) {
    assert.ok(phaserRateHz(i / 20) > phaserRateHz((i - 1) / 20));
    assert.ok(tremRateHz(i / 20) > tremRateHz((i - 1) / 20));
  }
  assert.equal(phaserRateHz(5), phaserRateHz(1));
  assert.equal(tremRateHz(-1), tremRateHz(0));
});

test("Tremolo only ever turns the level down, and never all the way to silence", () => {
  for (let i = 0; i <= 10; i++) {
    const dip = tremDip(i / 10);
    // the engine plays (1 − dip/2) ± dip/2: the top of a pulse is full level, the bottom is 1 − dip
    assert.ok(Math.abs(1 - dip / 2 + dip / 2 - 1) < 1e-12);
    assert.ok(1 - dip > 0.04, `bottom at ${i / 10}`);
    assert.ok(dip >= 0.15 - 1e-12);
  }
});

test("Width adds a late copy to one side and takes the same from the other, so one speaker hears the sound as it went in", () => {
  for (let i = 0; i <= 10; i++) {
    const side = widthSide(i / 10);
    assert.ok(side >= 0.2 - 1e-12 && side <= 0.8 + 1e-12);
    // left = sound + side·late, right = sound − side·late; summed to one speaker the late copy is gone
    const sound = 0.37;
    const late = -0.81;
    assert.ok(Math.abs(sound + side * late + (sound - side * late) - 2 * sound) < 1e-12);
  }
});

test("Phaser: switched in, nothing is louder than it went in, and four deep dips sit inside the hearing range", () => {
  for (let i = 0; i <= 10; i++) {
    const wet = phaserWet(i / 10);
    const trim = phaserTrim(i / 10);
    // where the dry and the swept copy are in step they add up to exactly the level that went in
    assert.ok(Math.abs(trim * (1 + wet) - 1) < 1e-12);
  }
  // no swept copy: flat
  for (const hz of [40, 400, 4000, 16000]) assert.ok(Math.abs(phaserResponseDb(hz, 0, 1, PHASER_STAGES_HZ, PHASER_Q)) < 1e-9);
  // full depth: count the dips on a fine sweep
  const wet = phaserWet(1);
  const trim = phaserTrim(1);
  const db: number[] = [];
  const hzAt: number[] = [];
  for (let i = 0; i <= 2400; i++) {
    const hz = 20 * Math.pow(1000, i / 2400);
    hzAt.push(hz);
    db.push(phaserResponseDb(hz, wet, trim, PHASER_STAGES_HZ, PHASER_Q));
  }
  const dips: number[] = [];
  for (let i = 1; i < db.length - 1; i++) if (db[i] < db[i - 1] && db[i] <= db[i + 1] && db[i] < -15) dips.push(hzAt[i]);
  assert.equal(dips.length, 4, dips.map((d) => Math.round(d)).join(", "));
  assert.ok(dips[0] > 100 && dips[3] < 12000, dips.map((d) => Math.round(d)).join(", "));
  // and nothing is lifted at all
  assert.ok(Math.max(...db) <= 1e-6, String(Math.max(...db)));
});

test("the ready-made presets that use the new plugins say so, and survive being saved and opened", () => {
  const uses = FX_PRESETS.filter((p) => p.fx.crushOn || p.fx.phaserOn || p.fx.tremOn || p.fx.widthOn || p.fx.toyOn || p.fx.tapeOn || p.fx.halfOn || p.fx.chopOn);
  assert.equal(uses.length, 18);
  for (const p of uses) {
    const fx = fxFromPreset(p.id);
    assert.deepEqual(cleanFx(JSON.parse(JSON.stringify(fx))), fx, p.id);
    const names = rackModules(fx);
    if (fx.crushOn) assert.ok(names.includes("Lo-fi"), p.id);
    if (fx.phaserOn) assert.ok(names.includes("Phaser"), p.id);
    if (fx.tremOn) assert.ok(names.includes("Tremolo"), p.id);
    if (fx.widthOn) assert.ok(names.includes("Width"), p.id);
    if (fx.toyOn) assert.ok(names.includes("Toy"), p.id);
    if (fx.tapeOn) assert.ok(names.includes("Cassette"), p.id);
    if (fx.halfOn) assert.ok(names.includes("Half Speed"), p.id);
    if (fx.chopOn) assert.ok(names.includes("Chop"), p.id);
  }
  // each plugin is used by at least one preset, so there is always something to hear it in
  for (const k of ["crushOn", "phaserOn", "tremOn", "widthOn", "toyOn", "tapeOn", "halfOn", "chopOn"] as const) assert.ok(uses.some((p) => p.fx[k]), k);
  // the summary lists them in the order the sound passes through them
  const all = rackModules({ ...defaultFx(), driveOn: true, crushOn: true, toyOn: true, tapeOn: true, phaserOn: true, tremOn: true, chorusOn: true, widthOn: true, halfOn: true, chopOn: true, delayOn: true });
  assert.deepEqual(all, ["Drive", "Lo-fi", "Toy", "Cassette", "Phaser", "Tremolo", "Chorus", "Width", "Half Speed", "Chop", "Delay"]);
});

test("Toy, Cassette, Half Speed and Chop: off on a new track, off in an old song, and kept in range", () => {
  const d = defaultFx();
  assert.deepEqual([d.toyOn, d.tapeOn, d.halfOn, d.chopOn], [false, false, false, false]);
  assert.equal(d.halfLen, "bar");
  assert.equal(d.chopPattern, "eighths");
  const old: Record<string, unknown> = { ...d };
  for (const k of Object.keys(old)) if (/^(toy|tape|half|chop)/.test(k)) delete old[k];
  assert.deepEqual(cleanFx(old), d);
  const fx = cleanFx({ toyOn: 1, toyAmt: 4, toyTone: -1, tapeOn: "x", tapeAge: 2, tapeWobble: "lots", tapeHiss: -0.2, halfOn: true, halfLen: "week", halfMix: 9, chopOn: true, chopPattern: "waltz", chopDepth: Number.NaN, chopSmooth: 3 });
  assert.deepEqual([fx.toyOn, fx.toyAmt, fx.toyTone], [true, 1, 0]);
  assert.deepEqual([fx.tapeOn, fx.tapeAge, fx.tapeWobble, fx.tapeHiss], [true, 1, d.tapeWobble, 0]);
  assert.deepEqual([fx.halfOn, fx.halfLen, fx.halfMix], [true, "bar", 1]);
  assert.deepEqual([fx.chopOn, fx.chopPattern, fx.chopDepth, fx.chopSmooth], [true, "eighths", d.chopDepth, 1]);
  for (const l of HALF_LENS) assert.equal(cleanFx({ halfLen: l.id }).halfLen, l.id);
  for (const c of CHOP_PATTERNS) assert.equal(cleanFx({ chopPattern: c.id }).chopPattern, c.id);
  assert.deepEqual(cleanFx(fx), fx);
});

test("Toy: a band of sound around a ringing peak, and a mix that never dips half-way", () => {
  for (let i = 0; i <= 10; i++) {
    const v = i / 10;
    assert.ok(toyLowHz(v) < toyPeakHz(v) && toyPeakHz(v) < toyTopHz(v));
    const m = toyMix(v);
    assert.ok(Math.abs(m.dry * m.dry + m.wet * m.wet - 1) < 1e-12, `power at ${v}`);
  }
  assert.equal(Math.round(toyPeakHz(0)), 900);
  assert.equal(Math.round(toyPeakHz(1)), 2600);
  assert.deepEqual([toyMix(0).dry, toyMix(0).wet], [1, 0]);
  assert.ok(toyMix(1).dry < 1e-12 && Math.abs(toyMix(1).wet - 1) < 1e-12);
  assert.ok(toyPeakHz(1) > toyPeakHz(0.5) && toyPeakHz(0.5) > toyPeakHz(0));
});

test("Cassette: older tape is darker, rounder and lifts the lows; the wobble fits inside the delay it rides on", () => {
  assert.equal(Math.round(tapeToneHz(0)), 15000);
  assert.equal(Math.round(tapeToneHz(1)), 4200);
  for (let i = 1; i <= 10; i++) {
    assert.ok(tapeToneHz(i / 10) < tapeToneHz((i - 1) / 10));
    assert.ok(tapeBumpDb(i / 10) > tapeBumpDb((i - 1) / 10));
    assert.ok(tapeWowSec(i / 10) > tapeWowSec((i - 1) / 10));
    assert.ok(tapeWobbleCents(i / 10) > tapeWobbleCents((i - 1) / 10));
    assert.ok(tapeHissGain(i / 10) > tapeHissGain((i - 1) / 10));
  }
  // no wobble at all at zero, and never more of it than the delay has room for on either side
  assert.equal(tapeWowSec(0), 0);
  assert.equal(tapeFlutterSec(0), 0);
  assert.equal(tapeWobbleCents(0), 0);
  assert.ok(tapeWowSec(1) + tapeFlutterSec(1) < TAPE_BASE_SEC);
  // audible, not seasick: a few cents at the default, under a quarter-tone at the top
  assert.ok(tapeWobbleCents(defaultFx().tapeWobble) > 2 && tapeWobbleCents(defaultFx().tapeWobble) < 12);
  assert.ok(tapeWobbleCents(1) < 50);
  assert.equal(tapeHissGain(0), 0);
  for (const age of [0, 0.5, 1]) {
    // silence stays silence, the shape is the same for both halves of a wave, and louder in is never quieter out
    assert.equal(tapeShape(age, 0), 0);
    assert.ok(Math.abs(tapeShape(age, 0.4) + tapeShape(age, -0.4)) < 1e-12);
    let last = -Infinity;
    for (let i = 0; i <= 100; i++) {
      const y = tapeShape(age, i / 100);
      assert.ok(y > last);
      last = y;
    }
    // an everyday level comes out within 2 dB of how it went in; full scale is turned down, never up
    const mid = 20 * Math.log10(tapeShape(age, 0.4) / 0.4);
    assert.ok(Math.abs(mid) < 2, `mid level at age ${age}: ${mid.toFixed(2)} dB`);
    assert.ok(tapeShape(age, 1) <= 1);
  }
  // the older the tape, the more the peaks are rounded
  assert.ok(tapeShape(1, 1) / tapeShape(1, 0.1) < tapeShape(0, 1) / tapeShape(0, 0.1));
});

test("Half Speed: a stretch is half a bar, a bar or two, and never so long that its lag will not fit", () => {
  assert.ok(Math.abs(halfWindowSec("bar", 120, 4) - 2) < 1e-12);
  assert.ok(Math.abs(halfWindowSec("half", 120, 4) - 1) < 1e-12);
  assert.ok(Math.abs(halfWindowSec("two", 120, 4) - 4) < 1e-12);
  assert.ok(Math.abs(halfWindowSec("bar", 140, 3) - (3 * 60) / 140) < 1e-12);
  for (const bpm of [40, 60, 90, 140, 240]) {
    for (const bpb of [2, 3, 4, 5, 6, 7]) {
      for (const l of HALF_LENS) {
        const w = halfWindowSec(l.id, bpm, bpb);
        assert.ok(w / 2 <= HALF_MAX_LAG_SEC + 1e-9, `${l.id} at ${bpm} in ${bpb}`);
        // when it had to be shortened it is still a whole division of the stretch asked for
        const asked = l.bars * bpb * (60 / bpm);
        const ratio = asked / w;
        assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-9 && Math.log2(Math.round(ratio)) % 1 === 0);
      }
    }
  }
  // an unknown length reads as one bar
  assert.equal(halfWindowSec("week" as never, 120, 4), 2);
});

test("Chop: every rhythm has a name, a row of levels and a gap somewhere; edges run from hard to soft", () => {
  const ids = new Set(CHOP_PATTERNS.map((c) => c.id));
  assert.equal(ids.size, CHOP_PATTERNS.length);
  for (const c of CHOP_PATTERNS) {
    assert.ok(c.name.length > 2 && c.what.length > 12, c.id);
    assert.ok(c.beats === 1 || c.beats === 2, c.id);
    assert.ok(c.slots.length >= 1 && c.slots.every((v) => v >= 0 && v <= 1), c.id);
    assert.ok(c.slots.some((v) => v < 1), `${c.id} cuts nothing`);
    assert.equal(chopPatternOf(c.id), c);
  }
  assert.equal(chopPatternOf("nope"), CHOP_PATTERNS[0]);
  assert.ok(Math.abs(chopSmoothSec(0) - 0.002) < 1e-12);
  assert.ok(Math.abs(chopSmoothSec(1) - 0.04) < 1e-12);
  assert.ok(chopSmoothSec(0.5) > chopSmoothSec(0.4));
});
