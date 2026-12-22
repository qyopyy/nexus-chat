// Nexus Snap Pro tools (1.55.0): the pure logic behind the camera's second
// toolbox — histogram, skin/portrait/night pixel work, burst & booth plans,
// strip/collage layouts, QR actions, voice-shutter words, placed stickers,
// capture details and gallery memories. No DOM in here (canvas drawing lives
// in the components); everything is testable with plain number arrays.

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

// ---------------------------------------------------------------- histogram

export const HIST_BINS = 64;

export type Histogram = { r: number[]; g: number[]; b: number[]; lum: number[]; peak: number };

/** 64-bin RGB + luminance histogram of an RGBA buffer, normalised so the tallest bin is 1. Alpha is ignored. */
export function histogramBins(data: ArrayLike<number>, bins = HIST_BINS): Histogram {
  const r = new Array<number>(bins).fill(0);
  const g = new Array<number>(bins).fill(0);
  const b = new Array<number>(bins).fill(0);
  const lum = new Array<number>(bins).fill(0);
  const scale = 256 / bins;
  let peak = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const ri = Math.min(bins - 1, Math.floor(data[i] / scale));
    const gi = Math.min(bins - 1, Math.floor(data[i + 1] / scale));
    const bi = Math.min(bins - 1, Math.floor(data[i + 2] / scale));
    const li = Math.min(bins - 1, Math.floor((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / scale));
    if (++r[ri] > peak) peak = r[ri];
    if (++g[gi] > peak) peak = g[gi];
    if (++b[bi] > peak) peak = b[bi];
    if (++lum[li] > peak) peak = lum[li];
  }
  if (peak > 0) for (const arr of [r, g, b, lum]) for (let i = 0; i < bins; i++) arr[i] = arr[i] / peak;
  return { r, g, b, lum, peak };
}

/** Mean luminance 0..1 — used for the "looks dark / looks blown out" hint under the histogram. */
export function meanLuminance(data: ArrayLike<number>): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 16) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    n++;
  }
  return n ? sum / n / 255 : 0;
}

export const exposureHint = (mean: number): string =>
  mean < 0.16 ? "Looks dark — try Night boost" : mean > 0.9 ? "Looks blown out — tap a bright spot to expose" : "";

// ---------------------------------------------------------------- pixel work

/** One 3×3 box-blur pass over an RGBA buffer (returns a new buffer; edges clamp). */
export function boxBlur(data: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx));
          const i = (yy * w + xx) * 4;
          r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = data[o + 3];
    }
  }
  return out;
}

/** How skin-like a colour is (0..1): warm, red-dominant, mid-bright. Cheap and honest — a soft mask, not face detection. */
export function skinWeight(r: number, g: number, b: number): number {
  if (r < 60 || r <= g || g < b * 0.8) return 0;
  const warm = Math.min(1, (r - b) / 90);
  const bright = r > 240 && g > 220 ? 0.4 : 1;
  return Math.max(0, Math.min(1, warm)) * bright;
}

/**
 * Beauty / skin smoothing, in place. Each pixel leans toward its blurred
 * version, weighted by how skin-like it is, so eyes, hair and backgrounds
 * stay sharp. `amount` 0..1 (the slider's 0..100 ÷ 100).
 */
export function applyBeauty(data: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const a = Math.max(0, Math.min(1, amount));
  if (!a || !w || !h) return;
  const soft = boxBlur(boxBlur(data, w, h), w, h);
  for (let i = 0; i + 3 < data.length; i += 4) {
    const k = a * 0.85 * skinWeight(data[i], data[i + 1], data[i + 2]);
    if (k <= 0) continue;
    data[i] = data[i] + (soft[i] - data[i]) * k;
    data[i + 1] = data[i + 1] + (soft[i + 1] - data[i + 1]) * k;
    data[i + 2] = data[i + 2] + (soft[i + 2] - data[i + 2]) * k;
  }
}

/**
 * Portrait blur, in place: a simulated depth blur. The centre ellipse (where
 * the subject usually is) stays sharp; the corners lean into a blurred copy.
 * `strength` 0..1. It is a simulation and the UI says so.
 */
export function applyPortraitBlur(data: Uint8ClampedArray, w: number, h: number, strength: number): void {
  const s = Math.max(0, Math.min(1, strength));
  if (!s || !w || !h) return;
  const soft = boxBlur(boxBlur(boxBlur(data, w, h), w, h), w, h);
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // normalised elliptical distance from the centre: 0 centre → 1 corner
      const d = Math.hypot((x - cx) / (w * 0.62), (y - cy) / (h * 0.62));
      const t = Math.max(0, Math.min(1, (d - 0.55) / 0.6));
      const k = t * t * s;
      if (k <= 0.01) continue;
      const i = (y * w + x) * 4;
      data[i] = data[i] + (soft[i] - data[i]) * k;
      data[i + 1] = data[i + 1] + (soft[i + 1] - data[i + 1]) * k;
      data[i + 2] = data[i + 2] + (soft[i + 2] - data[i + 2]) * k;
    }
  }
}

/** Night boost, in place: a gamma lift that opens shadows more than highlights, plus a gentle gain. `amount` 0..1. */
export function applyNightBoost(data: Uint8ClampedArray, amount: number): void {
  const a = Math.max(0, Math.min(1, amount));
  if (!a) return;
  const gamma = 1 - 0.38 * a; // 1 → 0.62
  const gain = 1 + 0.12 * a;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = clamp255(Math.pow(v / 255, gamma) * 255 * gain);
  for (let i = 0; i + 3 < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
}

// ---------------------------------------------------------------- burst & booth

export const BURST_COUNTS = [0, 3, 5, 10] as const;
export const parseBurst = (raw: string | null | undefined): number => {
  const n = Number(raw);
  return (BURST_COUNTS as readonly number[]).includes(n) ? n : 0;
};
export const nextBurst = (cur: number): number => BURST_COUNTS[(Math.max(0, (BURST_COUNTS as readonly number[]).indexOf(cur)) + 1) % BURST_COUNTS.length];
/** Pause between burst frames: long enough for the encoder, short enough to feel like a burst. */
export const BURST_GAP_MS = 320;

export const BOOTH_SHOTS = 4;
/** Seconds of countdown before each photobooth frame. */
export const BOOTH_COUNT_SEC = 3;

export type StripCell = { x: number; y: number; w: number; h: number };
/** A vertical photobooth strip: photo cells with a white border and a footer for the Nexus wordmark. */
export function stripLayout(photoW: number, photoH: number, count: number): { w: number; h: number; cells: StripCell[]; footerH: number } {
  const border = Math.max(8, Math.round(photoW * 0.045));
  const gap = Math.max(6, Math.round(photoW * 0.03));
  const footerH = Math.round(photoH * 0.34);
  const w = photoW + border * 2;
  const h = border + count * photoH + (count - 1) * gap + gap + footerH + border;
  const cells: StripCell[] = [];
  for (let i = 0; i < count; i++) cells.push({ x: border, y: border + i * (photoH + gap), w: photoW, h: photoH });
  return { w, h, cells, footerH };
}

/** Grid cells for a 2-, 3- or 4-photo collage on a square canvas (3 = one wide + two small). */
export function collageLayout(n: number, size: number, gapRatio = 0.012): { cells: StripCell[]; gap: number } {
  const gap = Math.max(2, Math.round(size * gapRatio));
  const half = Math.floor((size - gap) / 2);
  const cell = (x: number, y: number, w: number, h: number): StripCell => ({ x, y, w, h });
  if (n <= 2) return { gap, cells: [cell(0, 0, half, size), cell(half + gap, 0, size - half - gap, size)] };
  if (n === 3)
    return {
      gap,
      cells: [cell(0, 0, size, half), cell(0, half + gap, half, size - half - gap), cell(half + gap, half + gap, size - half - gap, size - half - gap)],
    };
  return {
    gap,
    cells: [
      cell(0, 0, half, half),
      cell(half + gap, 0, size - half - gap, half),
      cell(0, half + gap, half, size - half - gap),
      cell(half + gap, half + gap, size - half - gap, size - half - gap),
    ],
  };
}

// ---------------------------------------------------------------- QR codes

export type QrAction = { kind: "url" | "wifi" | "tel" | "email" | "text"; text: string; href: string | null; label: string };

/** What to offer for a scanned code: open a link, copy a Wi-Fi password hint, call, email, or just copy the text. */
export function qrAction(raw: string): QrAction {
  const text = (raw ?? "").trim().slice(0, 2000);
  if (/^https?:\/\/\S+$/i.test(text)) return { kind: "url", text, href: text, label: "Open link" };
  if (/^WIFI:/i.test(text)) {
    const ssid = /S:((?:\\.|[^;\\])*);/i.exec(text)?.[1]?.replace(/\\(.)/g, "$1") ?? "";
    return { kind: "wifi", text, href: null, label: ssid ? `Wi-Fi: ${ssid} — copy the code to read the password` : "Copy Wi-Fi code" };
  }
  if (/^tel:/i.test(text)) return { kind: "tel", text, href: text, label: "Call number" };
  if (/^mailto:/i.test(text)) return { kind: "email", text, href: text, label: "Send email" };
  return { kind: "text", text, href: null, label: "Copy text" };
}

// ---------------------------------------------------------------- voice shutter

const SHUTTER_WORDS = ["cheese", "snap", "photo", "capture", "smile", "shoot"];

/** True when a speech transcript contains a shutter word as its own word. */
export function isShutterWord(transcript: string): boolean {
  const words = (transcript ?? "").toLowerCase().split(/[^a-zà-ÿ]+/i).filter(Boolean);
  return words.some((w) => SHUTTER_WORDS.includes(w));
}

// ---------------------------------------------------------------- placed stickers

export type PlacedSticker = { id: string; emoji: string; /** centre, 0..1 of the photo */ x: number; y: number; /** size as a fraction of photo width */ size: number };

export const PLACED_STICKER_EMOJI = ["🔥", "💀", "🖤", "😎", "👑", "✨", "🦋", "⭐", "💎", "🎧", "📍", "🎄", "❄️", "🥂", "💯", "👀"];
export const MAX_PLACED_STICKERS = 6;

export const clampPlaced = (s: PlacedSticker): PlacedSticker => ({
  ...s,
  x: Math.max(0.04, Math.min(0.96, s.x)),
  y: Math.max(0.04, Math.min(0.96, s.y)),
  size: Math.max(0.08, Math.min(0.45, s.size)),
});

/** Pixel placement for baking a placed sticker into a photo of w×h. */
export function placedStickerPx(s: PlacedSticker, w: number, h: number): { x: number; y: number; fontPx: number } {
  const c = clampPlaced(s);
  return { x: Math.round(c.x * w), y: Math.round(c.y * h), fontPx: Math.max(16, Math.round(c.size * w)) };
}

// ---------------------------------------------------------------- details

export type CaptureMeta = {
  name: string;
  bytes: number;
  w?: number | null;
  h?: number | null;
  mime?: string | null;
  when?: Date | string | null;
  durationMs?: number | null;
  effect?: string | null;
  ratio?: string | null;
  quality?: string | null;
  facing?: string | null;
  zoom?: number | null;
};

export const snapBytes = (n: number): string => {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
};

/** Label/value rows for the capture-details sheet; missing facts are left out, never guessed. */
export function captureDetails(m: CaptureMeta): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [{ label: "File", value: m.name }];
  if (m.w && m.h) rows.push({ label: "Size", value: `${m.w} × ${m.h}px` });
  rows.push({ label: "File size", value: snapBytes(m.bytes) });
  if (m.mime) rows.push({ label: "Format", value: m.mime.replace("image/", "").replace("video/", "").toUpperCase() });
  if (m.when) rows.push({ label: "Taken", value: new Date(m.when).toLocaleString() });
  if (m.durationMs) rows.push({ label: "Length", value: `${(m.durationMs / 1000).toFixed(1)}s` });
  if (m.effect && m.effect !== "none") rows.push({ label: "Effect", value: m.effect });
  if (m.ratio && m.ratio !== "full") rows.push({ label: "Ratio", value: m.ratio });
  if (m.quality) rows.push({ label: "Quality", value: m.quality });
  if (m.facing) rows.push({ label: "Camera", value: m.facing === "user" ? "Front" : "Back" });
  if (m.zoom && m.zoom > 1.01) rows.push({ label: "Zoom", value: `${m.zoom.toFixed(1)}×` });
  return rows;
}

// ---------------------------------------------------------------- memories

export type MemoryFile = { id: string; created_at: string };

/** Same month-and-day in an earlier year — the "on this day" memories. Newest first. */
export function onThisDay<T extends MemoryFile>(files: readonly T[], now: Date): T[] {
  const m = now.getMonth();
  const d = now.getDate();
  const y = now.getFullYear();
  return files
    .filter((f) => {
      const t = new Date(f.created_at);
      return !Number.isNaN(t.getTime()) && t.getMonth() === m && t.getDate() === d && t.getFullYear() < y;
    })
    .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
}

/** "1 year ago today", "3 years ago today". */
export function memoryLabel(createdAt: string, now: Date): string {
  const years = now.getFullYear() - new Date(createdAt).getFullYear();
  return years <= 1 ? "1 year ago today" : `${years} years ago today`;
}
