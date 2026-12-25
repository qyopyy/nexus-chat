import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_GENIUS,
  GENIUS_VFX_OPTIONS,
  GENIUS_VFX_SCENES,
  buildGeniusSavePayload,
  geniusFromAppearance,
  geniusVfxName,
  isGeniusVfxId,
  sanitizeGenius,
  type GeniusVfxId,
} from "./genius.ts";
import {
  AUTO_MIN_DWELL_MS,
  AUTO_POOLS,
  AUTO_ROTATE_MS,
  FLASH_BEAT_MIN_STRENGTH,
  bandEnergies,
  createBeatDetector,
  createFallbackSignal,
  createSectionTracker,
  createSignalProcessor,
  effectiveGeniusVfx,
  flashStep,
  initialAutoState,
  nextAutoScene,
  sectionLevel,
} from "./geniusVfx.ts";

/* ── payload ────────────────────────────────────────────────────────── */

test("vfx payload: default off, valid ids survive sanitize, junk degrades to off", () => {
  assert.equal(EMPTY_GENIUS.vfx, "off");
  for (const opt of GENIUS_VFX_OPTIONS) {
    assert.equal(sanitizeGenius({ ...EMPTY_GENIUS, vfx: opt.id }).vfx, opt.id, `option ${opt.id}`);
    assert.ok(isGeniusVfxId(opt.id));
  }
  assert.equal(GENIUS_VFX_SCENES.length, 20);
  assert.equal(sanitizeGenius({ ...EMPTY_GENIUS, vfx: "laser-show" }).vfx, "off");
  assert.equal(sanitizeGenius({ ...EMPTY_GENIUS, vfx: 42 }).vfx, "off");
  assert.equal(sanitizeGenius(null).vfx, "off");
  assert.equal(sanitizeGenius({}).vfx, "off");
  assert.equal(geniusVfxName("auto"), "Auto");
  assert.equal(geniusVfxName("inferno"), "Inferno");
  assert.equal(geniusVfxName("off"), "Off");
});

test("occult scenes (1.91.0): picker order is Off/Auto then the shelf, names resolve", () => {
  assert.deepEqual(
    GENIUS_VFX_OPTIONS.map((o) => o.id),
    ["off", "auto", "inferno", "pentagram", "hellgate", "bloodmoon", "ritual", "ghost", "apparition", "poltergeist", "jacklantern", "ember", "neon", "aurora", "starfall", "glitch", "neonrain", "glyphrain", "fireflies", "lightning", "ocean", "petals"],
  );
  // 1.95.0 scenes resolve by name and sit in Auto's calm/rising pools.
  assert.equal(geniusVfxName("ocean"), "Ocean");
  assert.equal(geniusVfxName("petals"), "Petal Drift");
  assert.ok(AUTO_POOLS.calm.includes("ocean") && AUTO_POOLS.calm.includes("petals"));
  assert.ok(AUTO_POOLS.rising.includes("ocean"));
  assert.equal(geniusVfxName("pentagram"), "Pentagram");
  assert.equal(geniusVfxName("hellgate"), "Hellgate");
  assert.equal(geniusVfxName("bloodmoon"), "Blood Moon");
  assert.equal(geniusVfxName("ritual"), "Ritual Circle");
  for (const id of ["pentagram", "hellgate", "bloodmoon", "ritual"] as const) {
    assert.ok(isGeniusVfxId(id));
    assert.equal(effectiveGeniusVfx(id, {}), id);
    assert.equal(effectiveGeniusVfx(id, { reduceMotion: true }), "off");
  }
});

test("flashing scenes (1.96.0): names resolve, reduced motion still forces off, pools are rising/peak", () => {
  assert.equal(geniusVfxName("ghost"), "Flashing Ghost");
  assert.equal(geniusVfxName("apparition"), "Apparition");
  assert.equal(geniusVfxName("poltergeist"), "Poltergeist");
  assert.equal(geniusVfxName("jacklantern"), "Jack-o'-Lantern");
  for (const id of ["ghost", "apparition", "poltergeist", "jacklantern"] as const) {
    assert.ok(isGeniusVfxId(id));
    assert.equal(effectiveGeniusVfx(id, {}), id);
    assert.equal(effectiveGeniusVfx(id, { reduceMotion: true }), "off");
    assert.equal(effectiveGeniusVfx(id, { dataSaver: true }), "off");
    // Flashing scenes feed on hits — Auto never parks them in calm.
    assert.ok(!AUTO_POOLS.calm.includes(id), `${id} must not be in the calm pool`);
    assert.ok(AUTO_POOLS.peak.includes(id), `${id} belongs in the peak pool`);
  }
  assert.ok(AUTO_POOLS.rising.includes("ghost"));
  assert.ok(AUTO_POOLS.rising.includes("apparition"));
  assert.ok(AUTO_POOLS.rising.includes("jacklantern"));
  // Poltergeist is the most chaotic — peak only.
  assert.ok(!AUTO_POOLS.rising.includes("poltergeist"));
});

test("vfx payload round-trips through appearance JSON and the save payload", () => {
  const vfxIds: GeniusVfxId[] = [
    "off",
    "auto",
    "inferno",
    "pentagram",
    "hellgate",
    "bloodmoon",
    "ritual",
    "ember",
    "neon",
    "aurora",
    "starfall",
    "glitch",
    "neonrain",
    "glyphrain",
    "fireflies",
    "lightning",
    "ocean",
    "petals",
    "ghost",
    "apparition",
    "poltergeist",
    "jacklantern",
  ];
  for (const vfx of vfxIds) {
    const payload = { ...EMPTY_GENIUS, songTitle: "Song", vfx };
    const viaAppearance = geniusFromAppearance({ genius: JSON.parse(JSON.stringify(payload)) });
    assert.equal(viaAppearance.vfx, vfx, `appearance round-trip ${vfx}`);
    const viaSave = buildGeniusSavePayload(payload, "");
    assert.equal(viaSave.vfx, vfx, `save payload ${vfx}`);
  }
});

test("effectiveGeniusVfx: reduced motion and Data Saver force off", () => {
  assert.equal(effectiveGeniusVfx("inferno", {}), "inferno");
  assert.equal(effectiveGeniusVfx("auto", { reduceMotion: true }), "off");
  assert.equal(effectiveGeniusVfx("auto", { dataSaver: true }), "off");
  assert.equal(effectiveGeniusVfx("bogus", {}), "off");
  assert.equal(effectiveGeniusVfx(undefined, {}), "off");
  assert.equal(effectiveGeniusVfx("off", {}), "off");
});

/* ── band energies ──────────────────────────────────────────────────── */

const SR = 48000;
const FFT = 2048;
const BINS = FFT / 2;

function frame(fill: (hz: number) => number): Uint8Array {
  const out = new Uint8Array(BINS);
  const binHz = SR / FFT;
  for (let i = 0; i < BINS; i++) out[i] = Math.round(Math.min(255, Math.max(0, fill(i * binHz))));
  return out;
}

test("bandEnergies: silence is zero, full-scale is ~1, bands stay in their lanes", () => {
  const silent = bandEnergies(frame(() => 0), SR, FFT);
  assert.deepEqual(silent, { bass: 0, mid: 0, treble: 0, energy: 0 });

  const loud = bandEnergies(frame(() => 255), SR, FFT);
  assert.ok(loud.bass > 0.95 && loud.mid > 0.95 && loud.treble > 0.95, JSON.stringify(loud));

  const bassOnly = bandEnergies(frame((hz) => (hz < 200 ? 255 : 0)), SR, FFT);
  assert.ok(bassOnly.bass > 0.8, `bass ${bassOnly.bass}`);
  assert.equal(bassOnly.mid, 0);
  assert.equal(bassOnly.treble, 0);

  const trebleOnly = bandEnergies(frame((hz) => (hz > 6000 ? 255 : 0)), SR, FFT);
  assert.ok(trebleOnly.treble > 0.8, `treble ${trebleOnly.treble}`);
  assert.equal(trebleOnly.bass, 0);
  assert.equal(trebleOnly.mid, 0);

  assert.deepEqual(bandEnergies(new Uint8Array(0), SR, FFT), { bass: 0, mid: 0, treble: 0, energy: 0 });
  assert.deepEqual(bandEnergies(frame(() => 255), 0, 0), { bass: 0, mid: 0, treble: 0, energy: 0 });
});

/* ── beat detector ──────────────────────────────────────────────────── */

test("beat detector: fires on a bass spike, respects refractory, ignores steady loudness", () => {
  const det = createBeatDetector();
  let t = 0;
  const step = (bass: number) => det.update(bass, (t += 16));
  // Quiet passage to build history.
  for (let i = 0; i < 30; i++) assert.equal(step(0.1).beat, false);
  // A spike fires.
  const hit = step(0.9);
  assert.equal(hit.beat, true);
  assert.ok(hit.strength > 0.5, `strength ${hit.strength}`);
  // An identical spike inside the refractory window does not re-fire…
  assert.equal(step(0.95).beat, false);
  // …but does after it (history now includes loud values, so spike harder).
  for (let i = 0; i < 20; i++) step(0.1);
  assert.equal(step(0.95).beat, true);
  // Sustained loudness is not a beat train: the average follows it up.
  const det2 = createBeatDetector();
  let t2 = 0;
  let beats = 0;
  for (let i = 0; i < 200; i++) if (det2.update(0.85, (t2 += 16)).beat) beats++;
  assert.ok(beats <= 1, `steady loud passage fired ${beats} beats`);
  // Silence never beats.
  const det3 = createBeatDetector();
  for (let i = 0; i < 60; i++) assert.equal(det3.update(0, i * 16).beat, false);
});

/* ── flash pulse (1.96.0) ───────────────────────────────────────────── */

test("flashStep: strong beats and onsets fire it, weak beats don't, and it decays smoothly", () => {
  // A full-strength beat flashes near the top of the range.
  const hit = flashStep(0, { beat: true, strength: 1, onset: false }, 16);
  assert.ok(hit > 0.85, `strong beat flash ${hit}`);
  // A beat under the strength floor is background thump — no flash.
  const weak = flashStep(0, { beat: true, strength: FLASH_BEAT_MIN_STRENGTH - 0.05, onset: false }, 16);
  assert.equal(weak, 0);
  // A bare onset (hat/snare spike) flashes on its own.
  const onset = flashStep(0, { beat: false, strength: 0, onset: true }, 16);
  assert.ok(onset > 0.6, `onset flash ${onset}`);
  // Nothing firing: the value only ever decays, monotonically.
  let v = flashStep(0, { beat: true, strength: 0.9, onset: false }, 0);
  assert.ok(v > 0.9, `attack ${v}`);
  let prev = v;
  for (let i = 0; i < 40; i++) {
    v = flashStep(v, { beat: false, strength: 0, onset: false }, 16);
    assert.ok(v < prev, `decay step ${i}: ${v} !< ${prev}`);
    assert.ok(v >= 0 && v <= 1, `flash ${v} out of range`);
    prev = v;
  }
  // ~640 ms of quiet leaves essentially nothing.
  assert.ok(v < 0.05, `settled flash ${v}`);
  // A fresh hit mid-decay re-attacks instantly (no ramp-up).
  const reHit = flashStep(0.3, { beat: true, strength: 0.8, onset: false }, 16);
  assert.ok(reHit > 0.8, `re-attack ${reHit}`);
  // Junk inputs stay clamped.
  assert.equal(flashStep(2, { beat: false, strength: 0, onset: false }, 0), 1);
  assert.equal(flashStep(-1, { beat: false, strength: 0, onset: false }, 16), 0);
});

test("signal processor: a kick fires the flash channel, quiet passages don't", () => {
  const proc = createSignalProcessor();
  let t = 0;
  const quiet = frame((hz) => (hz < 200 ? 30 : 8));
  const kick = frame((hz) => (hz < 200 ? 255 : 8));
  let sig = proc.push(quiet, SR, FFT, (t += 16));
  for (let i = 0; i < 40; i++) sig = proc.push(quiet, SR, FFT, (t += 16));
  assert.ok(sig.flashPulse < 0.1, `quiet flash ${sig.flashPulse}`);
  sig = proc.push(kick, SR, FFT, (t += 16));
  assert.ok(sig.flashPulse > 0.5, `kick flash ${sig.flashPulse}`);
  const peak = sig.flashPulse;
  for (let i = 0; i < 30; i++) sig = proc.push(quiet, SR, FFT, (t += 16));
  assert.ok(sig.flashPulse < peak * 0.35, `flash decayed ${sig.flashPulse} vs peak ${peak}`);
});

test("signal processor: pulses on a beat then decays; output stays in 0..1", () => {
  const proc = createSignalProcessor();
  let t = 0;
  const quiet = frame((hz) => (hz < 200 ? 30 : 8));
  const kick = frame((hz) => (hz < 200 ? 255 : 8));
  let sig = proc.push(quiet, SR, FFT, (t += 16));
  for (let i = 0; i < 40; i++) sig = proc.push(quiet, SR, FFT, (t += 16));
  assert.ok(sig.beatPulse < 0.2, `quiet beatPulse ${sig.beatPulse}`);
  sig = proc.push(kick, SR, FFT, (t += 16));
  assert.ok(sig.beatPulse > 0.5, `kick beatPulse ${sig.beatPulse}`);
  assert.ok(sig.bass > 0.3, `kick bass ${sig.bass}`);
  const peak = sig.beatPulse;
  for (let i = 0; i < 30; i++) sig = proc.push(quiet, SR, FFT, (t += 16));
  assert.ok(sig.beatPulse < peak * 0.4, `decayed ${sig.beatPulse} vs peak ${peak}`);
  for (const v of [sig.bass, sig.mid, sig.treble, sig.energy, sig.beatPulse, sig.onsetPulse, sig.flashPulse]) {
    assert.ok(v >= 0 && v <= 1, `signal value ${v} out of range`);
  }
});

/* ── fallback signal ────────────────────────────────────────────────── */

test("fallback signal: pulses on line changes, settles while a line plays", () => {
  const fb = createFallbackSignal([
    { t: 0, text: "one" },
    { t: 10, text: "two" },
    { t: 20, text: "three" },
  ]);
  const atStart = fb.push(0.05);
  assert.ok(atStart.beatPulse > 0.8, `line-start pulse ${atStart.beatPulse}`);
  // A line change is the fallback's strong hit — it flashes too (1.96.0).
  assert.ok(atStart.flashPulse > 0.5, `line-start flash ${atStart.flashPulse}`);
  const settled = fb.push(5);
  assert.ok(settled.beatPulse < atStart.beatPulse * 0.3, `settled ${settled.beatPulse}`);
  assert.ok(settled.energy >= 0.15 && settled.energy <= 0.3, `idle energy ${settled.energy}`);
  const nextLine = fb.push(10.05);
  assert.ok(nextLine.beatPulse > 0.8, `next-line pulse ${nextLine.beatPulse}`);
  // No synced lines at all: a calm, pulseless signal.
  const fbPlain = createFallbackSignal([{ t: null, text: "plain" }]);
  const plain = fbPlain.push(3);
  assert.equal(plain.beatPulse, 0);
  assert.equal(plain.flashPulse, 0);
  assert.ok(plain.energy > 0);
});

/* ── Auto choreography ──────────────────────────────────────────────── */

test("section levels and pools", () => {
  assert.equal(sectionLevel(0.1), "calm");
  assert.equal(sectionLevel(0.5), "rising");
  assert.equal(sectionLevel(0.9), "peak");
  for (const level of ["calm", "rising", "peak"] as const) assert.ok(AUTO_POOLS[level].length >= 2);
  assert.ok(AUTO_POOLS.calm.includes("ember"));
  assert.ok(AUTO_POOLS.peak.includes("inferno"));
  // Occult scenes (1.91.0) sit in the pools by temperament.
  assert.ok(AUTO_POOLS.peak.includes("pentagram"));
  assert.ok(AUTO_POOLS.peak.includes("hellgate"));
  assert.ok(AUTO_POOLS.rising.includes("bloodmoon"));
  assert.ok(AUTO_POOLS.calm.includes("ritual"));
  assert.ok(AUTO_POOLS.rising.includes("ritual"));
  assert.ok(!AUTO_POOLS.calm.includes("pentagram"));
  assert.ok(!AUTO_POOLS.calm.includes("bloodmoon"));
  // Deep-pass scenes (1.93.0) sit in the pools by temperament too.
  assert.ok(AUTO_POOLS.calm.includes("fireflies"));
  assert.ok(AUTO_POOLS.rising.includes("neonrain"));
  assert.ok(AUTO_POOLS.rising.includes("fireflies"));
  assert.ok(AUTO_POOLS.peak.includes("lightning"));
  assert.ok(AUTO_POOLS.peak.includes("glyphrain"));
  assert.ok(!AUTO_POOLS.calm.includes("lightning"));
  assert.ok(!AUTO_POOLS.calm.includes("glyphrain"));
  // Every pooled scene is a real, pickable scene id.
  for (const level of ["calm", "rising", "peak"] as const) {
    for (const id of AUTO_POOLS[level]) assert.ok(isGeniusVfxId(id) && GENIUS_VFX_SCENES.some((s) => s.id === id), `${level}:${id}`);
  }
});

test("auto policy: peak switches immediately, other switches respect the dwell, long sections rotate", () => {
  const s0 = initialAutoState();
  assert.equal(s0.scene, "ember");
  // Calm energy keeps the calm scene.
  assert.equal(nextAutoScene(s0, 0.1, 1000).scene, "ember");
  // Rising energy: ember is outside the rising pool, but the dwell has
  // not passed yet → no switch.
  assert.equal(nextAutoScene(s0, 0.5, 1000).scene, "ember");
  // After the minimum dwell it moves into the rising pool.
  const risen = nextAutoScene(s0, 0.5, AUTO_MIN_DWELL_MS + 1);
  assert.ok(AUTO_POOLS.rising.includes(risen.scene), risen.scene);
  // Peak energy switches immediately, even 100 ms into a calm scene.
  const peaked = nextAutoScene({ scene: "ember", sinceMs: 1000, cycle: 0 }, 0.95, 1100);
  assert.ok(AUTO_POOLS.peak.includes(peaked.scene), peaked.scene);
  assert.notEqual(peaked.scene, "ember");
  // A scene inside its pool stays until the rotation horizon, then rotates.
  const inPool = { scene: "inferno" as const, sinceMs: 0, cycle: 0 };
  assert.equal(nextAutoScene(inPool, 0.9, AUTO_ROTATE_MS - 1).scene, "inferno");
  const rotated = nextAutoScene(inPool, 0.9, AUTO_ROTATE_MS + 1);
  assert.ok(AUTO_POOLS.peak.includes(rotated.scene) && rotated.scene !== "inferno", rotated.scene);
  // Dropping back to calm from a peak scene switches after the dwell.
  const dropped = nextAutoScene({ scene: "inferno", sinceMs: 0, cycle: 1 }, 0.05, AUTO_MIN_DWELL_MS + 1);
  assert.ok(AUTO_POOLS.calm.includes(dropped.scene), dropped.scene);
});

test("section tracker: a chorus lifts the rolling energy, silence settles it", () => {
  const tr = createSectionTracker();
  let v = 0;
  for (let i = 0; i < 60; i++) v = tr.push(0.1, i * 100);
  assert.ok(v < 0.2, `calm rolling ${v}`);
  for (let i = 0; i < 120; i++) v = tr.push(0.95, 6000 + i * 100);
  assert.ok(v > 0.62, `chorus rolling ${v}`);
  assert.equal(sectionLevel(v), "peak");
  for (let i = 0; i < 240; i++) v = tr.push(0.02, 18000 + i * 100);
  assert.equal(sectionLevel(v), "calm");
});
