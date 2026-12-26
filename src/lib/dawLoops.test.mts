import { test } from "node:test";
import assert from "node:assert/strict";
import { DRUM_IDS, STEPS_PER_BAR, contentEndStep, createProject, createTrack, drumForPitch, isInScale, parseProject, regionEnd, serializeProject } from "./daw.ts";
import {
  DRUM_KITS,
  FX_CATEGORIES,
  FX_PRESETS,
  MASTER_PRESETS,
  PATCH_CATEGORIES,
  SYNTH_PATCHES,
  fxFromPreset,
  getFxPreset,
  getKit,
  getMasterPreset,
  getPatch,
} from "./dawSounds.ts";
import {
  LOOPS,
  LOOP_PACKS,
  createDemoProject,
  createStarter,
  getLoop,
  loopFitsTrack,
  loopNotes,
  loopRegion,
  loopScale,
  loopSteps,
  loopTrack,
  loopTrackKind,
  parseDrumGrid,
  registerOctave,
} from "./dawLoops.ts";

test("sound catalog: patches are well-formed and uniquely named", () => {
  assert.ok(SYNTH_PATCHES.length >= 24);
  const ids = new Set(SYNTH_PATCHES.map((p) => p.id));
  assert.equal(ids.size, SYNTH_PATCHES.length);
  for (const p of SYNTH_PATCHES) {
    assert.ok(PATCH_CATEGORIES.includes(p.category), p.id);
    assert.ok(p.oscs.length >= 1 && p.oscs.length <= 6, p.id);
    assert.ok(p.gain > 0 && p.gain <= 0.6, p.id);
    assert.ok(p.amp.a >= 0 && p.amp.r > 0 && p.amp.s >= 0 && p.amp.s <= 1, p.id);
    assert.ok(p.filter.freq >= 100 && p.filter.freq <= 12000, p.id);
    for (const o of p.oscs) assert.ok(o.gain > 0 && o.gain <= 1, p.id);
  }
  // every 1.x preset id still resolves, so old projects keep their sound
  for (const id of ["chrome-pluck", "glass-keys", "satin-pad", "sub-808", "velvet-bass"]) assert.equal(getPatch(id).id, id);
  assert.equal(getPatch("does-not-exist").id, "chrome-pluck");
  for (const cat of PATCH_CATEGORIES) assert.ok(SYNTH_PATCHES.some((p) => p.category === cat), cat);
});

test("sound catalog: every kit voices all 16 pads", () => {
  assert.ok(DRUM_KITS.length >= 6);
  for (const kit of DRUM_KITS) {
    for (const d of DRUM_IDS) {
      const v = kit.voices[d];
      assert.ok(v, `${kit.id}.${d}`);
      assert.ok(v.gain > 0 && v.gain <= 1, `${kit.id}.${d}`);
    }
  }
  assert.equal(getKit("nope").id, DRUM_KITS[0].id);
});

test("sound catalog: rack and mastering presets resolve to full settings", () => {
  const ids = new Set(FX_PRESETS.map((p) => p.id));
  assert.equal(ids.size, FX_PRESETS.length);
  for (const cat of FX_CATEGORIES) assert.ok(FX_PRESETS.some((p) => p.category === cat), cat);
  const vox = fxFromPreset("vox-clean");
  assert.equal(vox.preset, "vox-clean");
  assert.ok(vox.compOn && vox.reverbOn && vox.lowCut > 0);
  assert.equal(vox.delayOn, false); // untouched fields stay at clean defaults
  const none = fxFromPreset("missing");
  assert.equal(none.preset, "");
  assert.equal(none.compOn, false);
  assert.equal(getFxPreset("missing"), null);
  assert.ok(MASTER_PRESETS.length >= 5);
  assert.equal(getMasterPreset("raw").ratio, 1);
  assert.equal(getMasterPreset("???").id, "balanced");
});

test("loop library: every loop is valid and every pack has a full starter", () => {
  assert.ok(LOOPS.length >= 40);
  const ids = new Set(LOOPS.map((l) => l.id));
  assert.equal(ids.size, LOOPS.length);
  const packIds = new Set(LOOP_PACKS.map((p) => p.id));
  for (const loop of LOOPS) {
    assert.ok(packIds.has(loop.pack), loop.id);
    if (loop.kind === "drums") {
      assert.equal(getKit(loop.sound).id, loop.sound, loop.id);
      assert.ok(loop.drums && Object.keys(loop.drums).length >= 2, loop.id);
      for (const [pad, grid] of Object.entries(loop.drums ?? {})) {
        assert.ok(DRUM_IDS.includes(pad as (typeof DRUM_IDS)[number]), `${loop.id}.${pad}`);
        assert.equal(grid.replace(/[|\s]/g, "").length, loop.bars * 16, `${loop.id}.${pad} grid length`);
        assert.match(grid, /^[xXor.|]+$/, `${loop.id}.${pad}`);
      }
    } else {
      assert.equal(getPatch(loop.sound).id, loop.sound, loop.id);
      assert.ok((loop.notes?.length ?? 0) > 0, loop.id);
      for (const [start, len] of loop.notes ?? []) {
        assert.ok(start >= 0 && start < loop.bars * 16, `${loop.id} start ${start}`);
        assert.ok(len > 0 && start + len <= loop.bars * 16 + 0.001, `${loop.id} note overruns the loop`);
      }
    }
    if (loop.fx) assert.ok(getFxPreset(loop.fx), `${loop.id} fx`);
  }
  for (const pack of LOOP_PACKS) {
    for (const id of Object.values(pack.starter)) assert.ok(getLoop(id), `${pack.id} starter ${id}`);
    for (const kind of ["drums", "bass", "chords", "melody"]) {
      assert.ok(LOOPS.some((l) => l.pack === pack.id && l.kind === kind), `${pack.id} has ${kind}`);
    }
  }
});

test("loops land in the project's key and a sensible register", () => {
  assert.deepEqual(parseDrumGrid("X.o.|r..."), [[0, 1, 1], [2, 0.45, 1], [4, 0.72, 0.5], [4.5, 0.58, 0.5]]);
  assert.equal(loopScale("blues"), "minor");
  assert.equal(loopScale("majorPent"), "major");
  assert.equal(loopScale("dorian"), "dorian");
  for (const root of [0, 3, 4, 9, 11]) {
    for (const scale of ["minor", "major", "dorian", "minorPent", "blues"] as const) {
      const key = { root, scale };
      for (const loop of LOOPS) {
        const notes = loopNotes(loop, key);
        assert.ok(notes.length > 0, loop.id);
        if (loop.kind === "drums") {
          for (const n of notes) assert.ok(drumForPitch(n.pitch), `${loop.id} pad ${n.pitch}`);
          continue;
        }
        const parent = loopScale(scale);
        for (const n of notes) {
          assert.ok(isInScale(n.pitch, root, parent), `${loop.id} ${n.pitch} out of ${root}/${parent}`);
          if (loop.kind === "bass") assert.ok(n.pitch >= 21 && n.pitch <= 55, `${loop.id} bass at ${n.pitch}`);
          else assert.ok(n.pitch >= 40 && n.pitch <= 100, `${loop.id} at ${n.pitch}`);
        }
      }
    }
  }
  assert.equal(registerOctave("bass", 9), 1); // A1
  assert.equal(registerOctave("bass", 0), 2); // C2
});

test("loop regions repeat their pattern and loop tracks carry the sound", () => {
  const p = createProject("T", 140, 9, "minor");
  const loop = getLoop("trap-drums-a")!;
  const region = loopRegion(loop, p, 64, 8);
  assert.equal(region.start, 64);
  assert.equal(region.length, 8 * STEPS_PER_BAR);
  assert.equal(region.loopLength, loopSteps(loop));
  assert.equal(regionEnd(p, region), 64 + 128);
  const track = loopTrack(loop, 0);
  assert.equal(track.kind, "drums");
  assert.equal(track.instrument, "trap-999");
  assert.ok(loopFitsTrack(loop, track));
  assert.ok(!loopFitsTrack(loop, createTrack("keys", 1)));
  const keys = getLoop("trap-chords")!;
  assert.equal(loopTrackKind(keys), "keys");
  const keysTrack = loopTrack(keys, 1);
  assert.equal(keysTrack.instrument, "dusty-ep");
  assert.equal(keysTrack.fx.preset, "keys-wide");
});

test("song starters build a 16-bar arrangement that survives a save", () => {
  for (const pack of LOOP_PACKS) {
    const p = createStarter(pack.id);
    assert.equal(p.bpm, pack.bpm);
    assert.equal(p.root, pack.root);
    assert.equal(p.tracks.length, 4);
    assert.deepEqual(p.tracks.map((t) => t.name), ["Drums", "Bass", "Chords", "Melody"]);
    assert.equal(contentEndStep(p), 16 * STEPS_PER_BAR);
    assert.ok(p.lengthBars >= 18);
    for (const t of p.tracks) assert.ok(t.regions.length >= 1, `${pack.id} ${t.name}`);
    assert.deepEqual(parseProject(serializeProject(p)), p);
  }
  const demo = createDemoProject();
  assert.equal(demo.name, "Midnight 999 (Demo)");
  assert.equal(demo.bpm, 140);
  assert.equal(createStarter("nope").bpm, LOOP_PACKS[0].bpm);
});
