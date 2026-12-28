import test from "node:test";
import assert from "node:assert/strict";
import { BANDS, type Box, VIDEO_FPS, VIDEO_LOOKS, VIDEO_SHAPES, clipOf, planVideo, readMotion, videoBits } from "./dawVideo.ts";

const RATE = 44100;
const tone = (hz: number, sec: number, a = 0.5) => Float32Array.from({ length: Math.round(sec * RATE) }, (_, i) => a * Math.sin((2 * Math.PI * hz * i) / RATE));
const now = async () => undefined;
const loudest = (row: Uint8Array) => row.indexOf(Math.max(...row));

test("low notes move the low bands, high ones the high bands", async () => {
  const at = async (hz: number) => {
    const m = await readMotion([tone(hz, 1)], RATE, 0, 1, now);
    return { band: loudest(m.bands.subarray(15 * BANDS, 16 * BANDS)), bass: m.bass[15] };
  };
  const low = await at(60);
  const mid = await at(1000);
  const high = await at(8000);
  assert.ok(low.band < 8 && mid.band > low.band + 10 && high.band > mid.band + 8, `${low.band} ${mid.band} ${high.band}`);
  assert.ok(low.bass > 200 && high.bass < 40, `${low.bass} ${high.bass}`);
});

test("thirty frames a second, for as long as the clip is", async () => {
  const m = await readMotion([tone(200, 2), tone(200, 2)], RATE, 0.5, 1.21, now);
  assert.equal(m.fps, VIDEO_FPS);
  assert.equal(m.frames, 37);
  assert.equal(m.bands.length, 37 * BANDS);
});

test("a quiet mix fills the picture as well as a loud one, and silence is still", async () => {
  const loud = await readMotion([tone(300, 1, 0.9)], RATE, 0, 1, now);
  const quiet = await readMotion([tone(300, 1, 0.05)], RATE, 0, 1, now);
  assert.ok(Math.abs(Math.max(...loud.bands) - Math.max(...quiet.bands)) < 12);
  const none = await readMotion([new Float32Array(RATE)], RATE, 0, 1, now);
  assert.ok(none.bands.every((v) => v === 0) && none.bass.every((v) => v === 0));
});

test("a hit rises at once and falls away softly", async () => {
  const x = new Float32Array(RATE * 2);
  x.set(tone(80, 0.1, 0.9), RATE);
  const m = await readMotion([x], RATE, 0, 2, now);
  const v = (f: number) => Math.max(...m.bands.subarray(f * BANDS, (f + 1) * BANDS));
  assert.ok(v(26) < 20 && v(31) > 200, `${v(26)} ${v(31)}`);
  assert.ok(v(38) > 20 && v(38) < v(33) && v(58) < 12, `${v(33)} ${v(38)} ${v(58)}`);
});

test("which part of the song is filmed", () => {
  assert.deepEqual(clipOf(120, 40, 30), { from: 40, seconds: 30 });
  assert.deepEqual(clipOf(120, 110, 30), { from: 90, seconds: 30 });
  assert.deepEqual(clipOf(20, 5, 30), { from: 0, seconds: 20 });
  assert.deepEqual(clipOf(120, 40, null), { from: 0, seconds: 120 });
});

test("a long video is made smaller, so it still fits in Nexus Drive", () => {
  assert.equal(videoBits(15), 8_000_000);
  for (const sec of [60, 120, 180, 240]) assert.ok(((videoBits(sec) + 256_000) * sec) / 8 <= 46_000_100, `${sec} s`);
  assert.equal(videoBits(100_000), 900_000);
});

const inside = (b: Box, w: number, h: number) => b.x >= 0 && b.y >= 0 && b.x + b.w <= w + 0.01 && b.y + b.h <= h + 0.01;
const apart = (a: Box, b: Box) => a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
for (const s of VIDEO_SHAPES)
  for (const l of VIDEO_LOOKS)
    for (const pic of [false, true])
      test(`everything has its place: ${s.label}, ${l.label}${pic ? ", with a picture" : ""}`, () => {
        const p = planVideo(s.id, l.id, pic);
        assert.equal(p.w, s.w);
        assert.equal(p.h, s.h);
        for (const b of [p.piece, p.text, p.picture]) if (b) assert.ok(inside(b, s.w, s.h), JSON.stringify(b));
        assert.ok(apart(p.piece, p.text), "the words are clear of what moves");
        assert.equal(!!p.picture, pic);
        if (p.picture) {
          assert.equal(Math.round(p.picture.w), Math.round(p.picture.h));
          assert.ok(apart(p.picture, p.text));
          if (l.id !== "ring") assert.ok(apart(p.picture, p.piece));
        }
        // what the apps' own buttons and captions cover on a tall video: the lowest fifth
        if (s.id === "tall") assert.ok(p.text.y + p.text.h <= s.h * 0.8, "above the captions of the app it is posted in");
      });
