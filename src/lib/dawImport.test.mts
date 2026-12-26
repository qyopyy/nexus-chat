import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAIN_LINES_MAX, chainParts, readChain } from "./dawImport.ts";
import { defaultFx } from "./daw.ts";
import { rackModules } from "./dawPresets.ts";

test("chainParts: one effect per line, or strung together; numbering and bullets go", () => {
  assert.deepEqual(chainParts("01 Graphic EQ / EQ3-M (clean vocal cut & presence)\n02 TechLab BA-2A (warm optical vocal leveling)\n03 DeEsser"), [
    "Graphic EQ / EQ3-M (clean vocal cut & presence)",
    "TechLab BA-2A (warm optical vocal leveling)",
    "DeEsser",
  ]);
  assert.deepEqual(chainParts("AutoPitch → EQ -> Compressor > Reverb | Delay; Chorus"), ["AutoPitch", "EQ", "Compressor", "Reverb", "Delay", "Chorus"]);
  assert.deepEqual(chainParts("- Reverb 30%\n• Delay 1/8\n1. EQ\n2) Compressor"), ["Reverb 30%", "Delay 1/8", "EQ", "Compressor"]);
  // A comma starts a new effect only when an effect follows it.
  assert.deepEqual(chainParts("Compressor, 8 dB of reduction, fast\nEQ, reverb, delay"), ["Compressor, 8 dB of reduction, fast", "EQ", "reverb", "delay"]);
  // …and two descriptions of the same effect stay one line.
  assert.deepEqual(chainParts("EQ bright, high-pass 120 Hz, reverb"), ["EQ bright, high-pass 120 Hz", "reverb"]);
  assert.deepEqual(chainParts("\n \n123\n---\n"), []);
  assert.equal(chainParts(Array.from({ length: 80 }, (_, i) => `Reverb ${i}`).join("\n")).length, CHAIN_LINES_MAX);
});

test("readChain: a typical BandLab-style vocal chain becomes the nearest rack", () => {
  const r = readChain("AutoPitch Modern Rap 100%\nNoise Gate\nGraphic EQ (bright, high-pass 140 Hz)\nDeEsser\nCompressor heavy\nTape Simulator\nStudio Reverb 30%\nFilter Echo 1/8 20%");
  const fx = r.fx;
  assert.equal(fx.tuneOn, true);
  assert.equal(fx.tuneStyle, "hard");
  assert.equal(fx.tuneAmt, 1);
  assert.equal(fx.tuneSpeed, 0);
  assert.ok(Math.abs(fx.lowCut - 0.6045) < 0.01, String(fx.lowCut)); // 140 Hz on the low-cut knob
  assert.ok(fx.eqHigh > 0.25);
  assert.deepEqual([fx.compOn, fx.compAmt], [true, 0.8]);
  assert.deepEqual([fx.driveOn, fx.driveAmt], [true, 0.22]);
  assert.deepEqual([fx.reverbOn, fx.reverbAmt, fx.reverbType], [true, 0.3, "plate"]);
  assert.deepEqual([fx.delayOn, fx.delayAmt, fx.delayDiv], [true, 0.2, "1/8"]);
  assert.equal(fx.preset, "");
  assert.deepEqual([fx.gateOn, fx.gateAmt, fx.deessOn, fx.deessAmt], [true, 0.4, true, 0.5]);
  assert.deepEqual(rackModules(fx), ["AutoPitch", "Noise remover", "EQ", "De-esser", "Compressor", "Drive", "Delay", "Reverb"]);
  assert.equal(r.used, 8);
  assert.equal(r.lines.length, 8);
  assert.equal(r.link, null);
  // Each line says what it became.
  const byText = Object.fromEntries(r.lines.map((l) => [l.text, l]));
  assert.equal(byText["Noise Gate"].module, "Noise remover");
  assert.equal(byText["DeEsser"].module, "De-esser");
  assert.equal(byText["Graphic EQ (bright, high-pass 140 Hz)"].module, "EQ");
  assert.match(byText["Graphic EQ (bright, high-pass 140 Hz)"].note, /^low cut near 140 Hz, brighter top$/);
  assert.equal(byText["Filter Echo 1/8 20%"].module, "Delay");
  assert.match(byText["Filter Echo 1/8 20%"].note, /^1\/8, 20% wet$/);
  assert.equal(byText["Tape Simulator"].module, "Drive");
});

test("readChain: styles, times, spaces and amounts are read from the words", () => {
  const one = (t: string) => readChain(t).fx;
  assert.equal(one("Auto-Tune natural").tuneStyle, "natural");
  assert.equal(one("autotune robot").tuneStyle, "robot");
  assert.equal(one("AutoPitch Duet").tuneStyle, "duet");
  assert.equal(one("Harmonizer").tuneStyle, "duet");
  assert.equal(one("pitch correction, chromatic, 60%").tuneKey, "chromatic");
  assert.equal(one("pitch correction, chromatic, 60%").tuneAmt, 0.6);
  assert.equal(one("Auto-Tune retune 50 ms").tuneSpeed, 0.2);
  assert.equal(one("Tape Delay dotted eighth").delayDiv, "1/8d");
  assert.equal(one("Tape Delay dotted eighth").driveOn, false); // a tape delay is a delay, not tape
  assert.equal(one("slapback").delayDiv, "1/16");
  assert.equal(one("slapback").delayFb, 0.1);
  assert.equal(one("Delay 1/4 feedback 50%").delayFb, 0.5);
  assert.equal(one("delay 309 ms").delayDiv, "1/8d");
  assert.equal(one("Large Hall reverb 49%").reverbType, "hall");
  assert.equal(one("Large Hall reverb 49%").reverbAmt, 0.49);
  assert.equal(one("small room").reverbType, "room");
  assert.equal(one("Plate").reverbType, "plate");
  assert.equal(one("Fuzz").driveAmt, 0.7);
  assert.equal(one("Distortion mix 40").driveAmt, 0.4);
  assert.equal(one("Overdrive").driveAmt, 0.5);
  assert.equal(one("Overdrive light").driveAmt, 0.22);
  assert.equal(one("a touch of distortion").driveAmt, 0.22);
  assert.equal(one("Doubler").chorusAmt, 0.5);
  assert.equal(one("telephone filter").cutoff, 0.62);
  assert.ok(Math.abs(one("low-pass 2 kHz").cutoff - 0.5615) < 0.01);
  assert.equal(one("Limiter").compAmt, 0.8);
  assert.equal(one("noise remover 70%").gateAmt, 0.7);
  assert.equal(one("De-esser light").deessAmt, 0.3);
  // Two of the same effect: the stronger setting stays, the first one's kind stays.
  const two = readChain("Reverb plate 10%\nHall reverb 35%");
  assert.deepEqual([two.fx.reverbType, two.fx.reverbAmt], ["plate", 0.35]);
  assert.match(two.lines[1].note, /added to the one above/);
});

test("readChain: a link is not a recipe, and nothing is fetched", () => {
  const r = readChain("https://www.bandlab.com/effect-presets/5e0b432ef5b74930a512503670fe7f54-e79ca3667c274b06867d5ad068e66c7e-1ed2a483e27e45acbb7b5c73eb794497-user");
  assert.equal(r.link, "BandLab");
  assert.equal(r.used, 0);
  assert.deepEqual(r.lines, []);
  assert.deepEqual(r.fx, { ...defaultFx(), preset: "" });
  const mixed = readChain("my preset https://example.com/x\nReverb");
  assert.equal(mixed.link, "that site");
  assert.equal(mixed.used, 1);
  assert.equal(readChain("https://soundtrap.com/preset/1").link, "Soundtrap");
  // A site that only looks like BandLab is not called BandLab.
  assert.equal(readChain("https://bandlab.com.evil.example/effect-presets/1").link, "that site");
});

test("readChain: words it does not know are left out, and the rack stays valid", () => {
  const r = readChain("Sparkle Dust 3000\nvocoder\ntremolo\n\nEQ");
  assert.deepEqual(
    r.lines.map((l) => l.module),
    [null, null, null, "EQ"],
  );
  assert.match(r.lines[0].note, /Not an effect this studio knows/);
  assert.equal(r.lines[1].note, "999 Studio has no vocoder: left out");
  assert.equal(r.lines[2].note, "999 Studio has no tremolo, vibrato or auto-pan: left out");
  assert.equal(r.used, 1);
  assert.deepEqual(readChain("").lines, []);
  assert.deepEqual(readChain("   ").fx, { ...defaultFx(), preset: "" });
  // Out-of-range numbers are held to the knob's range.
  assert.equal(readChain("Reverb 250%").fx.reverbAmt, 1);
  assert.equal(readChain("Delay feedback 99%").fx.delayFb, 0.9);
});
