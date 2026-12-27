// 999 Studio — the backdrop (1.104.0): a purple spiral galaxy painted once
// into a canvas. This file is the pure part: where everything goes, from a
// seed, so the sky is the same on every visit and can be tested. The painter
// at the bottom only needs a 2D canvas context.

import { toneColor } from "./dawLook.ts";

/** A small, fast seeded generator (mulberry32): the same seed gives the same sky. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Star colours: white, lavender, rose, blue-white. Stored as "r, g, b". */
export const STAR_TINTS = ["255, 255, 255", "216, 200, 255", "255, 208, 238", "196, 214, 255"] as const;

export interface GalaxyStar {
  /** position in CSS pixels */
  x: number;
  y: number;
  /** radius in CSS pixels */
  r: number;
  /** brightness 0..1 */
  a: number;
  /** index into STAR_TINTS */
  tint: number;
}

export interface GalaxyCloud {
  x: number;
  y: number;
  r: number;
  /** "r, g, b" */
  color: string;
  a: number;
}

export interface GalaxyPlan {
  w: number;
  h: number;
  /** the spiral: centre, radius along its long side, how flat it is seen, its tilt in radians */
  disc: { x: number; y: number; radius: number; flat: number; tilt: number };
  /** stars of the spiral: its arms, the thin disc between them, and the bulge */
  arms: GalaxyStar[];
  /** soft light along the arms (a star's r is the radius of its glow here) */
  glows: GalaxyStar[];
  /** stars of the sky around it */
  field: GalaxyStar[];
  /** a handful of bright stars that get a glow */
  bright: GalaxyStar[];
  /** the nebula */
  clouds: GalaxyCloud[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A screen side as a whole number of pixels, at least 1 (also for 0, NaN or a window that is not laid out yet). */
const side = (v: number) => (Number.isFinite(v) ? Math.max(1, Math.round(v)) : 1);

/** A bell-shaped random number around 0 (about −1..1) from three uniform ones. */
function bell(rnd: () => number): number {
  return (rnd() + rnd() + rnd()) * (2 / 3) - 1;
}

/**
 * Lay out the sky for a screen of w × h CSS pixels. The spiral sits in the
 * upper right: beside the heading of the projects screen and above its
 * cards, and over the first rows of a song. It is sized by the shorter
 * side, so a phone gets a whole galaxy and not a corner of one.
 */
export function planGalaxy(w: number, h: number, seed = 999): GalaxyPlan {
  const W = side(w);
  const H = side(h);
  const rnd = seeded(seed);
  const tall = H > W;
  const short = Math.min(W, H);
  const disc = {
    x: W * (tall ? 0.66 : 0.8),
    y: H * (tall ? 0.165 : 0.2),
    radius: short * (tall ? 0.66 : 0.54),
    flat: 0.44,
    tilt: -0.5,
  };
  const area = W * H;
  const cos = Math.cos(disc.tilt);
  const sin = Math.sin(disc.tilt);
  /** a point of the disc (its own flat coordinates) → the screen */
  const place = (dx: number, dy: number) => {
    const fy = dy * disc.flat;
    return { x: disc.x + dx * cos - fy * sin, y: disc.y + dx * sin + fy * cos };
  };

  // Two arms winding out one and a half turns, thick with stars near the middle and thinning outwards,
  // with soft light along them; between the arms a thin disc of fainter stars, so it reads as a galaxy
  // and not as two dotted lines.
  const arms: GalaxyStar[] = [];
  const glows: GalaxyStar[] = [];
  const armCount = Math.round(clamp(area / 230, 1500, 5600));
  const TURNS = 3 * Math.PI;
  for (let i = 0; i < armCount; i++) {
    const t = Math.pow(rnd(), 0.72); // 0 at the centre, 1 at the rim
    const arm = rnd() < 0.5 ? 0 : Math.PI;
    const spread = 0.07 + 0.2 * t;
    const angle = arm + t * TURNS + bell(rnd) * spread * 2.4;
    const dist = disc.radius * (0.06 + 0.94 * t) * (1 + bell(rnd) * spread * 0.6);
    const p = place(Math.cos(angle) * dist, Math.sin(angle) * dist);
    const glow = rnd();
    const tint = t < 0.22 ? (rnd() < 0.6 ? 0 : 2) : rnd() < 0.55 ? 1 : rnd() < 0.5 ? 3 : 2;
    arms.push({ x: p.x, y: p.y, r: 0.35 + glow * glow * 0.75, a: clamp((0.2 + glow * 0.55) * (1.1 - t * 0.6), 0.05, 0.9), tint });
    // one star in sixteen lights the dust around it
    if (i % 16 === 0) glows.push({ x: p.x, y: p.y, r: disc.radius * (0.05 + 0.06 * rnd()), a: 0.03 + 0.035 * (1 - t), tint: t < 0.3 ? 2 : 1 });
  }
  const between = Math.round(armCount * 0.45);
  for (let i = 0; i < between; i++) {
    const t = Math.pow(rnd(), 0.85);
    const angle = rnd() * Math.PI * 2;
    const p = place(Math.cos(angle) * disc.radius * t, Math.sin(angle) * disc.radius * t);
    arms.push({ x: p.x, y: p.y, r: 0.3 + rnd() * 0.35, a: clamp(0.07 + rnd() * 0.2 * (1.1 - t), 0.04, 0.3), tint: rnd() < 0.5 ? 1 : 3 });
  }
  // The bulge: a tight ball of stars in the middle.
  const bulge = Math.round(armCount * 0.16);
  for (let i = 0; i < bulge; i++) {
    const dist = disc.radius * 0.17 * Math.pow(rnd(), 1.5);
    const angle = rnd() * Math.PI * 2;
    const p = place(Math.cos(angle) * dist, Math.sin(angle) * dist * 1.25);
    arms.push({ x: p.x, y: p.y, r: 0.4 + rnd() * 0.5, a: 0.3 + rnd() * 0.5, tint: rnd() < 0.7 ? 0 : 2 });
  }

  // The sky around it: mostly faint, a few clear.
  const field: GalaxyStar[] = [];
  const fieldCount = Math.round(clamp(area / 1500, 240, 1500));
  for (let i = 0; i < fieldCount; i++) {
    const power = Math.pow(rnd(), 3);
    field.push({ x: rnd() * W, y: rnd() * H, r: 0.4 + power * 0.95, a: 0.14 + power * 0.72, tint: Math.floor(rnd() * STAR_TINTS.length) });
  }

  const bright: GalaxyStar[] = [];
  const brightCount = Math.round(clamp(area / 130000, 4, 10));
  for (let i = 0; i < brightCount; i++) {
    bright.push({ x: (0.04 + rnd() * 0.92) * W, y: (0.04 + rnd() * 0.92) * H, r: 1.1 + rnd() * 0.7, a: 0.75 + rnd() * 0.25, tint: i % STAR_TINTS.length });
  }

  // The nebula: big soft clouds in violet, indigo and magenta. Fixed places, so the picture is composed, not random.
  const far = Math.max(W, H);
  const clouds: GalaxyCloud[] = [
    { x: W * 0.9, y: H * 0.02, r: far * 0.62, color: "124, 77, 255", a: 0.3 },
    { x: W * -0.08, y: H * 0.34, r: far * 0.5, color: "76, 52, 214", a: 0.26 },
    { x: W * 0.3, y: H * 1.04, r: far * 0.58, color: "168, 62, 232", a: 0.2 },
    { x: W * 1.04, y: H * 0.78, r: far * 0.42, color: "224, 86, 200", a: 0.13 },
    { x: W * 0.42, y: H * 0.4, r: far * 0.34, color: "58, 40, 150", a: 0.2 },
  ];

  return { w: W, h: H, disc, arms, glows, field, bright, clouds };
}

/** The part of a 2D canvas context the painter uses (so a test can hand it a recorder). */
export interface GalaxyCanvas {
  fillStyle: string | CanvasGradient | CanvasPattern;
  globalCompositeOperation: string;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  fill(): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(a: number): void;
  scale(x: number, y: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): CanvasGradient;
}

/** The colours of empty space, top to bottom. The first is also the page colour before the canvas is painted. */
export const SPACE = ["#0c0622", "#07040f", "#05030b"] as const;

/** How a theme re-tones the sky: degrees round the colour wheel, and how much colour is kept (dawLook.ts). */
export interface SkyTone {
  turn: number;
  keep: number;
}
const PLAIN: SkyTone = { turn: 0, keep: 1 };

/** The star tints as this tone paints them, worked out once per painting. */
const tintsFor = (tone: SkyTone) => STAR_TINTS.map((t) => toneColor(t, tone));

/**
 * The soft part of the sky: space itself, the nebula, the spiral's haze,
 * its bright middle, the light along its arms, and the darkening towards
 * the edges. `scale` is canvas pixels per CSS pixel.
 *
 * Nothing in it has an edge, so it can be painted on a canvas a quarter of
 * the size and stretched (paintSky in DawGalaxy.tsx does). Measured in
 * Chrome, filling a full-size canvas with it was about two thirds of the
 * whole painting time.
 */
export function paintNebula(g: GalaxyCanvas, plan: GalaxyPlan, scale = 1, tone: SkyTone = PLAIN): void {
  const tints = tintsFor(tone);
  const tintOf = (s: GalaxyStar) => tints[s.tint] ?? tints[0];
  const t = (rgb: string) => toneColor(rgb, tone);
  const W = plan.w * scale;
  const H = plan.h * scale;
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, t(SPACE[0]));
  sky.addColorStop(0.55, t(SPACE[1]));
  sky.addColorStop(1, t(SPACE[2]));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // Light adds up: clouds over clouds, the spiral over the clouds.
  g.globalCompositeOperation = "lighter";
  for (const c of plan.clouds) {
    const grad = g.createRadialGradient(c.x * scale, c.y * scale, 0, c.x * scale, c.y * scale, c.r * scale);
    const cc = t(c.color);
    grad.addColorStop(0, `rgba(${cc}, ${c.a})`);
    grad.addColorStop(0.45, `rgba(${cc}, ${(c.a * 0.42).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${cc}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  }

  // The disc's own haze and its bright middle, seen at the disc's tilt.
  const d = plan.disc;
  const R = d.radius * scale;
  g.save();
  g.translate(d.x * scale, d.y * scale);
  g.rotate(d.tilt);
  g.scale(1, d.flat);
  const haze = g.createRadialGradient(0, 0, 0, 0, 0, R);
  haze.addColorStop(0, `rgba(${t("206, 180, 255")}, 0.34)`);
  haze.addColorStop(0.3, `rgba(${t("150, 110, 255")}, 0.16)`);
  haze.addColorStop(0.7, `rgba(${t("110, 70, 230")}, 0.06)`);
  haze.addColorStop(1, `rgba(${t("110, 70, 230")}, 0)`);
  g.fillStyle = haze;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.save();
  g.translate(d.x * scale, d.y * scale);
  g.rotate(d.tilt);
  g.scale(1, 0.72);
  const core = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.2);
  core.addColorStop(0, `rgba(${t("255, 246, 255")}, 0.64)`);
  core.addColorStop(0.28, `rgba(${t("232, 204, 255")}, 0.34)`);
  core.addColorStop(1, `rgba(${t("180, 130, 255")}, 0)`);
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, R * 0.2, 0, Math.PI * 2);
  g.fill();
  g.restore();

  for (const s of plan.glows) {
    const light = g.createRadialGradient(s.x * scale, s.y * scale, 0, s.x * scale, s.y * scale, s.r * scale);
    light.addColorStop(0, `rgba(${tintOf(s)}, ${s.a.toFixed(3)})`);
    light.addColorStop(1, `rgba(${tintOf(s)}, 0)`);
    g.fillStyle = light;
    g.beginPath();
    g.arc(s.x * scale, s.y * scale, s.r * scale, 0, Math.PI * 2);
    g.fill();
  }

  // Darker towards the edges, so whatever sits on top of the sky stays readable.
  g.globalCompositeOperation = "source-over";
  const far = Math.hypot(W, H) / 2;
  const edge = g.createRadialGradient(W / 2, H * 0.42, far * 0.35, W / 2, H * 0.42, far * 1.05);
  edge.addColorStop(0, `rgba(${t("5, 3, 11")}, 0)`);
  edge.addColorStop(1, `rgba(${t("5, 3, 11")}, 0.58)`);
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
}

/**
 * The sharp part: every star, over a nebula that is already there. Stars
 * are points, so this one is painted at the screen's own pixels.
 */
export function paintStars(g: GalaxyCanvas, plan: GalaxyPlan, scale = 1, tone: SkyTone = PLAIN): void {
  const tints = tintsFor(tone);
  const tintOf = (s: GalaxyStar) => tints[s.tint] ?? tints[0];
  g.globalCompositeOperation = "lighter";
  const dot = (s: GalaxyStar) => {
    g.globalAlpha = s.a;
    const size = s.r * 2 * scale;
    if (size <= 2.2) g.fillRect(s.x * scale - size / 2, s.y * scale - size / 2, size, size);
    else {
      g.beginPath();
      g.arc(s.x * scale, s.y * scale, size / 2, 0, Math.PI * 2);
      g.fill();
    }
  };
  // One colour at a time, with each star's brightness as the canvas's own alpha, so the canvas is not
  // handed a new colour for every one of ten thousand stars. Light adds up the same in any order.
  for (let tint = 0; tint < STAR_TINTS.length; tint++) {
    g.fillStyle = `rgb(${tints[tint]})`;
    for (const s of plan.arms) if ((STAR_TINTS[s.tint] ? s.tint : 0) === tint) dot(s);
    for (const s of plan.field) if ((STAR_TINTS[s.tint] ? s.tint : 0) === tint) dot(s);
  }
  g.globalAlpha = 1;
  for (const s of plan.bright) {
    const glow = g.createRadialGradient(s.x * scale, s.y * scale, 0, s.x * scale, s.y * scale, s.r * 7 * scale);
    glow.addColorStop(0, `rgba(${tintOf(s)}, ${(s.a * 0.55).toFixed(3)})`);
    glow.addColorStop(1, `rgba(${tintOf(s)}, 0)`);
    g.fillStyle = glow;
    g.beginPath();
    g.arc(s.x * scale, s.y * scale, s.r * 7 * scale, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgb(${tintOf(s)})`;
    dot(s);
    g.globalAlpha = 1;
  }
  g.globalCompositeOperation = "source-over";
}

/** The whole sky on one canvas, at one size: the nebula, then the stars. */
export function paintGalaxy(g: GalaxyCanvas, plan: GalaxyPlan, scale = 1, tone: SkyTone = PLAIN): void {
  paintNebula(g, plan, scale, tone);
  paintStars(g, plan, scale, tone);
}

/** How much smaller than the sky the nebula is painted before it is stretched over it. */
export const NEBULA_SHRINK = 4;

/**
 * The size to paint at: the screen's own pixels, but never more than two
 * per CSS pixel and never longer than `maxSide` on the long side (a canvas
 * much bigger than that costs memory on a phone for stars nobody can see).
 */
export function galaxyCanvasSize(w: number, h: number, dpr: number, maxSide = 2200): { width: number; height: number; scale: number } {
  const W = side(w);
  const H = side(h);
  let scale = clamp(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 1, 2);
  const long = Math.max(W, H) * scale;
  if (long > maxSide) scale *= maxSide / long;
  return { width: Math.max(1, Math.round(W * scale)), height: Math.max(1, Math.round(H * scale)), scale };
}

/**
 * Does a sky painted for (pw × ph) still serve a window of (w × h)? It is
 * stretched to cover the window, so it does until the window turns (portrait
 * to landscape) or grows well beyond what was painted.
 */
export function galaxyStillFits(pw: number, ph: number, w: number, h: number): boolean {
  if (pw <= 0 || ph <= 0) return false;
  if (pw > ph !== w > h && Math.abs(w - h) > 80) return false;
  return w <= pw * 1.3 && h <= ph * 1.3;
}
