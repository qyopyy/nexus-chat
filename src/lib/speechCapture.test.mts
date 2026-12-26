import { test } from "node:test";
import assert from "node:assert/strict";
import { CAPTURE_RATE, Downsampler, PhraseDetector, encodeWav, looksLikeWav, wavSeconds } from "./speechCapture.ts";

/** A tone, as a stand-in for a voice: loud enough to count, with the given length. */
function tone(ms: number, rate = CAPTURE_RATE, level = 0.2, hz = 220): Float32Array {
  const out = new Float32Array(Math.round((rate * ms) / 1000));
  for (let i = 0; i < out.length; i++) out[i] = level * Math.sin((2 * Math.PI * hz * i) / rate);
  return out;
}
/** Room noise: quiet, never silent. */
function hush(ms: number, rate = CAPTURE_RATE, level = 0.002): Float32Array {
  const out = new Float32Array(Math.round((rate * ms) / 1000));
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    out[i] = level * ((seed / 0x3fffffff) - 1);
  }
  return out;
}
function join(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
/** Feed audio the way a microphone delivers it: in blocks of an odd size. */
function feed(d: PhraseDetector, audio: Float32Array, block = 2048): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < audio.length; i += block) out.push(...d.push(audio.slice(i, i + block)));
  return out;
}
const ms = (samples: Float32Array) => Math.round((samples.length / CAPTURE_RATE) * 1000);

test("Downsampler: 48 kHz and 44.1 kHz come down to 16 kHz, whatever the block size, and a tone survives", () => {
  for (const rate of [48000, 44100, 32000]) {
    const d = new Downsampler(rate);
    const input = tone(1000, rate, 0.5, 200);
    let n = 0;
    let peak = 0;
    for (let i = 0; i < input.length; i += 2048) {
      const out = d.push(input.slice(i, i + 2048));
      n += out.length;
      for (const v of out) peak = Math.max(peak, Math.abs(v));
    }
    assert.ok(Math.abs(n - 16000) <= 2, `${rate}: ${n} samples`);
    assert.ok(peak > 0.4 && peak <= 0.5, `${rate}: peak ${peak}`);
  }
  // Already at 16 kHz: passed through as it is.
  const same = tone(100);
  assert.equal(new Downsampler(16000).push(same), same);
  // A nonsense rate does not divide by zero.
  assert.equal(new Downsampler(0).push(same), same);
});

test("PhraseDetector: a phrase goes out when the talking stops, with its start kept and its silence cut", () => {
  const d = new PhraseDetector();
  const phrases = feed(d, join(hush(600), tone(1200), hush(1500)));
  assert.equal(phrases.length, 1);
  // The talk itself, a little before it, and a little after: not the long quiet around it.
  assert.ok(ms(phrases[0]) >= 1300 && ms(phrases[0]) <= 2100, `${ms(phrases[0])} ms`);
  assert.equal(d.speaking, false);
});

test("PhraseDetector: two phrases with a pause between them are two; a short gap inside one is not a pause", () => {
  const two = feed(new PhraseDetector(), join(hush(400), tone(900), hush(1000), tone(700), hush(1000)));
  assert.equal(two.length, 2);
  const one = feed(new PhraseDetector(), join(hush(400), tone(900), hush(300), tone(700), hush(1000)));
  assert.equal(one.length, 1);
  assert.ok(ms(one[0]) >= 1900, `${ms(one[0])} ms`);
});

test("PhraseDetector: silence, room noise and a click are never sent", () => {
  assert.equal(feed(new PhraseDetector(), hush(5000)).length, 0);
  assert.equal(feed(new PhraseDetector(), new Float32Array(CAPTURE_RATE * 3)).length, 0);
  // A click: loud for 60 ms.
  const click = new PhraseDetector();
  assert.equal(feed(click, join(hush(500), tone(60, CAPTURE_RATE, 0.8), hush(1500))).length, 0);
  assert.equal(click.flush(), null);
  // A noisy room is a higher floor, not speech.
  assert.equal(feed(new PhraseDetector(), hush(6000, CAPTURE_RATE, 0.009)).length, 0);
});

test("PhraseDetector: someone who keeps talking is sent in pieces, and flush sends what is being said", () => {
  const d = new PhraseDetector({ maxSeconds: 4 });
  const phrases = feed(d, join(hush(300), tone(9500)));
  assert.equal(phrases.length, 2);
  assert.ok(phrases.every((p) => ms(p) <= 4000));
  assert.equal(d.speaking, true);
  const last = d.flush();
  assert.ok(last && ms(last) >= 1000, `${last ? ms(last) : 0} ms`);
  assert.equal(d.speaking, false);
  // Nothing more to flush, and the detector can be used again.
  assert.equal(d.flush(), null);
  assert.equal(feed(d, join(hush(300), tone(800), hush(1000))).length, 1);
});

test("encodeWav: a 16-bit mono 16 kHz file with the samples in it", () => {
  const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1, -1, 2]));
  const view = new DataView(wav.buffer);
  assert.equal(wav.length, 44 + 12);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), "WAVE");
  assert.equal(view.getUint32(4, true), 36 + 12);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 12);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => view.getInt16(44 + i * 2, true)), [0, 16384, -16384, 32767, -32768, 32767]);
  assert.equal(looksLikeWav(wav), true);
  assert.equal(looksLikeWav(new Uint8Array(44)), false);
  assert.equal(looksLikeWav(new Uint8Array(10)), false);
  assert.equal(wavSeconds(44 + 32000), 1);
  assert.equal(wavSeconds(10), 0);
});
