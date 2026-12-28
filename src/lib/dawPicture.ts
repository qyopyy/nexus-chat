// 999 Studio (1.111.0) — a picture of a song: its waveform, name, tempo, key
// and length on a card in the studio's colours, as a PNG to post or to use as
// a cover sketch. The maths is separate from the drawing so it is unit tested.

import { type DawProject, keyLabel } from "./daw.ts";

export const PICTURE_W = 1600;
export const PICTURE_H = 900;

export interface WaveBar {
  /** loudest sample of the slice, 0..1 */
  peak: number;
  /** its average level (RMS), 0..1 */
  body: number;
}

/** The song as `count` bars. The loudest bar is 1, so a quiet mix fills the picture as well as a loud one does. */
export function waveBars(channels: readonly Float32Array[], count: number): WaveBar[] {
  const frames = channels[0]?.length ?? 0;
  const out: WaveBar[] = [];
  if (frames === 0 || count <= 0) return out;
  let top = 0;
  for (let b = 0; b < count; b++) {
    const from = Math.floor((b * frames) / count);
    const to = Math.max(from + 1, Math.floor(((b + 1) * frames) / count));
    // every sample of a four-minute song is 21 million reads: at most 2,000 a bar are looked at, which no eye can tell apart
    const step = Math.max(1, Math.floor((to - from) / 2000));
    let peak = 0;
    let sum = 0;
    let n = 0;
    for (const ch of channels) {
      for (let i = from; i < to && i < frames; i += step) {
        const v = Math.abs(ch[i]);
        if (v > peak) peak = v;
        sum += v * v;
        n += 1;
      }
    }
    if (peak > top) top = peak;
    out.push({ peak, body: n ? Math.sqrt(sum / n) : 0 });
  }
  if (top > 0) for (const b of out) {
    b.peak = Math.min(1, b.peak / top);
    b.body = Math.min(1, b.body / top);
  }
  return out;
}

/** 0 → "0:00", 83.4 → "1:23" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const pictureLine = (p: Pick<DawProject, "bpm" | "root" | "scale">, seconds: number) => `${p.bpm} bpm, ${keyLabel(p.root, p.scale)}, ${clock(seconds)}`;

/** Break a title into at most `lines` lines that fit; what is left over ends in an ellipsis. */
export function fitTitle(title: string, fits: (text: string) => boolean, lines = 2): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  const cut = (text: string) => {
    let t = text;
    while (t.length > 1 && !fits(`${t}…`)) t = t.slice(0, -1).trimEnd();
    return `${t}…`;
  };
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line && out.length < lines - 1) {
      out.push(line);
      line = words[i];
      if (!fits(line)) return [...out, cut([line, ...words.slice(i + 1)].join(" "))];
      continue;
    }
    return [...out, cut(line ? `${line} ${words.slice(i).join(" ")}` : words.slice(i).join(" "))];
  }
  if (line) out.push(line);
  return out.length ? out : ["Untitled"];
}

export interface PictureColors {
  ink: string;
  deck: string;
  text: string;
  dim: string;
  accent: string;
  accentText: string;
}

/** Draw the card. The colours are the ones of the theme the studio is in. */
export function drawPicture(ctx: CanvasRenderingContext2D, song: Pick<DawProject, "name" | "bpm" | "root" | "scale">, bars: readonly WaveBar[], seconds: number, c: PictureColors, font: string): void {
  const W = PICTURE_W;
  const H = PICTURE_H;
  const pad = 96;
  ctx.fillStyle = c.ink;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.72, H * 0.2, 0, W * 0.72, H * 0.2, W * 0.75);
  glow.addColorStop(0, c.deck);
  glow.addColorStop(1, c.ink);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // the song itself: one bar per slice, peaks behind, the body of the sound in front
  const mid = 372;
  const half = 236;
  const n = bars.length;
  const slot = (W - pad * 2) / Math.max(1, n);
  const w = Math.max(2, slot * 0.62);
  const paint = ctx.createLinearGradient(pad, 0, W - pad, 0);
  paint.addColorStop(0, c.accent);
  paint.addColorStop(1, c.accentText);
  const bar = (x: number, h: number) => {
    ctx.beginPath();
    ctx.roundRect(x, mid - h, w, h * 2, Math.min(w / 2, h));
    ctx.fill();
  };
  for (const [alpha, key] of [
    [0.34, "peak"],
    [1, "body"],
  ] as const) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = paint;
    bars.forEach((b, i) => bar(pad + i * slot + (slot - w) / 2, Math.max(2, b[key] * half)));
  }
  ctx.globalAlpha = 1;

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = c.text;
  ctx.font = `800 76px ${font}`;
  const lines = fitTitle(song.name, (t) => ctx.measureText(t).width <= W - pad * 2, 1);
  ctx.fillText(lines[0], pad, 742);
  ctx.fillStyle = c.dim;
  ctx.font = `500 34px ${font}`;
  ctx.fillText(pictureLine(song, seconds), pad, 804);
  ctx.font = `800 34px ${font}`;
  ctx.fillStyle = c.accentText;
  const mark = "999 Studio";
  ctx.fillText(mark, W - pad - ctx.measureText(mark).width, 804);
}
