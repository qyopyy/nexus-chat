// 999 Studio (1.110.0) — a moving picture for a song, to post where songs need a video. What a frame looks like at a time is
// worked out here, from the sound itself, so the preview and the finished file are the same. The recording is
// dawVideoRecord.ts, the screen DawVideo.tsx. The parts with numbers are pure and tested; drawing takes a canvas.

import { fft } from "./dawBeat.ts";
import { type PictureColors, fitTitle } from "./dawPicture.ts";

export type ShapeId = "tall" | "square" | "wide";
export type LookId = "ring" | "bars" | "wave";

export const VIDEO_SHAPES: { id: ShapeId; label: string; w: number; h: number; blurb: string }[] = [
  { id: "tall", label: "Tall", w: 1080, h: 1920, blurb: "For TikTok, Reels, Shorts and stories. The edges their buttons cover stay empty." },
  { id: "square", label: "Square", w: 1080, h: 1080, blurb: "For posts in a feed." },
  { id: "wide", label: "Wide", w: 1920, h: 1080, blurb: "For YouTube and screens." },
];
export const VIDEO_LOOKS: { id: LookId; label: string }[] = [
  { id: "ring", label: "Ring" },
  { id: "bars", label: "Bars" },
  { id: "wave", label: "Wave" },
];
export const shapeOf = (id: ShapeId) => VIDEO_SHAPES.find((s) => s.id === id) ?? VIDEO_SHAPES[0];

export const VIDEO_FPS = 30;
export const BANDS = 48;
const SIZE = 2048;

// ---------------------------------------------------------------------------
// What the sound does, frame by frame

export interface VideoMotion {
  fps: number;
  frames: number;
  /** how strong each band is in each frame, 0..255, low notes first */
  bands: Uint8Array;
  /** the kick and the bass, 0..255 */
  bass: Uint8Array;
}

/** Read the sound of a clip: 48 bands from the bass to the air, thirty times a second, rising at once and falling softly. */
export async function readMotion(channels: readonly Float32Array[], rate: number, from: number, seconds: number, pause: () => Promise<void> = () => new Promise((r) => setTimeout(r, 0))): Promise<VideoMotion> {
  const fps = VIDEO_FPS;
  const frames = Math.max(1, Math.ceil(seconds * fps));
  const bands = new Uint8Array(frames * BANDS);
  const bass = new Uint8Array(frames);
  const total = channels[0]?.length ?? 0;
  // band edges, evenly spaced to the ear
  const lo = 40;
  const hi = Math.min(14_000, rate / 2.2);
  const edges = Array.from({ length: BANDS + 1 }, (_, b) => (lo * (hi / lo) ** (b / BANDS) * SIZE) / rate);
  const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const re = new Float32Array(SIZE);
  const im = new Float32Array(SIZE);
  const level = new Float32Array(frames * BANDS);
  for (let f = 0; f < frames; f++) {
    const mid = Math.round((from + f / fps) * rate);
    for (let i = 0; i < SIZE; i++) {
      const at = mid - SIZE / 2 + i;
      let v = 0;
      if (at >= 0 && at < total) for (const c of channels) v += c[at];
      re[i] = (v / Math.max(1, channels.length)) * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const a = edges[b];
      const z = edges[b + 1];
      let top = 0;
      for (let k = Math.max(1, Math.floor(a)); k <= Math.max(Math.floor(a), Math.ceil(z) - 1); k++) {
        const p = re[k] * re[k] + im[k] * im[k];
        if (p > top) top = p;
      }
      // high notes carry less energy than they are heard: lifted by 3 dB an octave
      const db = 10 * Math.log10(top / (SIZE * SIZE) + 1e-12) + 3 * Math.log2(((a + z) / 2 / SIZE) * rate / 100 + 1e-9);
      level[f * BANDS + b] = db;
    }
    if ((f & 127) === 127) await pause();
  }
  // The loudest moments fill the picture whatever the mix's level: the range is the 45 dB under them.
  const sorted = Float32Array.from(level).sort();
  const topDb = Math.max(-54, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.995))]);
  const prev = new Float32Array(BANDS);
  for (let f = 0; f < frames; f++) {
    let low = 0;
    for (let b = 0; b < BANDS; b++) {
      const now = Math.min(1, Math.max(0, (level[f * BANDS + b] - (topDb - 45)) / 45)) ** 1.6;
      prev[b] = Math.max(now, prev[b] * 0.84 - 0.004);
      bands[f * BANDS + b] = Math.round(Math.max(0, prev[b]) * 255);
      if (b < 9 && now > low) low = now;
    }
    bass[f] = Math.round(low * 255);
  }
  return { fps, frames, bands, bass };
}

// ---------------------------------------------------------------------------
// The clip

export const CLIPS = [15, 30, 60] as const;

/** Seconds of the song that are filmed. `want` null is all of it. */
export function clipOf(length: number, start: number, want: number | null): { from: number; seconds: number } {
  if (want === null || want >= length) return { from: 0, seconds: length };
  const from = Math.min(Math.max(0, start), Math.max(0, length - want));
  return { from, seconds: Math.min(want, length - from) };
}

/** Bits a second for the picture: sharp, and with the sound still under what one file may be. */
export function videoBits(seconds: number, maxBytes = 46_000_000, audioBits = 256_000): number {
  const room = (maxBytes * 8) / Math.max(1, seconds) - audioBits;
  return Math.round(Math.max(900_000, Math.min(8_000_000, room)));
}

// ---------------------------------------------------------------------------
// Where things are

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface VideoPlan {
  w: number;
  h: number;
  /** the part that moves with the sound */
  piece: Box;
  /** the picture that was added; round in a ring */
  picture: Box | null;
  text: Box & { align: "left" | "center" };
}

/** Where everything goes, for a shape, a look and with or without a picture. */
export function planVideo(shape: ShapeId, look: LookId, hasPicture: boolean): VideoPlan {
  const { w, h } = shapeOf(shape);
  const box = (cx: number, cy: number, bw: number, bh: number): Box => ({ x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh });
  if (shape === "wide") {
    if (look === "ring") {
      const piece = box(w * 0.3, h * 0.5, h * 0.86, h * 0.86);
      return { w, h, piece, picture: hasPicture ? box(w * 0.3, h * 0.5, h * 0.46, h * 0.46) : null, text: { x: w * 0.57, y: h * 0.36, w: w * 0.36, h: h * 0.28, align: "left" } };
    }
    if (hasPicture) {
      return { w, h, picture: box(w * 0.25, h * 0.5, h * 0.6, h * 0.6), piece: { x: w * 0.47, y: h * 0.2, w: w * 0.45, h: h * 0.32 }, text: { x: w * 0.47, y: h * 0.57, w: w * 0.45, h: h * 0.26, align: "left" } };
    }
    return { w, h, piece: box(w * 0.5, h * 0.38, w * 0.82, h * 0.46), picture: null, text: { x: w * 0.12, y: h * 0.67, w: w * 0.76, h: h * 0.22, align: "center" } };
  }
  const tall = shape === "tall";
  if (look === "ring") {
    const cy = h * (tall ? 0.39 : 0.4);
    const side = w * (tall ? 0.86 : 0.7);
    return { w, h, piece: box(w / 2, cy, side, side), picture: hasPicture ? box(w / 2, cy, side * 0.535, side * 0.535) : null, text: { x: w * 0.11, y: h * (tall ? 0.655 : 0.775), w: w * 0.78, h: h * (tall ? 0.12 : 0.17), align: "center" } };
  }
  if (hasPicture) {
    const side = w * (tall ? 0.62 : 0.42);
    return { w, h, picture: box(w / 2, h * (tall ? 0.315 : 0.28), side, side), piece: box(w / 2, h * (tall ? 0.565 : 0.63), w * 0.78, h * (tall ? 0.11 : 0.2)), text: { x: w * 0.11, y: h * (tall ? 0.65 : 0.775), w: w * 0.78, h: h * (tall ? 0.12 : 0.17), align: "center" } };
  }
  return { w, h, piece: box(w / 2, h * (tall ? 0.4 : 0.4), w * (tall ? 0.84 : 0.86), h * (tall ? 0.34 : 0.48)), picture: null, text: { x: w * 0.11, y: h * (tall ? 0.63 : 0.72), w: w * 0.78, h: h * (tall ? 0.13 : 0.2), align: "center" } };
}

// ---------------------------------------------------------------------------
// Drawing

type Ctx = CanvasRenderingContext2D;
export interface VideoScene {
  plan: VideoPlan;
  look: LookId;
  colors: PictureColors;
  font: string;
  title: string;
  artist: string;
  picture: { source: CanvasImageSource; w: number; h: number } | null;
  motion: VideoMotion;
  /** the sound, one channel, for the wave */
  sound: { data: Float32Array; rate: number; from: number };
  seconds: number;
}

/** The parts that don't change from frame to frame, painted once. */
export interface VideoLayers {
  sky: CanvasImageSource;
  words: CanvasImageSource;
  stars: Float32Array;
}

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

export function paintLayers(s: VideoScene, canvas: (w: number, h: number) => { source: CanvasImageSource; ctx: Ctx }): VideoLayers {
  const { w, h } = s.plan;
  const c = s.colors;
  const rnd = seeded(999);
  // The sky: larger than the frame, because it turns a little.
  const big = Math.ceil(Math.hypot(w, h));
  const sky = canvas(big, big);
  const g = sky.ctx;
  g.fillStyle = c.ink;
  g.fillRect(0, 0, big, big);
  const cloud = (x: number, y: number, r: number, color: string, alpha: number) => {
    const p = g.createRadialGradient(x, y, 0, x, y, r);
    p.addColorStop(0, color);
    p.addColorStop(1, "rgba(0,0,0,0)");
    g.globalAlpha = alpha;
    g.fillStyle = p;
    g.fillRect(0, 0, big, big);
  };
  cloud(big * 0.5, big * 0.46, big * 0.5, c.deck, 0.9);
  // a band of light across it
  for (let i = 0; i < 26; i++) {
    const k = i / 25 - 0.5;
    cloud(big * (0.5 + k * 0.84 + (rnd() - 0.5) * 0.06), big * (0.47 - k * 0.42 + (rnd() - 0.5) * 0.1), big * (0.07 + rnd() * 0.13), i % 3 ? c.accent : c.accentText, 0.1 * (1 - Math.abs(k) * 1.3));
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 900; i++) {
    const k = rnd() - 0.5;
    const near = rnd() < 0.6;
    const x = near ? big * (0.5 + k * 0.9) : rnd() * big;
    const y = near ? big * (0.47 - k * 0.45 + (rnd() + rnd() - 1) * 0.13) : rnd() * big;
    g.globalAlpha = 0.12 + rnd() * 0.45;
    g.fillStyle = rnd() < 0.3 ? c.accentText : c.text;
    const r = 0.7 + rnd() * 1.3;
    g.fillRect(x, y, r, r);
  }
  g.globalAlpha = 1;

  // The words: the title as large as it fits in two lines, the artist under it.
  const t = s.plan.text;
  const words = canvas(Math.ceil(t.w), Math.ceil(t.h));
  const x = words.ctx;
  x.textBaseline = "alphabetic";
  x.textAlign = t.align;
  const left = t.align === "left" ? 0 : t.w / 2;
  let px = Math.round(Math.min(t.h * 0.46, s.plan.w * 0.085));
  let lines: string[] = [];
  const named = s.artist.trim().length > 0;
  for (; px > 26; px -= 4) {
    x.font = `800 ${px}px ${s.font}`;
    const width = t.w * 0.99;
    const fits = (v: string) => x.measureText(v).width <= width;
    lines = fitTitle(s.title, fits, 2);
    if (lines.length * px * 1.12 + (named ? px * 0.95 : 0) <= t.h && !lines.join("").endsWith("…")) break;
  }
  x.fillStyle = c.text;
  let y = px * 0.92;
  for (const line of lines) {
    x.fillText(line, left, y);
    y += px * 1.12;
  }
  if (named) {
    const small = Math.round(px * 0.52);
    x.font = `600 ${small}px ${s.font}`;
    x.fillStyle = c.dim;
    x.fillText(fitTitle(s.artist, (v) => x.measureText(v).width <= t.w, 1)[0], left, y - px * 0.12);
  }

  const stars = new Float32Array(110 * 4);
  for (let i = 0; i < stars.length; i += 4) {
    stars[i] = rnd() * 2 - 1;
    stars[i + 1] = rnd() * 2 - 1;
    stars[i + 2] = rnd();
    stars[i + 3] = rnd() * Math.PI * 2;
  }
  return { sky: sky.source, words: words.source, stars };
}

/** Draw the frame at `t` seconds into the clip. */
export function drawVideoFrame(g: Ctx, s: VideoScene, layers: VideoLayers, t: number): void {
  const { plan: p, motion: m, colors: c } = s;
  const f = Math.min(m.frames - 1, Math.max(0, Math.floor(t * m.fps)));
  const bass = m.bass[f] / 255;
  const row = f * BANDS;
  const cx = p.piece.x + p.piece.w / 2;
  const cy = p.piece.y + p.piece.h / 2;
  g.save();
  g.globalAlpha = 1;
  g.fillStyle = c.ink;
  g.fillRect(0, 0, p.w, p.h);
  // sky, turning slowly around the middle of the piece
  const big = Math.ceil(Math.hypot(p.w, p.h));
  g.save();
  g.translate(p.w / 2, p.h / 2);
  g.rotate(-0.5 + t * 0.006);
  const zoom = 1.02 + bass * 0.02;
  g.scale(zoom, zoom);
  g.drawImage(layers.sky, -big / 2, -big / 2, big, big);
  g.restore();
  // stars that come closer
  g.fillStyle = c.text;
  const st = layers.stars;
  for (let i = 0; i < st.length; i += 4) {
    const z = 1 - ((st[i + 2] + t * 0.035) % 1);
    const k = 0.62 / (z + 0.18);
    const x = p.w / 2 + st[i] * p.w * 0.36 * k;
    const y = p.h / 2 + st[i + 1] * p.h * 0.36 * k;
    if (x < 0 || y < 0 || x > p.w || y > p.h) continue;
    g.globalAlpha = Math.min(1, (1 - z) * 1.6) * (0.35 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2 + st[i + 3])));
    const r = 1.2 + (1 - z) * 3.2;
    g.beginPath();
    g.arc(x, y, r / 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  const paint = g.createLinearGradient(p.piece.x, p.piece.y, p.piece.x + p.piece.w, p.piece.y + p.piece.h);
  paint.addColorStop(0, c.accentText);
  paint.addColorStop(1, c.accent);

  if (s.look === "ring") {
    const outer = p.piece.w / 2;
    const r = outer * 0.6;
    const halo = g.createRadialGradient(cx, cy, r * 0.7, cx, cy, outer * 1.15);
    halo.addColorStop(0, c.accent);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    g.globalAlpha = 0.16 + bass * 0.3;
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cy, outer * 1.15, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    const spokes = BANDS * 2;
    g.strokeStyle = paint;
    g.lineCap = "round";
    g.lineWidth = ((2 * Math.PI * r) / spokes) * 0.52;
    g.beginPath();
    for (let i = 0; i < spokes; i++) {
      const b = i < BANDS ? i : spokes - 1 - i;
      const v = m.bands[row + b] / 255;
      const a = Math.PI / 2 + ((i + 0.5) / spokes) * Math.PI * 2; // the bass is at the bottom, the air at the top
      const from = r + outer * 0.045;
      const to = from + 1 + v * (outer - from);
      g.moveTo(cx + Math.cos(a) * from, cy + Math.sin(a) * from);
      g.lineTo(cx + Math.cos(a) * to, cy + Math.sin(a) * to);
    }
    g.stroke();
    if (!s.picture) {
      // an empty middle would be a hole: the wave runs through it
      g.save();
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.globalAlpha = 0.72;
      g.fillStyle = c.ink;
      g.fill();
      g.globalAlpha = 1;
      g.clip();
      line(g, s, t, cx - r, cy, r * 2, r * 0.62, paint, Math.max(5, r * 0.028));
      g.restore();
    }
  } else if (s.look === "bars") {
    const n = s.picture || p.w <= p.h ? 32 : BANDS;
    const slot = p.piece.w / n;
    const bw = slot * 0.6;
    g.fillStyle = paint;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      // low notes in the middle, both ways out to the high ones
      const away = Math.abs(i + 0.5 - n / 2) / (n / 2);
      const at = away * (BANDS - 1);
      const b = Math.floor(at);
      const v = (m.bands[row + b] + (m.bands[row + Math.min(BANDS - 1, b + 1)] - m.bands[row + b]) * (at - b)) / 255;
      const bh = Math.max(bw, v * p.piece.h);
      g.roundRect(p.piece.x + i * slot + (slot - bw) / 2, cy - bh / 2, bw, bh, bw / 2);
    }
    g.fill();
  } else {
    g.globalAlpha = 0.28;
    line(g, s, t - 0.045, p.piece.x, cy, p.piece.w, p.piece.h * 0.5, paint, Math.max(5, p.piece.w * 0.008));
    g.globalAlpha = 1;
    line(g, s, t, p.piece.x, cy, p.piece.w, p.piece.h * 0.5, paint, Math.max(7, p.piece.w * 0.012));
  }

  if (s.picture && p.picture) {
    const b = p.picture;
    const k = 1 + bass * 0.025;
    const side = Math.min(s.picture.w, s.picture.h);
    g.save();
    g.translate(b.x + b.w / 2, b.y + b.h / 2);
    g.scale(k, k);
    g.beginPath();
    if (s.look === "ring") g.arc(0, 0, b.w / 2, 0, Math.PI * 2);
    else g.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, b.w * 0.05);
    g.clip();
    g.drawImage(s.picture.source, (s.picture.w - side) / 2, (s.picture.h - side) / 2, side, side, -b.w / 2, -b.h / 2, b.w, b.h);
    g.restore();
  }

  // there from the first frame: that one becomes the still picture of the post
  g.drawImage(layers.words, p.text.x, p.text.y);
  // how far the clip is
  const barW = p.text.align === "left" ? p.text.w * 0.6 : p.w * 0.36;
  const bx = p.text.align === "left" ? p.text.x : (p.w - barW) / 2;
  const by = p.text.y + p.text.h + p.h * 0.012;
  g.fillStyle = c.text;
  g.globalAlpha = 0.22;
  g.beginPath();
  g.roundRect(bx, by, barW, 6, 3);
  g.fill();
  g.globalAlpha = 0.95;
  g.beginPath();
  g.roundRect(bx, by, Math.max(6, barW * Math.min(1, t / s.seconds)), 6, 3);
  g.fill();
  g.restore();
}

/** The wave itself, as a scope shows it: held still by starting where it crosses zero going up. */
function line(g: Ctx, s: VideoScene, t: number, x: number, cy: number, w: number, half: number, paint: CanvasGradient, width: number): void {
  const { data, rate, from } = s.sound;
  const span = Math.floor(rate * 0.028);
  let at = Math.floor((from + Math.max(0, t)) * rate);
  for (let i = 0; i < span; i++) {
    const k = at + i;
    if (k > 0 && k < data.length && data[k - 1] <= 0 && data[k] > 0) {
      at = k;
      break;
    }
  }
  const points = 180;
  g.strokeStyle = paint;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  for (let i = 0; i <= points; i++) {
    const k = at + Math.floor((i / points) * span);
    let v = 0;
    for (let j = 0; j < 6; j++) v += (data[k + j] ?? 0) / 6;
    const edge = Math.sin((Math.PI * i) / points) ** 0.6;
    const y = cy - Math.max(-1, Math.min(1, v * 1.25)) * half * edge;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x + (w * i) / points, y);
  }
  g.stroke();
}
