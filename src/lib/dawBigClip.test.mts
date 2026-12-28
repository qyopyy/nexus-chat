import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodeWav } from "./daw.ts";
import { asFlac, tooLargeNote, wavFormat, wavSamples } from "./dawBigClip.ts";

const RATE = 44100;
const song = (sec: number, seed = 3): Float32Array => {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 1073741823.5 - 1;
  return Float32Array.from({ length: Math.round(sec * RATE) }, (_, i) => 0.6 * Math.sin((2 * Math.PI * 110 * i) / RATE) + 0.25 * Math.sin((2 * Math.PI * 331 * i) / RATE) + 0.02 * rnd());
};
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

for (const bits of [16, 24] as const) {
  test(`a ${bits}-bit WAV comes back sample for sample`, async () => {
    const l = song(1);
    const r = song(1, 9);
    const wav = encodeWav([l, r], RATE, bits);
    const f = wavFormat(view(wav), wav.length);
    assert.deepEqual({ ...f }, { rate: RATE, channels: 2, bits, float: false, at: 44, bytes: wav.length - 44 });
    const out = [new Float32Array(RATE), new Float32Array(RATE)];
    assert.equal(wavSamples(view(wav.slice(44)), f!, out, 0), RATE);
    // written again it is the same file: nothing was lost on the way
    assert.deepEqual(encodeWav(out, RATE, bits), wav);
  });
}

test("float WAVs, more channels and a header with extras", () => {
  const n = 100;
  const b = new Uint8Array(12 + 8 + 40 + 8 + 6 + 8 + n * 3 * 4);
  const v = view(b);
  const put = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  put(0, "RIFF"); v.setUint32(4, b.length - 8, true); put(8, "WAVE");
  put(12, "LIST"); v.setUint32(16, 5, true); // an odd length is padded
  let o = 26;
  put(o, "fmt "); v.setUint32(o + 4, 40, true); v.setUint16(o + 8, 0xfffe, true); v.setUint16(o + 10, 3, true); v.setUint32(o + 12, 48000, true); v.setUint16(o + 22, 32, true); v.setUint16(o + 32, 3, true);
  o += 48;
  put(o, "data"); v.setUint32(o + 4, n * 12, true);
  for (let i = 0; i < n * 3; i++) if (o + 8 + i * 4 + 4 <= b.length) v.setFloat32(o + 8 + i * 4, i % 3 === 1 ? 1.5 : 0.25, true);
  const f = wavFormat(v, b.length);
  assert.equal(f?.float, true);
  assert.equal(f?.channels, 3);
  assert.equal(f?.rate, 48000);
  const out = [new Float32Array(n), new Float32Array(n)];
  wavSamples(new DataView(b.buffer, f!.at, 12 * 10), f!, out, 5);
  assert.equal(out[0][5], 0.25);
  assert.equal(out[1][5], 1, "over full scale is held at it");
});

test("what isn't a WAV is left alone", async () => {
  assert.equal(wavFormat(view(new Uint8Array(100)), 100), null);
  assert.equal(await asFlac(new Blob([new Uint8Array(5000)])), null);
  assert.equal(await asFlac(new Blob(["RIFF1234WAVEfmt "])), null);
});

test("as FLAC it is smaller, and the same sound", async () => {
  const l = song(6);
  const r = song(6, 21);
  const wav = encodeWav([l, r], RATE, 24);
  const flac = await asFlac(new Blob([wav as BlobPart], { type: "audio/wav" }));
  assert.equal(flac?.type, "audio/flac");
  assert.ok(flac!.size < wav.length * 0.85, `${flac!.size} of ${wav.length}`);
  const less = await asFlac(new Blob([wav as BlobPart]), wav.length * 0.6);
  assert.ok(less && less.size < wav.length * 0.6, "in 16 bits when 24 don't fit");
  assert.equal(await asFlac(new Blob([wav as BlobPart]), wav.length * 0.6, true), null, "not when it has to be the same recording");
  assert.equal(await asFlac(new Blob([wav as BlobPart]), 1000), null);
  if (spawnSync("ffmpeg", ["-version"]).status !== 0) return; // only where ffmpeg is installed
  const dir = mkdtempSync(join(tmpdir(), "bigclip-"));
  try {
    writeFileSync(join(dir, "a.wav"), wav);
    writeFileSync(join(dir, "a.flac"), new Uint8Array(await flac!.arrayBuffer()));
    const raw = (name: string) => {
      spawnSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, name), "-f", "s24le", join(dir, `${name}.raw`)]);
      return readFileSync(join(dir, `${name}.raw`));
    };
    assert.ok(raw("a.wav").equals(raw("a.flac")), "bit for bit");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("what is said when one stays behind", () => {
  assert.match(tooLargeNote("Night drive", 62 * 1048576), /“Night drive” is in your account, except a recording of 62 MB/);
  assert.match(tooLargeNote("Night drive", 1, 3), /except 3 recordings/);
});
