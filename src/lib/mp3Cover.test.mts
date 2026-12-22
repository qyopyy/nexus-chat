import assert from "node:assert/strict";
import test from "node:test";
import { embedMp3Cover, extractMp3Cover, intToSyncsafe, parseId3v2, syncsafeToInt } from "./mp3Cover.ts";

const enc = new TextEncoder();
/** Fake MP3 audio payload: frame sync bytes + filler. */
const AUDIO = new Uint8Array([0xff, 0xfb, 0x90, 0x00, ...new Array(200).fill(7)]);
const IMG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);

function fakeTag(version: 3 | 4, frames: { id: string; body: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const f of frames) {
    const head = new Uint8Array(10);
    head.set(enc.encode(f.id), 0);
    if (version === 4) head.set(intToSyncsafe(f.body.length), 4);
    else {
      head[6] = (f.body.length >>> 24) & 0xff;
      head[7] = (f.body.length >>> 16) & 0xff;
      head[8] = (f.body.length >>> 8) & 0xff;
      head[9] = f.body.length & 0xff;
    }
    parts.push(head, f.body);
  }
  const bodyLen = parts.reduce((n, p) => n + p.length, 0);
  const header = new Uint8Array(10);
  header.set(enc.encode("ID3"), 0);
  header[3] = version;
  header.set(intToSyncsafe(bodyLen), 6);
  const out = new Uint8Array(10 + bodyLen + AUDIO.length);
  out.set(header, 0);
  let p = 10;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  out.set(AUDIO, p);
  return out;
}

test("syncsafe ints round-trip", () => {
  for (const n of [0, 127, 128, 16383, 1_000_000, 268_435_455]) {
    assert.equal(syncsafeToInt(intToSyncsafe(n)), n);
  }
});

test("embed into a tagless MP3 adds a v2.3 tag and keeps the audio bytes", () => {
  const out = embedMp3Cover(AUDIO, IMG, "image/jpeg");
  assert.equal(new TextDecoder().decode(out.subarray(0, 3)), "ID3");
  assert.equal(out[3], 3);
  const tag = parseId3v2(out)!;
  assert.ok(tag);
  assert.deepEqual([...out.subarray(tag.totalSize)], [...AUDIO]);
  const cover = extractMp3Cover(out);
  assert.equal(cover?.mime, "image/jpeg");
  assert.deepEqual([...cover!.data], [...IMG]);
});

test("embed preserves existing frames and the tag version", () => {
  const src = fakeTag(4, [{ id: "TIT2", body: new Uint8Array([3, ...enc.encode("My Song")]) }]);
  const out = embedMp3Cover(src, IMG, "image/png");
  const tag = parseId3v2(out)!;
  assert.equal(tag.version, 4);
  assert.ok(tag.frames.some((f) => f.id === "TIT2"));
  assert.equal(tag.frames.filter((f) => f.id === "APIC").length, 1);
  assert.equal(extractMp3Cover(out)?.mime, "image/png");
  assert.deepEqual([...out.subarray(tag.totalSize)], [...AUDIO]);
});

test("embedding twice replaces the cover instead of stacking APIC frames", () => {
  const once = embedMp3Cover(AUDIO, IMG, "image/jpeg");
  const img2 = new Uint8Array([9, 9, 9]);
  const twice = embedMp3Cover(once, img2, "image/jpeg");
  const tag = parseId3v2(twice)!;
  assert.equal(tag.frames.filter((f) => f.id === "APIC").length, 1);
  assert.deepEqual([...extractMp3Cover(twice)!.data], [...img2]);
});

test("no tag → parse and extract return null", () => {
  assert.equal(parseId3v2(AUDIO), null);
  assert.equal(extractMp3Cover(AUDIO), null);
});

test("an extended-header tag is refused, not mangled", () => {
  const bad = new Uint8Array(AUDIO);
  const withHeader = new Uint8Array(10 + AUDIO.length);
  withHeader.set(enc.encode("ID3"), 0);
  withHeader[3] = 3;
  withHeader[5] = 0x40;
  withHeader.set(intToSyncsafe(0), 6);
  withHeader.set(AUDIO, 10);
  void bad;
  assert.throws(() => embedMp3Cover(withHeader, IMG, "image/jpeg"), /extended ID3 header/);
});
