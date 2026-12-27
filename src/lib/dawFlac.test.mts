// The FLAC encoder against a decoder written here from the format's description, not from the encoder.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { encodeWav } from "./daw.ts";
import { Md5, crc8, crc16, encodeFlac } from "./dawFlac.ts";

const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

interface Decoded {
  rate: number;
  bits: number;
  channels: number[][];
  md5: string;
  tags: string[];
  kinds: Set<string>;
  assignments: Set<number>;
}

function decode(data: Uint8Array): Decoded {
  let bit = 0;
  const read = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++, bit++) v = v * 2 + ((data[bit >> 3] >> (7 - (bit & 7))) & 1);
    return v;
  };
  const signed = (n: number) => {
    const v = read(n);
    return v >= 2 ** (n - 1) ? v - 2 ** n : v;
  };
  assert.equal(String.fromCharCode(...data.subarray(0, 4)), "fLaC");
  bit = 32;
  let rate = 0;
  let nch = 0;
  let bits = 0;
  let total = 0;
  let md5 = "";
  const tags: string[] = [];
  for (let last = 0; !last; ) {
    last = read(1);
    const type = read(7);
    const len = read(24);
    const at = bit;
    if (type === 0) {
      assert.equal(len, 34);
      read(16 + 16 + 24 + 24);
      rate = read(20);
      nch = read(3) + 1;
      bits = read(5) + 1;
      total = read(36);
      md5 = Buffer.from(data.subarray(bit >> 3, (bit >> 3) + 16)).toString("hex");
    } else if (type === 4) {
      const v = new DataView(data.buffer, data.byteOffset + (at >> 3), len);
      let o = 4 + v.getUint32(0, true);
      const count = v.getUint32(o, true);
      o += 4;
      for (let i = 0; i < count; i++) {
        const l = v.getUint32(o, true);
        tags.push(new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + o + 4, l)));
        o += 4 + l;
      }
      assert.equal(o, len);
    }
    bit = at + len * 8;
  }
  const channels: number[][] = Array.from({ length: nch }, () => []);
  const kinds = new Set<string>();
  const assignments = new Set<number>();
  let frame = 0;
  while (channels[0].length < total) {
    const start = bit >> 3;
    assert.equal(read(16), 0xfff8, "frame sync");
    const bs = read(4);
    read(4);
    const asg = read(4);
    assignments.add(asg);
    assert.equal(read(3), bits === 24 ? 6 : 4);
    assert.equal(read(1), 0);
    const lead = read(8);
    let num = lead;
    if (lead >= 0x80) {
      let extra = 1;
      while (lead & (0x40 >> extra)) extra++;
      num = lead & (0x3f >> extra);
      for (let i = 0; i < extra; i++) num = num * 64 + (read(8) & 0x3f);
    }
    assert.equal(num, frame++, "frame number");
    const n = bs === 7 ? read(16) + 1 : 4096;
    assert.equal(bs === 7 || bs === 12, true);
    const headEnd = bit >> 3;
    assert.equal(read(8), crc8(data.subarray(start, headEnd)), "header check");
    const subs: number[][] = [];
    for (let c = 0; c < nch; c++) {
      const bps = bits + ((asg === 8 && c === 1) || (asg === 9 && c === 0) || (asg === 10 && c === 1) ? 1 : 0);
      assert.equal(read(1), 0);
      const type = read(6);
      assert.equal(read(1), 0);
      const x: number[] = [];
      if (type === 0) {
        kinds.add("constant");
        const v = signed(bps);
        for (let i = 0; i < n; i++) x.push(v);
      } else if (type === 1) {
        kinds.add("verbatim");
        for (let i = 0; i < n; i++) x.push(signed(bps));
      } else {
        const lpc = type >= 32;
        const order = lpc ? type - 31 : type - 8;
        kinds.add(lpc ? "lpc" : `fixed${order}`);
        for (let i = 0; i < order; i++) x.push(signed(bps));
        let shift = 0;
        let coefs = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]][lpc ? 0 : order];
        if (lpc) {
          const prec = read(4) + 1;
          shift = signed(5);
          coefs = Array.from({ length: order }, () => signed(prec));
        }
        const method = read(2);
        const po = read(4);
        for (let p = 0; p < 1 << po; p++) {
          const k = read(method === 1 ? 5 : 4);
          assert.notEqual(k, method === 1 ? 31 : 15, "no escape codes are written");
          for (let i = p === 0 ? order : 0; i < n >> po; i++) {
            let q = 0;
            while (read(1) === 0) q++;
            const u = q * 2 ** k + read(k);
            const e = u % 2 === 0 ? u / 2 : -(u + 1) / 2;
            let sum = 0;
            for (let j = 0; j < order; j++) sum += coefs[j] * x[x.length - 1 - j];
            x.push(e + Math.floor(sum / 2 ** shift));
          }
        }
      }
      subs.push(x);
    }
    bit = Math.ceil(bit / 8) * 8;
    const end = bit >> 3;
    assert.equal(read(16), crc16(data.subarray(start, end)), "frame check");
    for (let i = 0; i < n; i++) {
      let [a, b] = [subs[0][i], subs[1]?.[i] ?? 0];
      if (asg === 8) b = a - b;
      else if (asg === 9) a = a + b;
      else if (asg === 10) {
        const m = a * 2 + (Math.abs(b) % 2);
        a = (m + b) / 2;
        b = a - b;
      }
      channels[0].push(a);
      if (nch === 2) channels[1].push(b);
    }
  }
  assert.equal(bit >> 3, data.length, "nothing after the last frame");
  return { rate, bits, channels, md5, tags, kinds, assignments };
}

/** The samples a WAV of the same audio holds. */
function wavSamples(channels: Float32Array[], bits: 16 | 24): { chans: number[][]; pcm: Uint8Array } {
  const wav = encodeWav(channels, 44100, bits);
  const v = new DataView(wav.buffer);
  const step = bits / 8;
  const chans: number[][] = channels.map(() => []);
  for (let at = 44, c = 0; at < wav.length; at += step, c = (c + 1) % channels.length) chans[c].push(bits === 16 ? v.getInt16(at, true) : (v.getUint8(at) | (v.getUint8(at + 1) << 8) | (v.getInt8(at + 2) << 16)));
  return { chans, pcm: wav.subarray(44) };
}

let seed = 9;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 1073741824 - 1;
};
const song = (n: number) => {
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / 44100;
    const env = Math.exp(-((t * 4) % 1) * 5);
    const bass = Math.sin(2 * Math.PI * 55 * t) * 0.4;
    const keys = (Math.sin(2 * Math.PI * 440 * t) + Math.sin(2 * Math.PI * 554.4 * t)) * 0.12;
    l[i] = bass + keys + rnd() * 0.2 * env;
    r[i] = bass + keys * 0.6 + rnd() * 0.2 * env;
  }
  return [l, r];
};

for (const bits of [16, 24] as const) {
  test(`a stereo song survives ${bits}-bit FLAC sample for sample, and takes less room than the WAV`, async () => {
    const chans = song(4096 * 9 + 1234);
    const file = join(await encodeFlac(chans, 44100, bits, { tags: { TITLE: "Éjszakai út", BPM: "140", "bad=key": "x", EMPTY: "" } }));
    const got = decode(file);
    const want = wavSamples(chans, bits);
    assert.equal(got.rate, 44100);
    assert.equal(got.bits, bits);
    assert.deepEqual(got.channels, want.chans);
    assert.equal(got.md5, createHash("md5").update(want.pcm).digest("hex"));
    assert.deepEqual(got.tags, ["TITLE=Éjszakai út", "BPM=140"]);
    assert.ok(file.length < want.pcm.length * 0.85, `${file.length} of ${want.pcm.length}`);
    assert.ok(got.kinds.has("lpc"));
  });
}

test("silence, full scale, clipping, noise and very short takes all come back exactly", async () => {
  const square = Float32Array.from({ length: 9000 }, (_, i) => (i % 50 < 25 ? 1 : -1));
  const over = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 7) * 3);
  const noise = Float32Array.from({ length: 5000 }, () => rnd());
  const opposite = noise.map((v) => -v);
  const quietThenLoud = Float32Array.from({ length: 8192 }, (_, i) => (i < 6000 ? 0 : rnd()));
  const cases: Float32Array[][] = [
    [new Float32Array(10000)],
    [square, square.map((v) => -v)],
    [over],
    [noise, opposite],
    [noise, noise],
    [quietThenLoud, new Float32Array(8192)],
    ...[1, 2, 5, 15, 16, 17, 33, 4095, 4096, 4097].map((n) => [noise.slice(0, n), opposite.slice(0, n)]),
  ];
  const seen = new Set<string>();
  for (const chans of cases) {
    for (const bits of [16, 24] as const) {
      const got = decode(join(await encodeFlac(chans, 44100, bits)));
      assert.deepEqual(got.channels, wavSamples(chans, bits).chans, `${chans.length} channels, ${chans[0].length} samples, ${bits}-bit`);
      for (const k of got.kinds) seen.add(k);
    }
  }
  assert.ok(seen.has("constant"));
});

test("the side channel is used where the channels are alike", async () => {
  const [l] = song(4096 * 4);
  const r = l.map((v) => v * 0.98);
  const got = decode(join(await encodeFlac([l, r], 48000, 24)));
  assert.equal(got.rate, 48000);
  assert.ok([8, 9, 10].some((a) => got.assignments.has(a)));
});

test("frame numbers past 127 and progress", async () => {
  const seenRatios: number[] = [];
  const n = 4096 * 140;
  const quiet = Float32Array.from({ length: n }, (_, i) => Math.sin(i / 40) * 0.01);
  const got = decode(join(await encodeFlac([quiet], 44100, 16, { onProgress: (r) => seenRatios.push(r) })));
  assert.equal(got.channels[0].length, n);
  assert.equal(seenRatios.at(-1), 1);
});

test("an empty take is refused", async () => {
  await assert.rejects(encodeFlac([new Float32Array(0)], 44100, 16), /no audio/);
});

test("MD5 agrees with Node's for every length around a block edge", () => {
  for (const n of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 1000]) {
    const data = Uint8Array.from({ length: n }, (_, i) => (i * 7) & 255);
    const m = new Md5();
    m.update(data.subarray(0, n >> 1));
    m.update(data.subarray(n >> 1));
    assert.equal(Buffer.from(m.digest()).toString("hex"), createHash("md5").update(data).digest("hex"), `length ${n}`);
  }
});
