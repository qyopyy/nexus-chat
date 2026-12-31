// 999 Studio — AutoPitch on the live microphone (1.112.0).
//
// The AutoPitch in src/lib/dawTune.ts tunes a finished take: it can look ahead
// as far as it likes. This one tunes a voice while it is being sung, for "Hear
// myself", so it may only use what has been sung already, and every
// millisecond it holds the sound back is one the singer hears. It follows the
// same rules (the same notes, strength, retune time, styles and detune), so
// what you hear while you sing is what the take will sound like.
//
//   1. pitch   — every 8 ms, YIN over the last 35 ms or less.
//   2. note    — the note the voice should be on, and how far to move it.
//   3. marks   — one per vocal-fold period, matched against the last one.
//   4. grains  — TD-PSOLA: two-period grains are lifted at the marks and laid
//                down again at the spacing of the wanted note. A grain is read
//                as it plays, from a mark at most one period back, so the
//                voice comes out half a period late on average: about 4 ms for
//                a man's voice, 2 ms for a woman's.
//
// Where there is no pitch (breaths, "s", "t") and where nothing has to be
// moved, the output is the input itself. With AutoPitch off it passes the
// sound on untouched and without any delay.
//
// This file is loaded by audioWorklet.addModule, so it stands alone: no
// imports. src/lib/dawLiveTune.test.mts runs this very file in Node.

const F_MIN = 70;
const F_MAX = 1000;
const ANALYSIS_RATE = 11025;
const HOP_SEC = 0.008;
const UNVOICED_SEC = 0.005;
const YIN_THRESHOLD = 0.15;
const YIN_CEILING = 0.3;
const GATE_RMS = 0.003; // about -50 dBFS
const SILENT = 0.0015; // about -56 dBFS
const RING = 1 << 15; // 0.68 s at 48 kHz
const MASK = RING - 1;
const MARKS = 64;
const SLOTS = 12; // grains of one stream that can sound at once
const SUNG = 22; // frames, about one cycle of vibrato
const WANDER = 120; // frames, about a second

const midiOf = (hz) => 69 + 12 * Math.log2(hz / 440);
const clampTo = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** The notes a voice may land on, ascending. */
function allowedNotes(root, scale, detune) {
  const set = new Set((scale || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).map((s) => ((s % 12) + 12) % 12));
  const out = [];
  for (let m = 24; m <= 96; m++) if (set.has((((m - root) % 12) + 12) % 12)) out.push(m + detune);
  return out;
}

function nearestIndex(sorted, v) {
  let lo = 0;
  let hi = sorted.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= v) lo = mid;
    else hi = mid;
  }
  return Math.abs(sorted[lo] - v) <= Math.abs(sorted[hi] - v) ? lo : hi;
}

const WINDOW = 1024;
const RISE = new Float32Array(WINDOW + 2); // half a Hann window, 0 to 1
for (let i = 0; i <= WINDOW + 1; i++) RISE[i] = 0.5 - 0.5 * Math.cos((Math.PI * Math.min(i, WINDOW)) / WINDOW);

/** One stream of grains: the voice itself, or the one a style adds to it. Nothing here is allocated while the sound runs. */
class Stream {
  constructor() {
    this.next = 0; // where the next grain is centred, in samples of the output
    this.hold = 0; // how far behind the microphone the last grain was read
    this.from = 0; // the mark the last grain was lifted at
    this.gain = 0;
    this.goal = 0;
    this.live = new Uint8Array(SLOTS);
    this.at = new Float64Array(SLOTS);
    this.shift = new Int32Array(SLOTS);
    this.left = new Float64Array(SLOTS);
    this.right = new Float64Array(SLOTS);
  }

  clear(at) {
    this.live.fill(0);
    this.next = at;
    this.hold = 0;
    this.from = at;
  }

  add(at, shift, left, right) {
    let k = 0;
    while (k < SLOTS - 1 && this.live[k]) k++;
    this.live[k] = 1;
    this.at[k] = at;
    this.shift[k] = shift;
    this.left[k] = left;
    this.right[k] = right;
  }
}

class LiveTuner {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.x = new Float32Array(RING);
    this.w = 0; // samples heard so far
    this.factor = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
    this.rate = sampleRate / this.factor;
    this.dec = new Float32Array(2048);
    this.dw = 0;
    this.acc1 = 0;
    this.acc2 = 0;
    this.mean = new Float32Array(this.factor);
    this.hpX = 0;
    this.hpY = 0;
    this.hop = Math.max(1, Math.round(this.rate * HOP_SEC));
    this.sinceHop = 0;
    this.tauMin = Math.max(2, Math.floor(this.rate / F_MAX));
    this.tauMax = Math.ceil(this.rate / F_MIN);
    this.win = Math.round(this.tauMax * 1.4);
    this.span = this.win + this.tauMax + 1;
    this.seg = new Float32Array(this.span);
    this.cm = new Float32Array(this.tauMax + 2);
    this.unv = Math.max(8, Math.round(sampleRate * UNVOICED_SEC));
    this.hissE = 0;
    this.hissD = 0;
    this.lastIn = 0;
    this.loud = 0;

    this.on = false;
    this.mix = 0; // 0 = the microphone as it is, 1 = tuned
    this.ramp = 1 / (sampleRate * 0.012);
    this.set({ on: false, root: 0, scale: null, strength: 1, speedSec: 0, style: "natural", detuneCents: 0 });

    // what is being sung
    this.voiced = false;
    this.run = 0; // voiced frames in a row
    this.gap = 1e9; // frames since the last voiced one
    this.f0 = 0;
    this.jumps = 0;
    this.sung = new Float64Array(SUNG); // the last notes, in semitones
    this.sungAt = 0;
    this.sungLen = 0;
    this.held = -1;
    this.corr = 0;
    this.fixed = -1;
    this.wander = new Float64Array(WANDER);
    this.wanderAt = 0;
    this.wanderLen = 0;
    this.sorted = new Float64Array(WANDER);
    this.extra = -12;
    this.note = 0;
    this.outMidi = 0;
    this.period = 0;

    this.marks = new Float64Array(MARKS);
    this.markCount = 0;
    this.step = 0; // distance between the last two marks

    this.lead = new Stream();
    this.second = new Stream();
    this.lead.gain = this.lead.goal = 1;
  }

  /** What AutoPitch should do: TuneParams of dawTune.ts, and `on`. */
  set(p) {
    const wasOn = this.on;
    this.on = !!p.on;
    if (!this.on) return;
    this.root = (((Math.round(p.root) || 0) % 12) + 12) % 12;
    this.scale = Array.isArray(p.scale) && p.scale.length ? p.scale : null;
    this.strength = clampTo(Number(p.strength) || 0, 0, 1);
    this.alpha = !(p.speedSec > 0.0005) ? 1 : 1 - Math.exp(-HOP_SEC / p.speedSec);
    this.off = clampTo(Number(p.detuneCents) || 0, -100, 100) / 100;
    this.notes = allowedNotes(this.root, this.scale, this.off);
    if (this.style !== p.style) this.fixed = -1;
    this.style = p.style;
    this.held = -1; // another set of notes: the one being held may not be in it
    const pair = this.style === "duet" || this.style === "octave";
    if (this.lead) {
      this.lead.goal = pair ? 0.85 : 1;
      this.second.goal = pair ? (this.style === "duet" ? 0.5 : 0.6) * 0.85 : 0;
      if (!wasOn && this.mix <= 0) {
        // from standing still: start right where the microphone is
        for (const s of [this.lead, this.second]) {
          s.clear(this.w);
          s.gain = s.goal;
        }
      }
    }
  }

  // -- listening -------------------------------------------------------------

  take(input, n) {
    const { x, factor } = this;
    for (let i = 0; i < n; i++) {
      const raw = input ? input[i] : 0;
      const v = raw === raw && Math.abs(raw) < 16 ? raw : 0; // never let a broken sample in
      x[(this.w + i) & MASK] = v;
      const d = v - this.lastIn;
      this.lastIn = v;
      this.hissE += v * v;
      this.hissD += d * d;
      // two running means of `factor` samples: a triangular low-pass, then every factor-th sample
      const slot = (this.w + i) % factor;
      this.acc1 += v - x[(this.w + i - factor + RING) & MASK];
      const m = this.acc1 / factor;
      this.acc2 += m - this.mean[slot];
      this.mean[slot] = m;
      if (slot === factor - 1) {
        const s = this.acc2 / factor;
        this.hpY = 0.977 * (this.hpY + s - this.hpX); // below 40 Hz there is only rumble
        this.hpX = s;
        this.dec[this.dw & 2047] = this.hpY;
        this.dw++;
        this.sinceHop++;
      }
    }
    this.w += n;
    if ((this.w & 0xffff) < n) {
      // the running sums start over now and then, so rounding never builds up in them
      let a = 0;
      for (let k = 1; k <= factor; k++) a += x[(this.w - k + RING) & MASK];
      this.acc1 = a;
      let b = 0;
      for (let k = 0; k < factor; k++) b += this.mean[k];
      this.acc2 = b;
    }
  }

  /** The pitch of the last few periods in Hz, or 0 where there is none. */
  pitch() {
    const { seg, cm, win, tauMin, tauMax, span } = this;
    if (this.dw < span) return 0;
    let energy = 0;
    for (let j = 0; j < span; j++) {
      const v = this.dec[(this.dw - 1 - j) & 2047];
      seg[j] = v; // newest first
      if (j < win) energy += v * v;
    }
    if (Math.sqrt(energy / win) < GATE_RMS) return 0;
    let running = 0;
    let pick = -1;
    cm[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let d = 0;
      for (let j = 0; j < win; j++) {
        const e = seg[j] - seg[j + tau];
        d += e * e;
      }
      running += d;
      cm[tau] = running > 0 ? (d * tau) / running : 1;
      if (tau > tauMin && cm[tau - 1] < YIN_THRESHOLD && cm[tau] >= cm[tau - 1]) {
        pick = tau - 1;
        break;
      }
    }
    if (pick < 0) {
      let best = tauMin;
      for (let tau = tauMin + 1; tau <= tauMax; tau++) if (cm[tau] < cm[best]) best = tau;
      if (cm[best] >= YIN_CEILING || best >= tauMax) return 0;
      pick = best;
    }
    if (pick < tauMin) return 0;
    let tau = pick;
    if (pick > 1) {
      const a = cm[pick - 1];
      const b = cm[pick];
      const c = cm[pick + 1];
      const den = a - 2 * b + c;
      if (den > 1e-12) tau = pick + clampTo((0.5 * (a - c)) / den, -0.5, 0.5);
    }
    const hz = this.rate / tau;
    return hz >= F_MIN && hz <= F_MAX ? hz : 0;
  }

  /** Every 8 ms: what is sung, and what it should be. */
  frame() {
    let hz = this.pitch();
    // an "s" or a "t": the energy is at the top, whatever the window still remembers of the vowel before it
    if (this.hissE > 0 && this.hissD / this.hissE > 0.3) hz = 0;
    this.loud = Math.sqrt(this.hissE / (this.hop * this.factor));
    this.hissE = 0;
    this.hissD = 0;

    if (hz > 0 && this.f0 > 0 && this.gap < 8) {
      // an octave off its own last moment is nearly always a slip of the ear; when it stays, it was sung
      const r = hz / this.f0;
      const slip = (r > 1.8 && r < 2.2) || (r > 0.45 && r < 0.56);
      if (slip && this.jumps < 5) {
        this.jumps++;
        hz = r > 1 ? hz / 2 : hz * 2;
      } else {
        this.jumps = 0;
      }
    }
    if (hz <= 0) {
      this.run = 0;
      this.gap++;
      if (this.gap > 2) {
        this.voiced = false; // one or two lost frames inside a note are bridged
        this.note = 0;
      }
      return;
    }
    const fresh = this.gap >= 7; // about 60 ms of nothing: a new note starts from scratch
    this.gap = 0;
    this.run++;
    this.f0 = hz;
    if (fresh) {
      this.sungLen = 0;
      this.jumps = 0;
    }
    const midi = midiOf(hz);
    // Which note is meant is read with the vibrato taken out: the middle of the last cycle of it, inside this note.
    this.sung[this.sungAt] = midi;
    this.sungAt = (this.sungAt + 1) % SUNG;
    this.sungLen = Math.min(SUNG, this.sungLen + 1);
    // A step to another note doesn't wait for that: three moments in a row well away from the held one are a new note.
    if (this.held >= 0 && this.sungLen > 3 && this.away(0) > 0.8 && this.away(1) > 0.8 && this.away(2) > 0.8) this.sungLen = 3;
    const mid = this.middle(this.sung, this.sungAt, this.sungLen, SUNG);

    let goal;
    let extra = -12;
    if (this.style === "robot") {
      // one note: the key's root nearest to where the voice sits, kept until the voice has clearly moved house
      this.wander[this.wanderAt] = midi;
      this.wanderAt = (this.wanderAt + 1) % WANDER;
      this.wanderLen = Math.min(WANDER, this.wanderLen + 1);
      const sits = this.middle(this.wander, this.wanderAt, this.wanderLen, WANDER);
      if (this.fixed < 0 || Math.abs(sits + this.off - this.fixed) > 8) this.fixed = Math.round((sits - this.root) / 12) * 12 + this.root + this.off;
      goal = this.fixed;
    } else {
      let i = nearestIndex(this.notes, mid);
      // a voice between two notes stays on the one it holds
      if (!fresh && this.held >= 0 && i !== this.held && Math.abs(mid - this.notes[this.held]) < Math.abs(mid - this.notes[i]) + 0.16) i = this.held;
      this.held = i;
      goal = this.notes[i];
      if (this.style === "duet") extra = this.scale && i + 2 < this.notes.length ? this.notes[i + 2] - this.notes[i] : 4;
    }
    const want = goal - midi;
    this.corr = fresh ? want : this.corr + (want - this.corr) * this.alpha;
    this.note = goal;
    this.outMidi = midi + clampTo(this.corr * this.strength, -7, 7);
    this.extra = extra;
    this.period = this.sr / hz;
    if (!this.voiced && this.run >= 2) {
      this.voiced = true;
      this.firstMark();
    }
  }

  /** How far from the note being held the voice was `back` frames ago, in semitones. */
  away(back) {
    return Math.abs(this.sung[(this.sungAt - 1 - back + SUNG * 2) % SUNG] - this.notes[this.held]);
  }

  /** The middle one of the last `len` values of a ring. */
  middle(ring, at, len, size) {
    const a = this.sorted;
    for (let k = 0; k < len; k++) {
      const v = ring[(at - 1 - k + size * 2) % size];
      let j = k;
      while (j > 0 && a[j - 1] > v) {
        a[j] = a[j - 1];
        j--;
      }
      a[j] = v;
    }
    const h = len >> 1;
    return len % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
  }

  // -- marks -------------------------------------------------------------------

  mark(back) {
    return this.marks[(this.markCount - 1 - back + MARKS * 2) % MARKS];
  }

  addMark(at) {
    this.marks[this.markCount % MARKS] = at;
    this.markCount++;
    if (this.markCount >= MARKS * 1024) this.markCount -= MARKS * 512;
  }

  /** The note begins: its first mark goes on the strongest peak of the last period. */
  firstMark() {
    const P = this.period;
    this.markCount = 0;
    this.step = P;
    const to = this.w - 1;
    let best = to;
    let peak = -Infinity;
    for (let i = Math.floor(to - P); i <= to; i++) {
      const v = this.x[i & MASK];
      if (v > peak) {
        peak = v;
        best = i;
      }
    }
    this.addMark(best);
  }

  /** How alike the wave is before two places. */
  match(a, b, len, by) {
    const { x } = this;
    let num = 0;
    let den = 1e-9;
    for (let j = 0; j < len; j += by) {
      const v = x[(b - j) & MASK];
      num += x[(a - j) & MASK] * v;
      den += v * v;
    }
    return num / Math.sqrt(den);
  }

  /** Mark every period that has been heard in full: each where the wave before it matches the last mark best. */
  follow() {
    for (let guard = 0; guard < 16; guard++) {
      const prev = this.mark(0);
      let P = this.period;
      if (this.step > 0 && Math.abs(this.step / P - 1) < 0.12) P = this.step * 0.6 + P * 0.4; // the marks are fresher than the pitch
      const reach = Math.max(2, Math.ceil(P * 0.16));
      const guess = prev + P;
      if (guess + reach >= this.w - 1) break;
      const len = Math.max(16, Math.round(P * 0.9));
      const coarse = Math.max(1, Math.round(P / 90));
      const g = Math.round(guess);
      let best = g;
      let top = -Infinity;
      for (let s = -reach; s <= reach; s += coarse) {
        const v = this.match(prev, g + s, len, coarse * 2);
        if (v > top) {
          top = v;
          best = g + s;
        }
      }
      if (coarse > 1) {
        const mid = best;
        top = -Infinity;
        for (let s = -coarse; s <= coarse; s++) {
          const v = this.match(prev, mid + s, len, 2);
          if (v > top) {
            top = v;
            best = mid + s;
          }
        }
      }
      this.step = best - prev;
      this.addMark(best);
    }
  }

  /** The latest mark at or before `at`: one that was heard, or where the next one is due. */
  markBefore(at) {
    const last = this.mark(0);
    if (at >= last) return last + Math.floor((at - last) / this.step + 1e-9) * this.step;
    const have = Math.min(this.markCount, MARKS);
    for (let k = 1; k < have; k++) {
      const m = this.mark(k);
      if (m <= at) return m;
    }
    const first = this.mark(have - 1);
    return first - Math.ceil((first - at) / this.step - 1e-9) * this.step;
  }

  // -- speaking ----------------------------------------------------------------

  /** Line up every grain of a stream that has begun by sample `n`. */
  lineUp(s, n, move) {
    for (let guard = 0; guard < 64; guard++) {
      if (this.voiced) {
        const P = this.step;
        if (s.next - P > n) return;
        let from = this.markBefore(s.next);
        // A voice in tune sits right on the edge between two marks. Taking them one after the other, a little later
        // than strictly needed, keeps it from hopping to and fro over that edge.
        if (from - s.from > P * 1.5 && from - s.from < P * 2.5 && s.next - from < P * 0.12) from = this.markBefore(from - P * 0.5);
        s.from = from;
        s.hold = s.next - from;
        s.add(s.next, Math.round(from - s.next), Math.max(1, Math.min(P, s.next - n + 1)), P);
        const out = 440 * Math.pow(2, (this.outMidi + move - 69) / 12);
        s.next += Math.max(8, this.sr / out);
      } else {
        const U = this.unv;
        if (s.next - U > n) return;
        if (this.loud < SILENT) s.hold = 0; // nobody hears a jump in silence: catch up with the microphone
        s.add(s.next, -Math.round(s.hold), Math.max(1, Math.min(U, s.next - n + 1)), U);
        s.from = s.next - s.hold;
        s.next += U;
      }
    }
  }

  /** One sample of a stream, `n` samples into the song of this processor. */
  read(s, n) {
    const { live } = s;
    let y = 0;
    let w = 0;
    for (let k = 0; k < SLOTS; k++) {
      if (!live[k]) continue;
      const d = n - s.at[k];
      if (d >= s.right[k]) {
        live[k] = 0;
        continue;
      }
      const u = d < 0 ? 1 + d / s.left[k] : 1 - d / s.right[k];
      if (u <= 0) continue;
      const e = RISE[(u * WINDOW) | 0];
      y += this.x[(n + s.shift[k]) & MASK] * e;
      w += e;
    }
    // Grains that overlap add up to more than one and are brought back to it. Pulled apart, for a lower note, they
    // leave a dip between them, and that dip is the lower note: it stays (see psola in dawTune.ts).
    const dip = clampTo((0.995 - w) / 0.1, 0, 1);
    const under = w + Math.max(0, 1 - w) * dip * dip * (3 - 2 * dip);
    return under > 1e-3 ? y / under : 0;
  }

  process(input, out, n) {
    const begin = this.w;
    this.take(input, n);
    if (!this.on && this.mix <= 0) {
      // off: the microphone itself. The pitch isn't followed either.
      this.sinceHop = 0;
      this.voiced = false;
      this.gap = 1e9;
      this.note = 0;
      for (let i = 0; i < n; i++) out[i] = this.x[(begin + i) & MASK];
      return;
    }
    while (this.sinceHop >= this.hop) {
      this.sinceHop -= this.hop;
      this.frame();
    }
    if (this.voiced) this.follow();
    const target = this.on ? 1 : 0;
    const { lead, second } = this;
    const ease = this.ramp;
    for (let i = 0; i < n; i++) {
      const at = begin + i;
      this.lineUp(lead, at, 0);
      let v = this.read(lead, at) * lead.gain;
      if (second.goal > 0 || second.gain > 0) {
        this.lineUp(second, at, this.extra);
        v += this.read(second, at) * second.gain;
      } else if (second.next < at) {
        second.clear(at + 1);
        second.hold = lead.hold;
      }
      if (lead.gain !== lead.goal) lead.gain = lead.gain < lead.goal ? Math.min(lead.goal, lead.gain + ease) : Math.max(lead.goal, lead.gain - ease);
      if (second.gain !== second.goal) second.gain = second.gain < second.goal ? Math.min(second.goal, second.gain + ease) : Math.max(second.goal, second.gain - ease);
      if (this.mix !== target) this.mix = this.mix < target ? Math.min(1, this.mix + ease) : Math.max(0, this.mix - ease);
      out[i] = this.mix >= 1 ? v : v * this.mix + this.x[at & MASK] * (1 - this.mix);
    }
  }
}

if (typeof registerProcessor === "function") {
  class DawTunerProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.tuner = new LiveTuner(sampleRate);
      this.alive = true;
      this.quiet = 0;
      this.told = -1;
      this.port.onmessage = (e) => {
        if (e.data === "stop") this.alive = false;
        else this.tuner.set(e.data);
      };
    }

    process(inputs, outputs) {
      const out = outputs[0];
      if (!out || !out[0]) return this.alive;
      const n = out[0].length;
      this.tuner.process(inputs[0] && inputs[0][0] ? inputs[0][0] : null, out[0], n);
      for (let c = 1; c < out.length; c++) out[c].set(out[0]);
      // the note the voice is being pulled to, for the keys in the AutoPitch tab
      this.quiet += n;
      if (this.quiet > sampleRate * 0.06) {
        this.quiet = 0;
        if (this.tuner.note !== this.told) {
          this.told = this.tuner.note;
          this.port.postMessage({ note: this.told });
        }
      }
      return this.alive;
    }
  }
  registerProcessor("daw-tuner", DawTunerProcessor);
}
