// 999 Studio — FLAC encoder (1.110.0).
//
// The same samples as the studio's WAV export in about half the bytes, with
// nothing lost: decode the FLAC and you have that WAV's audio, sample for
// sample. It is why a song too long for a WAV in Nexus Drive still fits there
// at full quality. Written for this app from the format's description
// (RFC 9639); no library, no DOM, so it runs in the tests.
//
// What it does per block of 4096 samples: left/right, left/side, side/right or
// mid/side (whichever is smallest), a fixed predictor (order 0-4) or an
// 8th-order linear predictor, and partitioned Rice coding of what is left.
// The stream carries the MD5 of the audio, so `flac -t` can check a file.

const BLOCK = 4096;
const LPC_ORDER = 8;
const LPC_PRECISION = 14;
const MAX_PARTITION_ORDER = 5;

export interface FlacOptions {
  /** Vorbis comments: TITLE, ARTIST, BPM… */
  tags?: Record<string, string>;
  /** 0..1, called about ten times a second */
  onProgress?: (ratio: number) => void;
}

// ---------------------------------------------------------------------------
// Bits

class BitWriter {
  private buf: Uint8Array;
  private pos = 0;
  private acc = 0;
  private used = 0;

  constructor(size: number) {
    this.buf = new Uint8Array(size);
  }

  private room(extra: number) {
    if (this.pos + extra <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.pos + extra));
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
  }

  /** The low `n` bits of `v` (0..24 at once: the accumulator never holds more than 31). */
  private few(v: number, n: number) {
    this.acc = (this.acc << n) | (v & (n === 0 ? 0 : 0xffffffff >>> (32 - n)));
    this.used += n;
    while (this.used >= 8) {
      this.used -= 8;
      this.buf[this.pos++] = (this.acc >>> this.used) & 0xff;
    }
    this.acc &= (1 << this.used) - 1;
  }

  put(v: number, n: number) {
    this.room(8);
    if (n > 16) {
      this.few(v >>> 16, n - 16);
      this.few(v & 0xffff, 16);
    } else this.few(v, n);
  }

  /** `q` zero bits and a one. */
  unary(q: number) {
    this.room((q >>> 3) + 8);
    let left = q;
    while (left >= 16) {
      this.few(0, 16);
      left -= 16;
    }
    this.few(1, left + 1);
  }

  align() {
    if (this.used > 0) this.few(0, 8 - this.used);
  }

  /** The bytes so far (only meaningful after align()). */
  bytes(): Uint8Array {
    return this.buf.subarray(0, this.pos);
  }

  get length() {
    return this.pos;
  }

  reset() {
    this.pos = 0;
    this.acc = 0;
    this.used = 0;
  }
}

const CRC8 = (() => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let b = 0; b < 8; b++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
    t[i] = c;
  }
  return t;
})();

const CRC16 = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 8;
    for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff;
    t[i] = c;
  }
  return t;
})();

export function crc8(data: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < data.length; i++) c = CRC8[c ^ data[i]];
  return c;
}

export function crc16(data: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < data.length; i++) c = ((c << 8) & 0xffff) ^ CRC16[(c >>> 8) ^ data[i]];
  return c;
}

// ---------------------------------------------------------------------------
// MD5 (of the audio, for the stream's own check)

const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const MD5_K = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0);

export class Md5 {
  private h = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]);
  private block = new Uint8Array(64);
  private words = new Int32Array(16);
  private fill = 0;
  private total = 0;

  update(data: Uint8Array) {
    this.total += data.length;
    let i = 0;
    while (i < data.length) {
      const n = Math.min(64 - this.fill, data.length - i);
      this.block.set(data.subarray(i, i + n), this.fill);
      this.fill += n;
      i += n;
      if (this.fill === 64) {
        this.round();
        this.fill = 0;
      }
    }
  }

  private round() {
    const { block, words, h } = this;
    for (let i = 0; i < 16; i++) words[i] = block[i * 4] | (block[i * 4 + 1] << 8) | (block[i * 4 + 2] << 16) | (block[i * 4 + 3] << 24);
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      const r = i >> 4;
      if (r === 0) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (r === 1) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) & 15;
      } else if (r === 2) {
        f = b ^ c ^ d;
        g = (3 * i + 5) & 15;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) & 15;
      }
      const x = (a + f + MD5_K[i] + words[g]) | 0;
      const s = MD5_S[r * 4 + (i & 3)];
      a = d;
      d = c;
      c = b;
      b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    h[0] = (h[0] + a) | 0;
    h[1] = (h[1] + b) | 0;
    h[2] = (h[2] + c) | 0;
    h[3] = (h[3] + d) | 0;
  }

  digest(): Uint8Array {
    const bytes = this.total;
    const pad = new Uint8Array((this.fill < 56 ? 56 : 120) - this.fill + 8);
    pad[0] = 0x80;
    const v = new DataView(pad.buffer);
    v.setUint32(pad.length - 8, (bytes * 8) >>> 0, true);
    v.setUint32(pad.length - 4, Math.floor(bytes / 536870912) >>> 0, true);
    this.update(pad);
    const out = new Uint8Array(16);
    const o = new DataView(out.buffer);
    for (let i = 0; i < 4; i++) o.setInt32(i * 4, this.h[i], true);
    return out;
  }
}

// ---------------------------------------------------------------------------
// Prediction

/** The fixed predictor (order 0-4) whose leftovers are smallest over this block. */
function bestFixed(x: Int32Array, n: number): { order: number; sum: number } {
  if (n < 5) return { order: 0, sum: Number.POSITIVE_INFINITY };
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let p0 = x[3];
  let p1 = x[3] - x[2];
  let p2 = p1 - (x[2] - x[1]);
  let p3 = p2 - (x[2] - x[1] - (x[1] - x[0]));
  for (let i = 4; i < n; i++) {
    const e0 = x[i];
    const e1 = e0 - p0;
    const e2 = e1 - p1;
    const e3 = e2 - p2;
    const e4 = e3 - p3;
    s0 += e0 < 0 ? -e0 : e0;
    s1 += e1 < 0 ? -e1 : e1;
    s2 += e2 < 0 ? -e2 : e2;
    s3 += e3 < 0 ? -e3 : e3;
    s4 += e4 < 0 ? -e4 : e4;
    p0 = e0;
    p1 = e1;
    p2 = e2;
    p3 = e3;
  }
  const sums = [s0, s1, s2, s3, s4];
  let order = 0;
  for (let i = 1; i < 5; i++) if (sums[i] < sums[order]) order = i;
  return { order, sum: sums[order] };
}

function fixedResidual(x: Int32Array, n: number, order: number, out: Int32Array) {
  for (let i = order; i < n; i++) {
    switch (order) {
      case 0:
        out[i] = x[i];
        break;
      case 1:
        out[i] = x[i] - x[i - 1];
        break;
      case 2:
        out[i] = x[i] - 2 * x[i - 1] + x[i - 2];
        break;
      case 3:
        out[i] = x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3];
        break;
      default:
        out[i] = x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4];
    }
  }
}

interface Lpc {
  coefs: Int32Array;
  shift: number;
}

const windows = new Map<number, Float64Array>();
function windowFor(n: number): Float64Array {
  let w = windows.get(n);
  if (!w) {
    w = new Float64Array(n);
    // a flat middle with raised-cosine ends: keeps most of the block, no hard edge
    const edge = Math.max(1, Math.floor(n / 4));
    for (let i = 0; i < n; i++) {
      const d = Math.min(i, n - 1 - i);
      w[i] = d >= edge ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (d + 0.5)) / edge);
    }
    if (windows.size > 8) windows.clear();
    windows.set(n, w);
  }
  return w;
}

/** An 8th-order linear predictor for this block with whole-number coefficients. Null when the block gives nothing to predict. */
function linearPredictor(x: Int32Array, n: number, work: Float64Array): Lpc | null {
  if (n <= LPC_ORDER * 4) return null;
  const w = windowFor(n);
  for (let i = 0; i < n; i++) work[i] = x[i] * w[i];
  const r = new Float64Array(LPC_ORDER + 1);
  for (let lag = 0; lag <= LPC_ORDER; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += work[i] * work[i - lag];
    r[lag] = s;
  }
  if (!(r[0] > 0)) return null;
  const a = new Float64Array(LPC_ORDER);
  const t = new Float64Array(LPC_ORDER);
  let err = r[0];
  for (let i = 0; i < LPC_ORDER; i++) {
    let k = r[i + 1];
    for (let j = 0; j < i; j++) k -= a[j] * r[i - j];
    k /= err;
    if (!Number.isFinite(k)) return null;
    t.set(a);
    a[i] = k;
    for (let j = 0; j < i; j++) a[j] = t[j] - k * t[i - 1 - j];
    err *= 1 - k * k;
    if (!(err > 0)) return null;
  }
  let top = 0;
  for (let i = 0; i < LPC_ORDER; i++) top = Math.max(top, Math.abs(a[i]));
  if (!(top > 0)) return null;
  const limit = (1 << (LPC_PRECISION - 1)) - 1;
  const shift = Math.min(15, Math.max(0, LPC_PRECISION - 1 - (Math.floor(Math.log2(top)) + 1)));
  const coefs = new Int32Array(LPC_ORDER);
  let carry = 0; // what rounding one coefficient lost goes to the next
  for (let i = 0; i < LPC_ORDER; i++) {
    const v = a[i] * (1 << shift) + carry;
    const q = Math.max(-limit - 1, Math.min(limit, Math.round(v)));
    carry = v - q;
    coefs[i] = q;
  }
  return { coefs, shift };
}

/** Leftovers of the linear predictor. False when one is too large to code (then the fixed predictor is used). */
function lpcResidual(x: Int32Array, n: number, lpc: Lpc, out: Int32Array): boolean {
  const [c0, c1, c2, c3, c4, c5, c6, c7] = lpc.coefs;
  const div = 1 / (1 << lpc.shift);
  for (let i = LPC_ORDER; i < n; i++) {
    // doubles hold this sum exactly (24-bit samples × 14-bit coefficients × 8), where 32-bit integers would not
    const sum = c0 * x[i - 1] + c1 * x[i - 2] + c2 * x[i - 3] + c3 * x[i - 4] + c4 * x[i - 5] + c5 * x[i - 6] + c6 * x[i - 7] + c7 * x[i - 8];
    const e = x[i] - Math.floor(sum * div);
    if (e > 1073741823 || e < -1073741824) return false;
    out[i] = e;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Rice coding

interface Rice {
  partitionOrder: number;
  params: number[];
  /** bits for the coded leftovers, parameters included */
  bits: number;
}

const zig = (e: number) => (e >= 0 ? e * 2 : -e * 2 - 1);

function bestParam(sum: number, count: number): { k: number; bits: number } {
  if (count === 0) return { k: 0, bits: 0 };
  const mean = sum / count;
  let k = mean > 1 ? Math.floor(Math.log2(mean)) : 0;
  k = Math.min(30, k);
  const cost = (kk: number) => count * (kk + 1) + Math.max(0, sum / 2 ** kk - count * (kk > 0 ? 0.5 : 0));
  let bits = cost(k);
  for (const other of [k - 1, k + 1]) {
    if (other < 0 || other > 30) continue;
    const c = cost(other);
    if (c < bits) {
      bits = c;
      k = other;
    }
  }
  return { k, bits };
}

/** Split the block into the number of parts that codes smallest. */
function planRice(res: Int32Array, n: number, order: number): Rice {
  let top = 0;
  while (top < MAX_PARTITION_ORDER && n % (1 << (top + 1)) === 0 && n >> (top + 1) > order) top++;
  let sums = new Array<number>(1 << top).fill(0);
  const size = n >> top;
  for (let p = 0; p < sums.length; p++) {
    let s = 0;
    for (let i = p === 0 ? order : p * size; i < (p + 1) * size; i++) s += zig(res[i]);
    sums[p] = s;
  }
  let best: Rice | null = null;
  for (let po = top; po >= 0; po--) {
    const len = n >> po;
    const params: number[] = [];
    let bits = 0;
    for (let p = 0; p < sums.length; p++) {
      const { k, bits: b } = bestParam(sums[p], p === 0 ? len - order : len);
      params.push(k);
      bits += b + 5;
    }
    if (!best || bits < best.bits) best = { partitionOrder: po, params, bits };
    const half: number[] = [];
    for (let p = 0; p + 1 < sums.length; p += 2) half.push(sums[p] + sums[p + 1]);
    sums = half;
  }
  return best as Rice;
}

function writeRice(w: BitWriter, res: Int32Array, n: number, order: number, plan: Rice) {
  const wide = plan.params.some((k) => k > 14); // the 4-bit parameter goes to 14; 24-bit audio can need more
  w.put(wide ? 1 : 0, 2);
  w.put(plan.partitionOrder, 4);
  const len = n >> plan.partitionOrder;
  for (let p = 0; p < plan.params.length; p++) {
    const k = plan.params[p];
    w.put(k, wide ? 5 : 4);
    for (let i = p === 0 ? order : p * len; i < (p + 1) * len; i++) {
      const u = zig(res[i]);
      w.unary(u >>> k);
      if (k > 0) w.put(u & (k === 31 ? 0x7fffffff : (1 << k) - 1), k);
    }
  }
}

// ---------------------------------------------------------------------------
// Subframes

interface Sub {
  /** "constant": every sample the same; "verbatim": written as they are */
  kind: "constant" | "verbatim" | "fixed" | "lpc";
  order: number;
  lpc: Lpc | null;
  rice: Rice | null;
  bits: number;
  res: Int32Array;
}

function planSub(x: Int32Array, n: number, bps: number, res: Int32Array, alt: Int32Array, work: Float64Array): Sub {
  let same = true;
  for (let i = 1; i < n; i++) {
    if (x[i] !== x[0]) {
      same = false;
      break;
    }
  }
  if (same) return { kind: "constant", order: 0, lpc: null, rice: null, bits: 8 + bps, res };
  const verbatim: Sub = { kind: "verbatim", order: 0, lpc: null, rice: null, bits: 8 + n * bps, res };
  const { order } = bestFixed(x, n);
  fixedResidual(x, n, order, res);
  const rice = planRice(res, n, order);
  let best: Sub = { kind: "fixed", order, lpc: null, rice, bits: 8 + order * bps + 6 + rice.bits, res };
  const lpc = linearPredictor(x, n, work);
  if (lpc && lpcResidual(x, n, lpc, alt)) {
    const r2 = planRice(alt, n, LPC_ORDER);
    const bits = 8 + LPC_ORDER * bps + 9 + LPC_ORDER * LPC_PRECISION + 6 + r2.bits;
    if (bits < best.bits) best = { kind: "lpc", order: LPC_ORDER, lpc, rice: r2, bits, res: alt };
  }
  return best.bits < verbatim.bits ? best : verbatim;
}

function writeSub(w: BitWriter, x: Int32Array, n: number, bps: number, s: Sub) {
  const type = s.kind === "constant" ? 0 : s.kind === "verbatim" ? 1 : s.kind === "fixed" ? 8 + s.order : 32 + s.order - 1;
  w.put(type << 1, 8); // a zero bit, the type, and "no wasted bits"
  if (s.kind === "constant") {
    w.put(x[0], bps);
    return;
  }
  if (s.kind === "verbatim") {
    for (let i = 0; i < n; i++) w.put(x[i], bps);
    return;
  }
  for (let i = 0; i < s.order; i++) w.put(x[i], bps);
  if (s.kind === "lpc" && s.lpc) {
    w.put(LPC_PRECISION - 1, 4);
    w.put(s.lpc.shift, 5);
    for (let i = 0; i < LPC_ORDER; i++) w.put(s.lpc.coefs[i], LPC_PRECISION);
  }
  writeRice(w, s.res, n, s.order, s.rice as Rice);
}

// ---------------------------------------------------------------------------
// The stream

const RATE_CODE: Record<number, number> = { 88200: 1, 176400: 2, 192000: 3, 8000: 4, 16000: 5, 22050: 6, 24000: 7, 32000: 8, 44100: 9, 48000: 10, 96000: 11 };

/** A frame number the way UTF-8 writes a character. */
function putFrameNumber(w: BitWriter, v: number) {
  if (v < 0x80) return w.put(v, 8);
  let extra = 1;
  while (extra < 5 && v >= 1 << (5 * extra + 6)) extra++;
  const lead = (0xff << (7 - extra)) & 0xff;
  w.put(lead | (v >>> (6 * extra)), 8);
  for (let i = extra - 1; i >= 0; i--) w.put(0x80 | ((v >>> (6 * i)) & 0x3f), 8);
}

function commentBlock(tags: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const vendor = enc.encode("999 Studio");
  const lines = Object.entries(tags)
    .filter(([k, v]) => /^[\x20-\x3c\x3e-\x7d]+$/.test(k) && v)
    .map(([k, v]) => enc.encode(`${k}=${v}`));
  const out = new Uint8Array(8 + vendor.length + lines.reduce((n, l) => n + 4 + l.length, 0));
  const v = new DataView(out.buffer);
  let at = 0;
  v.setUint32(at, vendor.length, true);
  out.set(vendor, at + 4);
  at += 4 + vendor.length;
  v.setUint32(at, lines.length, true);
  at += 4;
  for (const l of lines) {
    v.setUint32(at, l.length, true);
    out.set(l, at + 4);
    at += 4 + l.length;
  }
  return out;
}

/**
 * Encode one or two channels. The samples are rounded exactly as
 * daw.encodeWav rounds them, so the FLAC holds the WAV's audio bit for bit.
 * Comes back in pieces, ready for `new Blob(pieces)`.
 */
export async function encodeFlac(channels: Float32Array[], sampleRate: number, bits: 16 | 24 = 24, opts: FlacOptions = {}): Promise<Uint8Array[]> {
  const chans = channels.slice(0, 2);
  const total = chans[0]?.length ?? 0;
  if (total === 0) throw new Error("There is no audio to encode.");
  const stereo = chans.length === 2;
  const scale = bits === 24 ? 8388607 : 32767;
  const bytesPer = bits / 8;
  const L = new Int32Array(BLOCK);
  const R = new Int32Array(BLOCK);
  const M = new Int32Array(BLOCK);
  const S = new Int32Array(BLOCK);
  const scratch = Array.from({ length: 4 }, () => ({ res: new Int32Array(BLOCK), alt: new Int32Array(BLOCK) }));
  const work = new Float64Array(BLOCK);
  const raw = new Uint8Array(BLOCK * chans.length * bytesPer);
  const md5 = new Md5();
  const w = new BitWriter(BLOCK * 8);
  const frames: Uint8Array[] = [];
  let smallest = 0xffffff;
  let largest = 0;
  let last = Date.now();

  const quantize = (src: Float32Array, from: number, n: number, out: Int32Array) => {
    for (let i = 0; i < n; i++) {
      const v = src[from + i];
      out[i] = Math.round((v > 1 ? 1 : v < -1 ? -1 : v) * scale);
    }
  };

  for (let at = 0, frame = 0; at < total; at += BLOCK, frame++) {
    const n = Math.min(BLOCK, total - at);
    quantize(chans[0], at, n, L);
    if (stereo) quantize(chans[1], at, n, R);

    let o = 0;
    for (let i = 0; i < n; i++) {
      let v = L[i];
      raw[o++] = v;
      raw[o++] = v >> 8;
      if (bytesPer === 3) raw[o++] = v >> 16;
      if (stereo) {
        v = R[i];
        raw[o++] = v;
        raw[o++] = v >> 8;
        if (bytesPer === 3) raw[o++] = v >> 16;
      }
    }
    md5.update(raw.subarray(0, o));

    // which pair of signals is cheapest to write
    let assignment = chans.length - 1;
    let first: { x: Int32Array; bps: number; plan: Sub };
    let second: { x: Int32Array; bps: number; plan: Sub } | null = null;
    const left = planSub(L, n, bits, scratch[0].res, scratch[0].alt, work);
    first = { x: L, bps: bits, plan: left };
    if (stereo) {
      for (let i = 0; i < n; i++) {
        S[i] = L[i] - R[i];
        M[i] = (L[i] + R[i]) >> 1;
      }
      const right = planSub(R, n, bits, scratch[1].res, scratch[1].alt, work);
      const side = planSub(S, n, bits + 1, scratch[2].res, scratch[2].alt, work);
      const mid = planSub(M, n, bits, scratch[3].res, scratch[3].alt, work);
      const cost = [left.bits + right.bits, left.bits + side.bits, side.bits + right.bits, mid.bits + side.bits];
      let pick = 0;
      for (let i = 1; i < 4; i++) if (cost[i] < cost[pick]) pick = i;
      assignment = pick === 0 ? 1 : 7 + pick;
      const sideSub = { x: S, bps: bits + 1, plan: side };
      if (pick === 2) first = sideSub;
      else if (pick === 3) first = { x: M, bps: bits, plan: mid };
      second = pick === 0 || pick === 2 ? { x: R, bps: bits, plan: right } : sideSub;
    }

    w.reset();
    w.put(0xfff8, 16); // sync, fixed block size
    w.put(n === BLOCK ? 12 : 7, 4);
    w.put(RATE_CODE[sampleRate] ?? 0, 4);
    w.put(assignment, 4);
    w.put(bits === 24 ? 6 : 4, 3);
    w.put(0, 1);
    putFrameNumber(w, frame);
    if (n !== BLOCK) w.put(n - 1, 16);
    w.put(crc8(w.bytes()), 8);
    writeSub(w, first.x, n, first.bps, first.plan);
    if (second) writeSub(w, second.x, n, second.bps, second.plan);
    w.align();
    w.put(crc16(w.bytes()), 16);
    const done = w.bytes().slice();
    frames.push(done);
    smallest = Math.min(smallest, done.length);
    largest = Math.max(largest, done.length);

    if ((frame & 31) === 31 && Date.now() - last > 90) {
      opts.onProgress?.((at + n) / total);
      await new Promise<void>((r) => setTimeout(r, 0)); // let the screen draw
      last = Date.now();
    }
  }

  const comments = commentBlock(opts.tags ?? {});
  const head = new BitWriter(8 + 34 + 4 + comments.length);
  for (const c of "fLaC") head.put(c.charCodeAt(0), 8);
  head.put(0, 8); // STREAMINFO, not the last block
  head.put(34, 24);
  head.put(Math.min(BLOCK, Math.max(16, total)), 16);
  head.put(Math.min(BLOCK, Math.max(16, total)), 16);
  head.put(smallest, 24);
  head.put(largest, 24);
  head.put(sampleRate, 20);
  head.put(chans.length - 1, 3);
  head.put(bits - 1, 5);
  head.put(Math.floor(total / 4294967296), 4);
  head.put(total >>> 0, 32);
  for (const b of md5.digest()) head.put(b, 8);
  head.put(0x84, 8); // VORBIS_COMMENT, the last block
  head.put(comments.length, 24);
  opts.onProgress?.(1);
  return [head.bytes().slice(), comments, ...frames];
}
