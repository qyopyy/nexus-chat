"use client";

import { useEffect, useRef, useState } from "react";
import type { GeniusVfxId, GeniusVfxSceneId, LyricLine } from "@/lib/genius";
import {
  clamp01,
  createFallbackSignal,
  createSectionTracker,
  createSignalProcessor,
  initialAutoState,
  nextAutoScene,
  zeroSignal,
  type VfxSignal,
} from "@/lib/geniusVfx";

/**
 * Audio-reactive VFX backdrop for the Genius player (1.90.0; the four
 * dark/occult scenes — Pentagram, Hellgate, Blood Moon, Ritual Circle —
 * were added in 1.91.0 on the same engine signal; 1.96.0 adds the
 * engine's flash pulse — strong beats/onsets strobing scene cores —
 * and four flashing-element scenes: Flashing Ghost, Apparition,
 * Poltergeist and Jack-o'-Lantern).
 *
 * A canvas layered UNDER the lyrics inside the Genius stage. The signal
 * comes from the panel's single Web Audio analyser (the panel owns the
 * one createMediaElementSource graph per audio element — this component
 * never creates a second source or context; it only reads the analyser
 * the panel already hooked). When no analyser exists (Web Audio blocked
 * / tainted), the fallback signal drives the same scenes from the lyric
 * timestamps instead.
 *
 * Performance rules: the rAF loop runs only while the song is playing,
 * the tab is visible and the panel is on screen; particle counts scale
 * down on coarse pointers / small stages; DPR is capped. Unmount cancels
 * the loop and disconnects every observer. Reduced motion (app pref,
 * Data Saver — both collapse the choice to "off" before this mounts —
 * or the OS setting, checked here) means no canvas at all.
 */

type Frame = {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  /** CSS-pixel size of the stage. */
  w: number;
  h: number;
  dpr: number;
  sig: VfxSignal;
  /** Seconds since the previous frame (0 for a static frame). */
  dt: number;
  /** Seconds of scene time (pauses with the song). */
  t: number;
};

type SceneDraw = (f: Frame) => void;

/* ── shared helpers ─────────────────────────────────────────────────── */

/** Deterministic RNG so a scene's layout is stable between mounts. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pre-rendered radial glow dot — drawing sprites beats shadowBlur. */
function glowSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const x = c.getContext("2d")!;
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.5)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, 64, 64);
  return c;
}

function fillBg(ctx: CanvasRenderingContext2D, w: number, h: number, top: string, bottom: string) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

type Particle = { x: number; y: number; vx: number; vy: number; r: number; seed: number; hue: number };

function risingEmbers(count: number, seed: number, speed: [number, number]): Particle[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    x: rand(),
    y: rand(),
    vx: (rand() - 0.5) * 0.008,
    vy: speed[0] + rand() * (speed[1] - speed[0]),
    r: 3 + rand() * 9,
    seed: rand() * Math.PI * 2,
    hue: rand(),
  }));
}

function drawEmbers(f: Frame, parts: Particle[], sprite: HTMLCanvasElement, energy: number, baseAlpha: number) {
  const { ctx, w, h, sig, dt, t } = f;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const p of parts) {
    p.y -= p.vy * dt * (0.55 + energy * 0.9);
    p.x += p.vx * dt + Math.sin(t * 1.4 + p.seed) * 0.0006;
    if (p.y < -0.04) {
      p.y = 1.03;
      p.x = Math.random();
    }
    if (p.x < -0.03) p.x = 1.02;
    if (p.x > 1.03) p.x = -0.02;
    const flicker = 0.62 + 0.38 * Math.sin(t * (5 + p.hue * 6) + p.seed * 7);
    const size = p.r * (1 + sig.beatPulse * 0.25);
    ctx.globalAlpha = baseAlpha * flicker * (0.55 + energy * 0.65);
    ctx.drawImage(sprite, p.x * w - size, p.y * h - size, size * 2, size * 2);
  }
  ctx.restore();
}

/* ── rune rings (Pentagram / Ritual Circle) ─────────────────────────── */

/** One generic rune-like glyph: a stem plus 2–3 branch strokes, in a unit
 *  box. Original procedural marks — no real alphabet, no copied sigils. */
type RuneGlyph = { segs: [number, number, number, number][] };

function runeGlyphs(count: number, seed: number): RuneGlyph[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const segs: [number, number, number, number][] = [[0.5, 0.08, 0.5, 0.92]];
    const branches = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < branches; i++) {
      const y = 0.15 + rand() * 0.55;
      const dir = rand() > 0.5 ? 1 : -1;
      segs.push([0.5, y, 0.5 + dir * (0.18 + rand() * 0.22), y + (rand() - 0.5) * 0.42]);
    }
    return { segs };
  });
}

/** Draw `glyphs` evenly around a circle of radius `r`, rotated by `rot`
 *  (radians) so the whole ring turns as one piece. `rgb` is an "r,g,b"
 *  triplet; the glyphs stand upright relative to the radius. */
function drawRuneRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  glyphs: RuneGlyph[],
  rgb: string,
  glyphSize: number,
  alpha: number,
) {
  const n = glyphs.length;
  if (!n || r <= 0) return;
  ctx.save();
  ctx.strokeStyle = `rgba(${rgb},1)`;
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
  ctx.lineWidth = Math.max(1, glyphSize * 0.16);
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + Math.PI / 2);
    ctx.scale(glyphSize, glyphSize);
    ctx.translate(-0.5, -0.5);
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of glyphs[i].segs) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/* ── Inferno ────────────────────────────────────────────────────────── */

function createInferno(q: number): SceneDraw {
  const embers = risingEmbers(Math.round(110 * q), 1901, [0.03, 0.1]);
  const sprite = glowSprite(255, 140, 30);
  const hotSprite = glowSprite(255, 205, 90);
  const wisps = [0.14, 0.33, 0.55, 0.76, 0.92].map((cx, i) => ({ cx, phase: i * 1.93 }));
  let glitchUntil = -1;
  let lastGlitch = -1;
  return (f) => {
    const { ctx, w, h, sig, t } = f;
    fillBg(ctx, w, h, "#070101", "#1a0302");
    // Deep glow breathing with the bass, low in the frame.
    const glow = ctx.createRadialGradient(w / 2, h * 1.08, 0, w / 2, h * 1.08, w * 0.75);
    glow.addColorStop(0, `rgba(255,72,0,${0.13 + sig.bass * 0.17})`);
    glow.addColorStop(1, "rgba(255,72,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    // Energy wisps: thick soft ribbons rising and swaying.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const wsp of wisps) {
      for (const pass of [0, 1]) {
        const grad = ctx.createLinearGradient(0, h, 0, 0);
        const a = (pass === 0 ? 0.05 + sig.mid * 0.07 : 0.08 + sig.mid * 0.1) * (0.7 + sig.energy * 0.6);
        grad.addColorStop(0, "rgba(255,60,0,0)");
        grad.addColorStop(0.35, `rgba(255,${pass === 0 ? 90 : 140},10,${a})`);
        grad.addColorStop(0.75, `rgba(255,${pass === 0 ? 160 : 215},70,${a * 0.9})`);
        grad.addColorStop(1, "rgba(255,220,120,0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = pass === 0 ? Math.max(18, h * 0.1) : Math.max(7, h * 0.035);
        ctx.beginPath();
        for (let s = 0; s <= 14; s++) {
          const y = h * 1.04 - (s / 14) * h * 1.12;
          const x = wsp.cx * w + Math.sin(y * 0.012 + t * 0.85 + wsp.phase) * w * 0.045 + Math.sin(t * 0.45 + wsp.phase) * 9;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    // Lava waves along the floor, amplitude driven by the bass.
    const layers = ["rgba(255,96,0,0.30)", "rgba(232,44,0,0.28)", "rgba(168,12,0,0.34)"];
    for (let i = 0; i < 3; i++) {
      const baseY = h * (0.8 + i * 0.065);
      const grad = ctx.createLinearGradient(0, baseY - 16, 0, h);
      grad.addColorStop(0, layers[i]);
      grad.addColorStop(1, "rgba(40,2,0,0.55)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 14) {
        const y =
          baseY +
          Math.sin(x * 0.011 + t * (0.8 + i * 0.35) + i * 1.7) * (5 + sig.bass * 20 + i * 3) +
          Math.sin(x * 0.023 - t * 1.25 + i) * (3 + sig.bass * 8);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    drawEmbers(f, embers, sig.energy > 0.55 ? hotSprite : sprite, sig.energy, 0.75);
    // Flash wash (1.96.0): a hot breath of light rolls up from the lava
    // floor on strong hits.
    if (sig.flashPulse > 0.03) {
      const fg = ctx.createLinearGradient(0, h, 0, h * 0.2);
      fg.addColorStop(0, `rgba(255,196,110,${sig.flashPulse * 0.22})`);
      fg.addColorStop(1, "rgba(255,196,110,0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, h);
    }
    // Glitch burst on the heavy beats: slice the frame against itself.
    if ((sig.beatPulse > 0.82 || sig.flashPulse > 0.85) && t - lastGlitch > 0.3) {
      glitchUntil = t + 0.13;
      lastGlitch = t;
    }
    if (t < glitchUntil) {
      const D = f.dpr;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 7; i++) {
        const sy = Math.random() * h;
        const sh = 2 + Math.random() * 11;
        const dx = (Math.random() - 0.5) * 38 * sig.beatPulse;
        ctx.drawImage(f.canvas, 0, sy * D, w * D, sh * D, dx * D, sy * D, w * D, sh * D);
      }
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 4; i++) {
        const y = Math.random() * h;
        ctx.fillStyle = "rgba(255,40,30,0.20)";
        ctx.fillRect(0, y, w, 1.6);
        ctx.fillStyle = "rgba(255,190,90,0.14)";
        ctx.fillRect(0, y + 2.5, w, 1.2);
      }
      ctx.restore();
    }
  };
}

/* ── Ember Drift ────────────────────────────────────────────────────── */

function createEmberDrift(q: number): SceneDraw {
  const sparks = risingEmbers(Math.round(55 * q), 733, [0.008, 0.026]);
  const sprite = glowSprite(255, 160, 60);
  const rand = mulberry32(41);
  const bokeh = Array.from({ length: 12 }, () => ({
    x: rand(),
    y: rand(),
    r: 34 + rand() * 70,
    phase: rand() * Math.PI * 2,
    speed: 0.004 + rand() * 0.008,
  }));
  return (f) => {
    const { ctx, w, h, sig, t } = f;
    fillBg(ctx, w, h, "#050202", "#130604");
    for (const b of bokeh) {
      b.y -= b.speed * f.dt * 10;
      if (b.y < -0.25) b.y = 1.25;
      const x = (b.x + Math.sin(t * 0.11 + b.phase) * 0.02) * w;
      const grad = ctx.createRadialGradient(x, b.y * h, 0, x, b.y * h, b.r);
      grad.addColorStop(0, `rgba(255,150,60,${0.05 + 0.028 * Math.sin(t * 0.6 + b.phase)})`);
      grad.addColorStop(1, "rgba(255,150,60,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(x - b.r, b.y * h - b.r, b.r * 2, b.r * 2);
    }
    const glow = ctx.createRadialGradient(w / 2, h * 1.1, 0, w / 2, h * 1.1, w * 0.7);
    glow.addColorStop(0, `rgba(255,110,30,${0.05 + sig.energy * 0.06})`);
    glow.addColorStop(1, "rgba(255,110,30,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    drawEmbers(f, sparks, sprite, sig.energy * 0.6, 0.5);
  };
}

/* ── Neon Pulse ─────────────────────────────────────────────────────── */

function createNeonPulse(q: number): SceneDraw {
  const rings: { r: number; a: number; cyan: boolean }[] = [];
  let lastRing = -1;
  const bars = 28;
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#030109", "#0b0220");
    const cx = w / 2;
    const cy = h * 0.5;
    const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.55);
    halo.addColorStop(0, `rgba(139,92,255,${0.07 + sig.beatPulse * 0.13 + sig.flashPulse * 0.15})`);
    halo.addColorStop(1, "rgba(139,92,255,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    // Shockwave rings on beats — strong flashes fire one too (1.96.0).
    if ((sig.beatPulse > 0.72 || sig.flashPulse > 0.8) && t - lastRing > 0.14) {
      rings.push({ r: 8, a: 0.85, cyan: rings.length % 2 === 0 });
      lastRing = t;
      if (rings.length > 7) rings.shift();
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.r += dt * (130 + sig.energy * 190);
      ring.a -= dt * 0.85;
      if (ring.a <= 0 || ring.r > w * 0.75) {
        rings.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.strokeStyle = ring.cyan ? `rgba(34,211,238,${ring.a * 0.8})` : `rgba(192,108,255,${ring.a * 0.8})`;
      ctx.lineWidth = 2.5;
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // EQ halo along the floor: bass → violet, treble → cyan.
    const barW = w / bars;
    for (let i = 0; i < bars; i++) {
      const pos = i / (bars - 1);
      const band = pos < 0.4 ? sig.bass + (sig.mid - sig.bass) * (pos / 0.4) : sig.mid + (sig.treble - sig.mid) * ((pos - 0.4) / 0.6);
      const v = clamp01(band * (0.75 + 0.25 * Math.sin(t * 3.1 + i * 1.3)) + sig.beatPulse * 0.12 + sig.flashPulse * 0.1);
      const bh = (0.05 + v * 0.42) * h;
      ctx.fillStyle = `hsla(${262 + pos * 68}, 95%, ${62 + sig.flashPulse * 14}%, ${0.34 + v * 0.3})`;
      ctx.fillRect(i * barW + 1.5, h - bh, barW - 3, bh);
    }
    void q;
  };
}

/* ── Aurora ─────────────────────────────────────────────────────────── */

function createAurora(q: number): SceneDraw {
  const rand = mulberry32(97);
  const stars = Array.from({ length: Math.round(46 * q) }, () => ({ x: rand(), y: rand() * 0.7, r: 0.6 + rand() * 1.1, phase: rand() * 6 }));
  const curtains = [
    { base: 0.1, color: "45,255,190", speed: 0.24 },
    { base: 0.22, color: "60,220,255", speed: 0.31 },
    { base: 0.34, color: "140,120,255", speed: 0.19 },
    { base: 0.46, color: "80,255,150", speed: 0.27 },
  ];
  return (f) => {
    const { ctx, w, h, sig, t } = f;
    fillBg(ctx, w, h, "#01040a", "#03121a");
    for (const s of stars) {
      ctx.globalAlpha = 0.1 + 0.22 * Math.abs(Math.sin(t * 0.7 + s.phase));
      ctx.fillStyle = "#cfe9ff";
      ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < curtains.length; k++) {
      const c = curtains[k];
      const baseY = h * c.base;
      const grad = ctx.createLinearGradient(0, 0, 0, baseY + h * 0.42);
      const a = 0.1 + sig.energy * 0.11 + sig.flashPulse * 0.05;
      grad.addColorStop(0, `rgba(${c.color},${a})`);
      grad.addColorStop(1, `rgba(${c.color},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= w; x += 14) {
        const y =
          baseY +
          Math.sin(x * 0.006 + t * c.speed * 2 + k * 2.1) * (13 + sig.mid * 26) +
          Math.sin(x * 0.017 - t * 0.42 + k * 1.3) * (5 + sig.treble * 12);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
}

/* ── Starfall ───────────────────────────────────────────────────────── */

function createStarfall(q: number): SceneDraw {
  const rand = mulberry32(1234);
  const stars = Array.from({ length: Math.round(130 * q) }, () => ({
    x: rand(),
    y: rand(),
    r: 0.5 + rand() * 1.4,
    phase: rand() * Math.PI * 2,
    speed: 0.5 + rand() * 1.6,
  }));
  const sprite = glowSprite(190, 215, 255);
  type Meteor = { x: number; y: number; vx: number; vy: number; life: number };
  const meteors: Meteor[] = [];
  let lastMeteor = -1;
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#010109", "#040818");
    // Slow nebula wash.
    for (const [fx, fy, color, base] of [
      [0.24 + Math.sin(t * 0.05) * 0.05, 0.3, "80,70,255", 0.07],
      [0.78 + Math.cos(t * 0.04) * 0.05, 0.62, "180,80,255", 0.05],
    ] as const) {
      const grad = ctx.createRadialGradient(fx * w, fy * h, 0, fx * w, fy * h, w * 0.55);
      grad.addColorStop(0, `rgba(${color},${base + sig.energy * 0.04})`);
      grad.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    for (const s of stars) {
      ctx.globalAlpha = Math.min(1, 0.22 + 0.55 * Math.abs(Math.sin(t * s.speed + s.phase)) + sig.flashPulse * 0.2);
      ctx.fillStyle = "#dbeafe";
      ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    // Shooting stars on onsets / strong beats.
    if ((sig.onsetPulse > 0.62 || sig.beatPulse > 0.8) && t - lastMeteor > 0.22 && meteors.length < 4) {
      const dir = Math.random() > 0.5 ? 1 : -1;
      meteors.push({
        x: Math.random() * w * 0.8 + w * 0.1,
        y: Math.random() * h * 0.3,
        vx: dir * (250 + Math.random() * 190),
        vy: 170 + Math.random() * 130,
        life: 1,
      });
      lastMeteor = t;
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt * 1.25;
      if (m.life <= 0 || m.x < -60 || m.x > w + 60 || m.y > h + 60) {
        meteors.splice(i, 1);
        continue;
      }
      const tail = 0.11;
      const grad = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * tail, m.y - m.vy * tail);
      grad.addColorStop(0, `rgba(235,244,255,${0.85 * m.life})`);
      grad.addColorStop(1, "rgba(235,244,255,0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - m.vx * tail, m.y - m.vy * tail);
      ctx.stroke();
      ctx.globalAlpha = 0.8 * m.life;
      ctx.drawImage(sprite, m.x - 9, m.y - 9, 18, 18);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  };
}

/* ── Glitch Storm ───────────────────────────────────────────────────── */

function createGlitchStorm(q: number): SceneDraw {
  const tiles: HTMLCanvasElement[] = [];
  for (let i = 0; i < 4; i++) {
    const c = document.createElement("canvas");
    c.width = 140;
    c.height = 140;
    const x = c.getContext("2d")!;
    const img = x.createImageData(140, 140);
    for (let p = 0; p < img.data.length; p += 4) {
      const v = Math.floor(Math.random() * 255);
      img.data[p] = v;
      img.data[p + 1] = v;
      img.data[p + 2] = v;
      img.data[p + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    tiles.push(c);
  }
  const scan = document.createElement("canvas");
  scan.width = 1;
  scan.height = 3;
  const sx = scan.getContext("2d")!;
  sx.fillStyle = "rgba(0,0,0,0.4)";
  sx.fillRect(0, 2, 1, 1);
  let flash = 0;
  return (f) => {
    const { ctx, w, h, sig, t } = f;
    fillBg(ctx, w, h, "#020202", "#0a0a0d");
    // Static noise, density from the treble.
    ctx.save();
    ctx.globalAlpha = 0.05 + sig.treble * 0.13;
    const tile = tiles[Math.floor(t * 9) % tiles.length];
    const ox = Math.random() * 140;
    const oy = Math.random() * 140;
    for (let x = -ox; x < w; x += 140) for (let y = -oy; y < h; y += 140) ctx.drawImage(tile, x, y);
    ctx.restore();
    // RGB-split slices.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const slices = 3 + Math.round(sig.treble * 3);
    for (let i = 0; i < slices; i++) {
      const y = Math.random() * h;
      const sh = 3 + Math.random() * 22;
      const dx = (2 + sig.treble * 15) * (Math.random() > 0.5 ? 1 : -1);
      ctx.fillStyle = "rgba(255,0,70,0.10)";
      ctx.fillRect(-dx, y, w, sh);
      ctx.fillStyle = "rgba(0,255,255,0.10)";
      ctx.fillRect(dx, y, w, sh);
      ctx.fillStyle = "rgba(255,255,255,0.045)";
      ctx.fillRect(0, y, w, sh);
    }
    if (sig.beatPulse > 0.8) flash = Math.max(flash, sig.beatPulse);
    if (sig.flashPulse > 0.6) flash = Math.max(flash, sig.flashPulse);
    flash *= Math.exp(-f.dt / 0.09);
    if (flash > 0.03) {
      ctx.fillStyle = `rgba(255,255,255,${flash * 0.06})`;
      ctx.fillRect(0, 0, w, h);
      const y = Math.random() * h;
      ctx.fillStyle = "rgba(255,0,70,0.16)";
      ctx.fillRect(-18 * flash, y, w, 14 + Math.random() * 30);
      ctx.fillStyle = "rgba(0,255,255,0.16)";
      ctx.fillRect(18 * flash, y, w, 14 + Math.random() * 30);
    }
    ctx.restore();
    // Scanlines + vignette.
    const pattern = ctx.createPattern(scan, "repeat");
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.3)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    void q;
  };
}

/* ── Pentagram (1.91.0) ─────────────────────────────────────────────── */

function createPentagram(q: number): SceneDraw {
  const embers = risingEmbers(Math.round(70 * q), 555, [0.015, 0.06]);
  const sprite = glowSprite(255, 60, 30);
  const glyphs = runeGlyphs(24, 909);
  let rot = 0;
  return (f) => {
    const { ctx, w, h, sig, dt } = f;
    // Slow continuous turn that eases up with the song's energy.
    rot += dt * (0.1 + sig.energy * 0.3);
    fillBg(ctx, w, h, "#050101", "#120202");
    const cx = w / 2;
    const cy = h * 0.52;
    const flash = sig.flashPulse;
    // The whole sigil breathes: scale + glow swell on detected beats.
    const pulse = 1 + sig.beatPulse * 0.055 + sig.bass * 0.03 + flash * 0.02;
    const R = Math.min(w, h) * 0.37 * pulse;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.7);
    glow.addColorStop(0, `rgba(220,30,20,${0.1 + sig.energy * 0.1 + sig.beatPulse * 0.09 + flash * 0.13})`);
    glow.addColorStop(1, "rgba(220,30,20,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    // Double ring.
    for (const [rr, a, lw] of [
      [R, 0.8, 2.2],
      [R * 0.9, 0.55, 1.4],
    ] as const) {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(255,45,32,${a * Math.min(1.3, 0.75 + sig.beatPulse * 0.35 + flash * 0.3)})`;
      ctx.lineWidth = lw;
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    // The star polygon {5/2}: vertices on the inner ring, every second
    // point connected — wide soft pass under a thin bright pass.
    const pts: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      pts.push([Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9]);
    }
    ctx.beginPath();
    [0, 2, 4, 1, 3, 0].forEach((pi, i) => {
      const [x, y] = pts[pi];
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = `rgba(255,60,40,${0.26 + sig.beatPulse * 0.22})`;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,96,64,0.92)";
    ctx.lineWidth = 2;
    ctx.stroke();
    // The flash (1.96.0): on a strong hit the same star path is struck
    // once more in near-white — the sigil strobes white-hot, then the
    // red takes back over as the flash decays.
    if (flash > 0.03) {
      ctx.strokeStyle = `rgba(255,244,235,${flash * 0.85})`;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    // Inner circle.
    ctx.beginPath();
    ctx.strokeStyle = "rgba(255,45,32,0.5)";
    ctx.lineWidth = 1.2;
    ctx.arc(0, 0, R * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // White-hot core flash behind the sigil's heart.
    if (flash > 0.03) {
      const coreFlash = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.6);
      coreFlash.addColorStop(0, `rgba(255,246,238,${flash * 0.5})`);
      coreFlash.addColorStop(1, "rgba(255,246,238,0)");
      ctx.fillStyle = coreFlash;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    }
    // Rune glyphs ride between the two rings, turning with the sigil.
    drawRuneRing(ctx, cx, cy, R * 0.95, rot, glyphs, "255,120,90", R * 0.075, 0.5 + sig.energy * 0.3 + sig.beatPulse * 0.15 + flash * 0.25);
    drawEmbers(f, embers, sprite, sig.energy, 0.55);
  };
}

/* ── Hellgate (1.91.0) ──────────────────────────────────────────────── */

function createHellgate(q: number): SceneDraw {
  const rand = mulberry32(2024);
  type Swirl = { ang: number; rad: number; speed: number; size: number; hot: boolean };
  const parts: Swirl[] = Array.from({ length: Math.round(130 * q) }, () => ({
    ang: rand() * Math.PI * 2,
    rad: 0.25 + rand() * 0.75,
    speed: 0.6 + rand() * 0.9,
    size: 2 + rand() * 5,
    hot: rand() > 0.7,
  }));
  const sprite = glowSprite(255, 120, 30);
  const hotSprite = glowSprite(255, 190, 80);
  let spin = 0;
  let flare = 0;
  return (f) => {
    const { ctx, w, h, sig, dt } = f;
    spin += dt * (0.5 + sig.energy * 1.6);
    fillBg(ctx, w, h, "#060101", "#160302");
    const cx = w / 2;
    const cy = h * 0.5;
    const R = Math.min(w, h) * 0.46;
    if (sig.onsetPulse > 0.75) flare = Math.max(flare, sig.onsetPulse);
    flare *= Math.exp(-dt / 0.28);
    const flash = sig.flashPulse;
    // Burning core, flaring on onsets — and flashing white-orange at
    // its heart on strong hits (1.96.0).
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * (1 + flare * 0.25 + flash * 0.12));
    core.addColorStop(0, `rgba(255,170,60,${0.2 + sig.energy * 0.15 + flare * 0.25 + flash * 0.28})`);
    core.addColorStop(0.45, `rgba(255,80,10,${0.12 + flare * 0.12 + flash * 0.1})`);
    core.addColorStop(1, "rgba(255,60,0,0)");
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, w, h);
    if (flash > 0.03) {
      const heart = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.3);
      heart.addColorStop(0, `rgba(255,250,240,${flash * 0.55})`);
      heart.addColorStop(1, "rgba(255,250,240,0)");
      ctx.fillStyle = heart;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    }
    // Concentric fire rings: dashed arcs turning in alternating
    // directions, radii breathing with the bass.
    for (let i = 0; i < 4; i++) {
      const rr = R * (0.34 + i * 0.19) * (1 + sig.bass * 0.03);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(spin * (i % 2 === 0 ? 1 : -0.7) * (0.5 + i * 0.16));
      ctx.beginPath();
      ctx.setLineDash([R * 0.22, R * 0.13]);
      ctx.strokeStyle = `rgba(255,${90 + i * 28},20,${0.34 + sig.energy * 0.25 + flash * 0.22})`;
      ctx.lineWidth = 3.5 - i * 0.5;
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // Sparks spiralling inward — the pull strengthens toward the centre,
    // so the vortex visibly winds up as particles fall in.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of parts) {
      p.rad -= dt * (0.05 + sig.energy * 0.13) * p.speed;
      p.ang += dt * (1.1 + sig.energy * 2.4) * (0.7 + (1 - p.rad) * 1.3);
      if (p.rad < 0.05) {
        p.rad = 0.85 + Math.random() * 0.2;
        p.ang = Math.random() * Math.PI * 2;
      }
      const x = cx + Math.cos(p.ang) * p.rad * R;
      const y = cy + Math.sin(p.ang) * p.rad * R * 0.92;
      const s = p.size * (0.5 + (1 - p.rad) * 1.1) * (1 + flare * 0.4);
      ctx.globalAlpha = 0.25 + (1 - p.rad) * 0.6;
      ctx.drawImage(p.hot ? hotSprite : sprite, x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  };
}

/* ── Blood Moon (1.91.0) ────────────────────────────────────────────── */

function createBloodMoon(q: number): SceneDraw {
  const embers = risingEmbers(Math.round(45 * q), 314, [0.008, 0.03]);
  const sprite = glowSprite(255, 70, 40);
  const rand = mulberry32(2718);
  const stars = Array.from({ length: Math.round(60 * q) }, () => ({
    x: rand(),
    y: rand() * 0.55,
    r: 0.5 + rand(),
    phase: rand() * 6,
  }));
  const blotches = Array.from({ length: 7 }, () => ({
    x: (rand() - 0.5) * 1.1,
    y: (rand() - 0.5) * 1.1,
    r: 0.14 + rand() * 0.3,
    a: 0.05 + rand() * 0.08,
  }));
  type Bat = { x: number; y: number; vx: number; flap: number; scale: number };
  const bats: Bat[] = [];
  let lastBat = -1;
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#030105", "#0d0208");
    for (const s of stars) {
      ctx.globalAlpha = 0.08 + 0.16 * Math.abs(Math.sin(t * 0.6 + s.phase));
      ctx.fillStyle = "#e8d5ff";
      ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    const cx = w / 2;
    const cy = h * 0.44;
    const R = Math.min(w, h) * 0.31 * (1 + sig.beatPulse * 0.045 + sig.bass * 0.02);
    // Corona swelling on the beats, flashing brighter on strong hits.
    const corona = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * (1.9 + sig.beatPulse * 0.5 + sig.flashPulse * 0.35));
    corona.addColorStop(0, `rgba(230,40,30,${0.3 + sig.beatPulse * 0.18 + sig.flashPulse * 0.22})`);
    corona.addColorStop(1, "rgba(230,40,30,0)");
    ctx.fillStyle = corona;
    ctx.fillRect(0, 0, w, h);
    // The moon itself.
    const disc = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
    disc.addColorStop(0, "#ff7a50");
    disc.addColorStop(0.55, "#e53224");
    disc.addColorStop(1, "#8f0f14");
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = disc;
    ctx.fill();
    // A hot rim flashes around the moon's edge on strong hits (1.96.0).
    if (sig.flashPulse > 0.03) {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(255,205,175,${sig.flashPulse * 0.55})`;
      ctx.lineWidth = 2;
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Surface mottling, clipped to the disc.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    for (const b of blotches) {
      ctx.beginPath();
      ctx.fillStyle = `rgba(60,0,10,${b.a})`;
      ctx.arc(cx + b.x * R, cy + b.y * R, b.r * R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Silhouette horizon: two rolling ridges.
    for (const [base, amp, color] of [
      [0.88, 0.03, "#07020d"],
      [0.94, 0.018, "#030108"],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) {
        ctx.lineTo(x, h * base + Math.sin(x * 0.008 + base * 40) * h * amp + Math.sin(x * 0.021 + base * 9) * h * amp * 0.5);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    // Bat silhouettes cross on strong onsets — simple flapping shapes.
    if ((sig.onsetPulse > 0.7 || sig.beatPulse > 0.85) && t - lastBat > 1.1 && bats.length < 3) {
      const dir = Math.random() > 0.5 ? 1 : -1;
      bats.push({ x: dir > 0 ? -0.06 : 1.06, y: 0.12 + Math.random() * 0.25, vx: dir * (0.2 + Math.random() * 0.14), flap: Math.random() * 6, scale: 0.7 + Math.random() * 0.7 });
      lastBat = t;
    }
    ctx.fillStyle = "rgba(5,0,5,0.92)";
    for (let i = bats.length - 1; i >= 0; i--) {
      const b = bats[i];
      b.x += b.vx * dt;
      if (b.x < -0.14 || b.x > 1.14) {
        bats.splice(i, 1);
        continue;
      }
      const px = b.x * w;
      const py = b.y * h + Math.sin(t * 2 + b.flap) * 4;
      const s = 24 * b.scale;
      const flapY = Math.sin(t * 10 + b.flap) * s * 0.3;
      ctx.beginPath();
      ctx.moveTo(px - s, py + flapY);
      ctx.quadraticCurveTo(px - s * 0.45, py - s * 0.45 - flapY * 0.4, px, py + s * 0.08);
      ctx.quadraticCurveTo(px + s * 0.45, py - s * 0.45 - flapY * 0.4, px + s, py + flapY);
      ctx.quadraticCurveTo(px + s * 0.4, py + s * 0.36, px, py + s * 0.22);
      ctx.quadraticCurveTo(px - s * 0.4, py + s * 0.36, px - s, py + flapY);
      ctx.fill();
    }
    drawEmbers(f, embers, sprite, sig.energy, 0.5);
  };
}

/* ── Ritual Circle (1.91.0) ─────────────────────────────────────────── */

function createRitualCircle(q: number): SceneDraw {
  const outerGlyphs = runeGlyphs(28, 4711);
  const innerGlyphs = runeGlyphs(18, 811);
  const rand = mulberry32(99);
  const dust = Array.from({ length: Math.round(36 * q) }, () => ({
    x: rand(),
    y: rand(),
    r: 2 + rand() * 5,
    phase: rand() * 6,
    speed: 0.1 + rand() * 0.25,
  }));
  const sprite = glowSprite(168, 130, 255);
  let rotA = 0;
  let rotB = 0;
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    // Counter-rotation: the violet ring one way, the gold ring the other.
    rotA += dt * (0.07 + sig.energy * 0.1);
    rotB -= dt * (0.1 + sig.energy * 0.14);
    fillBg(ctx, w, h, "#04020a", "#0a0518");
    const cx = w / 2;
    const cy = h * 0.52;
    const R = Math.min(w, h) * 0.38 * (1 + sig.beatPulse * 0.03);
    // Soft sigil glow in the centre, breathing with the beats.
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.15);
    glow.addColorStop(0, `rgba(150,110,255,${0.12 + sig.energy * 0.08 + sig.beatPulse * 0.07 + sig.flashPulse * 0.08})`);
    glow.addColorStop(0.6, `rgba(240,190,80,${0.05 + sig.beatPulse * 0.04})`);
    glow.addColorStop(1, "rgba(150,110,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.strokeStyle = `rgba(168,130,255,${0.65 + sig.beatPulse * 0.25})`;
    ctx.lineWidth = 1.6;
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    // The flash (1.96.0): the outer ring is struck in pale gold on
    // strong hits, a brief halo over the violet.
    if (sig.flashPulse > 0.03) {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(255,240,205,${sig.flashPulse * 0.4})`;
      ctx.lineWidth = 2.4;
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.strokeStyle = "rgba(168,130,255,0.3)";
    ctx.lineWidth = 1;
    ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = `rgba(240,190,80,${0.6 + sig.beatPulse * 0.25})`;
    ctx.lineWidth = 1.4;
    ctx.arc(cx, cy, R * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    drawRuneRing(ctx, cx, cy, R * 0.95, rotA, outerGlyphs, "196,160,255", R * 0.062, 0.5 + sig.energy * 0.3);
    drawRuneRing(ctx, cx, cy, R * 0.79, rotB, innerGlyphs, "255,214,120", R * 0.055, 0.5 + sig.energy * 0.3);
    // Centre sigil: a triangle turning with the inner ring, over a core dot.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotB);
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      const x = Math.cos(a) * R * 0.3;
      const y = Math.sin(a) * R * 0.3;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = `rgba(255,225,150,${0.55 + sig.beatPulse * 0.3 + sig.flashPulse * 0.3})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.fillStyle = `rgba(255,246,220,${0.5 + sig.beatPulse * 0.4 + sig.flashPulse * 0.45})`;
    ctx.arc(cx, cy, 2.4 + sig.beatPulse * 2 + sig.flashPulse * 2.5, 0, Math.PI * 2);
    ctx.fill();
    // Slow violet dust motes.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const d of dust) {
      const x = (d.x + Math.sin(t * d.speed + d.phase) * 0.012) * w;
      const y = (d.y + Math.cos(t * d.speed * 0.8 + d.phase) * 0.012) * h;
      ctx.globalAlpha = 0.1 + 0.12 * Math.abs(Math.sin(t * 0.7 + d.phase));
      ctx.drawImage(sprite, x - d.r, y - d.r, d.r * 2, d.r * 2);
    }
    ctx.restore();
  };
}

/* ── Neon Rain (1.93.0) ─────────────────────────────────────────────── */

function createNeonRain(q: number): SceneDraw {
  const rand = mulberry32(90210);
  const drops = Array.from({ length: Math.round(110 * q) }, () => ({
    x: rand(),
    y: rand(),
    len: 0.04 + rand() * 0.1,
    speed: 0.55 + rand() * 0.85,
    hue: rand(),
    w: 0.8 + rand() * 1.3,
  }));
  const sprite = glowSprite(140, 120, 255);
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#030309", "#0a0618");
    // Distant violet glow that breathes with the mids.
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.1, 0, w * 0.5, h * 0.1, w * 0.7);
    glow.addColorStop(0, `rgba(120,80,255,${0.08 + sig.mid * 0.08})`);
    glow.addColorStop(1, "rgba(120,80,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    const slant = (sig.energy - 0.35) * 0.05;
    ctx.save();
    ctx.lineCap = "round";
    for (const d of drops) {
      d.y += d.speed * dt * (0.6 + sig.energy * 0.9);
      d.x += slant * dt * d.speed;
      if (d.y - d.len > 1) {
        d.y = -0.05;
        d.x = Math.random();
      }
      if (d.x > 1.05) d.x = -0.04;
      if (d.x < -0.05) d.x = 1.04;
      const x = d.x * w;
      const y = d.y * h;
      const lenPx = d.len * h * (0.8 + sig.treble * 0.5);
      ctx.strokeStyle = d.hue > 0.5 ? `rgba(103,232,249,${0.34 + sig.beatPulse * 0.3 + sig.flashPulse * 0.18})` : `rgba(167,139,250,${0.34 + sig.beatPulse * 0.3 + sig.flashPulse * 0.18})`;
      ctx.lineWidth = d.w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + slant * lenPx * 4, y + lenPx);
      ctx.stroke();
      // Splash glow where a drop lands at the floor.
      if (d.y > 0.94) {
        ctx.globalAlpha = 0.12 + sig.beatPulse * 0.15;
        ctx.drawImage(sprite, x - 9, h - 12, 18, 9);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
    void t;
  };
}

/* ── Glyph Rain (1.93.0) — original procedural glyphs, no alphabet ──── */

function createGlyphRain(q: number): SceneDraw {
  const rand = mulberry32(4711);
  // Each glyph is a tiny deterministic arrangement of strokes — invented
  // marks, deliberately NOT kana/runes/letters from any real script.
  const glyphSet = Array.from({ length: 14 }, (_, gi) => {
    const r = mulberry32(1000 + gi * 77);
    const strokes: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      strokes.push({ x1: r(), y1: r(), x2: r(), y2: r() });
    }
    return strokes;
  });
  const cols = Math.max(6, Math.round(16 * q));
  const columns = Array.from({ length: cols }, (_, i) => ({
    x: (i + 0.5) / cols,
    speed: 0.05 + rand() * 0.11,
    head: rand(),
    trail: 6 + Math.floor(rand() * 8),
    glyphs: Array.from({ length: 24 }, () => Math.floor(rand() * glyphSet.length)),
  }));
  const cell = 15;
  return (f) => {
    const { ctx, w, h, sig, dt } = f;
    fillBg(ctx, w, h, "#010604", "#02120a");
    const rows = Math.ceil(h / cell) + 2;
    for (const c of columns) {
      c.head += c.speed * dt * (0.7 + sig.energy * 1.1);
      if (c.head - c.trail / rows > 1.15) {
        c.head = -0.1;
        c.glyphs = c.glyphs.map(() => Math.floor(Math.random() * glyphSet.length));
      }
      const headRow = Math.floor(c.head * rows);
      for (let k = 0; k < c.trail; k++) {
        const row = headRow - k;
        if (row < 0 || row >= rows) continue;
        const fade = 1 - k / c.trail;
        const gi = c.glyphs[((row % 24) + 24) % 24]!;
        const strokes = glyphSet[gi]!;
        const x0 = c.x * w - cell * 0.32;
        const y0 = row * cell;
        const s = cell * 0.64;
        ctx.strokeStyle =
          k === 0
            ? `rgba(190,255,215,${0.85})`
            : `rgba(34,220,120,${(0.1 + fade * 0.5) * (0.6 + sig.treble * 0.6 + sig.flashPulse * 0.3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (const st of strokes) {
          ctx.moveTo(x0 + st.x1 * s, y0 + st.y1 * s);
          ctx.lineTo(x0 + st.x2 * s, y0 + st.y2 * s);
        }
        ctx.stroke();
      }
    }
  };
}

/* ── Fireflies (1.93.0) ─────────────────────────────────────────────── */

function createFireflies(q: number): SceneDraw {
  const rand = mulberry32(777);
  const flies = Array.from({ length: Math.round(46 * q) }, () => ({
    x: rand(),
    y: rand(),
    r: 5 + rand() * 11,
    phase: rand() * Math.PI * 2,
    blink: 0.25 + rand() * 0.8,
    drift: 0.008 + rand() * 0.02,
    hue: rand(),
  }));
  const sprite = glowSprite(170, 240, 120);
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#020805", "#04140b");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const fl of flies) {
      fl.x += Math.sin(t * fl.drift * 9 + fl.phase) * 0.00035 + fl.drift * dt * 0.12;
      fl.y += Math.cos(t * fl.drift * 7 + fl.phase * 1.7) * 0.0003;
      if (fl.x > 1.04) fl.x = -0.03;
      if (fl.y < -0.04) fl.y = 1.03;
      if (fl.y > 1.04) fl.y = -0.03;
      const blink = Math.pow(Math.max(0, Math.sin(t * fl.blink + fl.phase * 5)), 3);
      const a = blink * (0.35 + sig.energy * 0.3 + sig.beatPulse * 0.25 + sig.flashPulse * 0.2);
      if (a < 0.02) continue;
      const size = fl.r * (1 + sig.beatPulse * 0.2);
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(sprite, fl.x * w - size, fl.y * h - size, size * 2, size * 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };
}

/* ── Lightning Storm (1.93.0) ───────────────────────────────────────── */

function createLightning(q: number): SceneDraw {
  const rand = mulberry32(31337);
  const clouds = Array.from({ length: 7 }, (_, i) => ({
    x: (i + rand() * 0.6) / 7,
    y: 0.04 + rand() * 0.16,
    r: 0.16 + rand() * 0.2,
    speed: 0.004 + rand() * 0.008,
  }));
  const rain = Array.from({ length: Math.round(70 * q) }, () => ({
    x: rand(),
    y: rand(),
    speed: 0.9 + rand() * 0.7,
    len: 0.02 + rand() * 0.035,
  }));
  type Bolt = { pts: { x: number; y: number }[]; life: number; branch: { x: number; y: number }[][] };
  const bolts: Bolt[] = [];
  let flash = 0;
  let lastBolt = -2;
  const makeBolt = (w: number, h: number): Bolt => {
    let x = w * (0.15 + Math.random() * 0.7);
    let y = h * 0.08;
    const pts = [{ x, y }];
    const targetY = h * (0.55 + Math.random() * 0.3);
    while (y < targetY) {
      y += h * (0.05 + Math.random() * 0.07);
      x += (Math.random() - 0.5) * w * 0.07;
      pts.push({ x, y });
    }
    const branch: { x: number; y: number }[][] = [];
    for (let i = 2; i < pts.length - 1; i += 2) {
      if (Math.random() > 0.55) continue;
      const dir = Math.random() > 0.5 ? 1 : -1;
      let bx = pts[i]!.x;
      let by = pts[i]!.y;
      const bp = [{ x: bx, y: by }];
      for (let k = 0; k < 3; k++) {
        bx += dir * w * (0.02 + Math.random() * 0.03);
        by += h * (0.03 + Math.random() * 0.04);
        bp.push({ x: bx, y: by });
      }
      branch.push(bp);
    }
    return { pts, life: 1, branch };
  };
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#05060d", "#0a0d1d");
    if (sig.beatPulse > 0.8) flash = Math.max(flash, sig.beatPulse);
    if (sig.flashPulse > 0.6) flash = Math.max(flash, sig.flashPulse);
    flash = Math.max(0, flash - dt * 3.2);
    if ((sig.onsetPulse > 0.66 || sig.beatPulse > 0.86) && t - lastBolt > 0.35 && bolts.length < 2) {
      bolts.push(makeBolt(w, h));
      lastBolt = t;
      flash = Math.max(flash, 0.85);
    }
    if (flash > 0.02) {
      ctx.fillStyle = `rgba(190,205,255,${flash * 0.16})`;
      ctx.fillRect(0, 0, w, h);
    }
    // Clouds breathing with the bass.
    for (const c of clouds) {
      const cx = ((c.x + t * c.speed) % 1.2) * w - w * 0.1;
      const cy = c.y * h;
      const r = c.r * w * (1 + sig.bass * 0.12);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, `rgba(38,44,72,${0.75 + flash * 0.3})`);
      grad.addColorStop(1, "rgba(38,44,72,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    // Rain slant.
    ctx.strokeStyle = `rgba(150,175,230,${0.14 + sig.energy * 0.12})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of rain) {
      d.y += d.speed * dt * (0.7 + sig.energy * 0.6);
      if (d.y > 1.02) {
        d.y = -0.03;
        d.x = Math.random();
      }
      const x = d.x * w;
      const y = d.y * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + d.len * h);
    }
    ctx.stroke();
    // Bolts.
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]!;
      b.life -= dt * 4.5;
      if (b.life <= 0) {
        bolts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, b.life * 1.6);
      ctx.strokeStyle = "rgba(210,225,255,0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      b.pts.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.strokeStyle = "rgba(130,160,255,0.5)";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      b.pts.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(200,215,255,0.8)";
      for (const bp of b.branch) {
        ctx.beginPath();
        bp.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };
}

/* ── Ocean (1.95.0) ───────────────────────────────────────────────── */

function createOcean(q: number): SceneDraw {
  const rand = mulberry32(90210);
  const foam = Array.from({ length: Math.round(38 * q) }, () => ({
    x: rand(),
    y: 0.35 + rand() * 0.6,
    r: 2.5 + rand() * 6,
    phase: rand() * Math.PI * 2,
    drift: 0.006 + rand() * 0.014,
  }));
  const sprite = glowSprite(140, 220, 255);
  const layers = [
    { base: 0.52, amp: 0.028, speed: 0.5, color: "rgba(16,68,120,0.55)" },
    { base: 0.62, amp: 0.034, speed: 0.8, color: "rgba(13,90,150,0.6)" },
    { base: 0.73, amp: 0.04, speed: 1.15, color: "rgba(10,116,182,0.65)" },
    { base: 0.85, amp: 0.046, speed: 1.6, color: "rgba(14,150,210,0.7)" },
  ];
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#020a18", "#03182e");
    layers.forEach((L, li) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      const swell = 1 + sig.bass * 0.9 + sig.beatPulse * 0.35;
      for (let x = 0; x <= w; x += 8) {
        const p = x / w;
        const y = (L.base + Math.sin(p * 5.2 + t * L.speed + li * 1.7) * L.amp * swell + Math.sin(p * 11 + t * L.speed * 1.6) * L.amp * 0.35) * h;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = L.color;
      ctx.fill();
    });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of foam) {
      p.x += p.drift * dt * (0.6 + sig.energy * 0.8);
      if (p.x > 1.03) p.x = -0.02;
      const bob = Math.sin(t * 1.3 + p.phase) * 0.012;
      const a = 0.16 + 0.3 * Math.max(0, Math.sin(t * 0.9 + p.phase * 3)) + sig.beatPulse * 0.3 + sig.flashPulse * 0.22;
      ctx.globalAlpha = Math.min(0.85, a);
      const size = p.r * (1 + sig.beatPulse * 0.3);
      ctx.drawImage(sprite, p.x * w - size, (p.y + bob) * h - size, size * 2, size * 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };
}

/* ── Petal Drift (1.95.0) ─────────────────────────────────────────── */

function createPetals(q: number): SceneDraw {
  const rand = mulberry32(4242);
  const petals = Array.from({ length: Math.round(42 * q) }, () => ({
    x: rand(),
    y: rand(),
    size: 5 + rand() * 9,
    fall: 0.018 + rand() * 0.03,
    sway: 0.5 + rand() * 1.1,
    phase: rand() * Math.PI * 2,
    rot: rand() * Math.PI * 2,
    rotSpeed: (rand() - 0.5) * 1.6,
    shade: rand(),
  }));
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#12060f", "#1f0a1c");
    for (const p of petals) {
      p.y += p.fall * dt * (0.7 + sig.energy * 0.7);
      p.x += Math.sin(t * p.sway + p.phase) * 0.0009;
      p.rot += p.rotSpeed * dt;
      if (p.y > 1.05) {
        p.y = -0.04;
        p.x = Math.random();
      }
      if (p.x < -0.04) p.x = 1.03;
      if (p.x > 1.04) p.x = -0.03;
      const x = p.x * w;
      const y = p.y * h;
      const squish = 0.45 + 0.55 * Math.abs(Math.sin(p.rot));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(p.rot) * 0.9);
      ctx.scale(1, squish);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.62, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,${150 + Math.round(p.shade * 40)},${180 + Math.round(p.shade * 30)},${0.5 + sig.beatPulse * 0.18})`;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-p.size * 0.25, -p.size * 0.18, p.size * 0.4, p.size * 0.22, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,230,240,${0.35 + sig.energy * 0.15})`;
      ctx.fill();
      ctx.restore();
    }
  };
}

/* ── Flashing Ghost (1.96.0) ────────────────────────────────────────── */

/** Trace a classic sheet-ghost silhouette: a rounded head dome, straight
 *  sides and a wavy scalloped hem. `s` is the ghost's height and (x, y)
 *  its centre; `sway` animates the hem. Path only — callers fill/stroke. */
function ghostPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, sway: number) {
  const gw = s * 0.72;
  const left = x - gw / 2;
  const top = y - s / 2;
  const shoulder = top + s * 0.3;
  const bottom = y + s / 2;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left, shoulder);
  ctx.arc(x, shoulder, gw / 2, Math.PI, 0);
  ctx.lineTo(left + gw, bottom);
  const seg = gw / 4;
  for (let i = 0; i < 4; i++) {
    const x0 = left + gw - seg * i;
    const dip = Math.sin(sway + i * 1.4) * s * 0.025;
    ctx.quadraticCurveTo(x0 - seg / 2, bottom - s * 0.075 + dip, x0 - seg, bottom);
  }
  ctx.closePath();
}

/** Two dark eyes (they blink, slowly) and a small round mouth. */
function ghostFace(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha: number, t: number) {
  const gw = s * 0.72;
  const top = y - s / 2;
  const blink = Math.pow(Math.max(0, Math.sin(t * 0.53 + 2)), 24);
  const eyeH = Math.max(0.6, s * 0.07 * (1 - blink * 0.85));
  ctx.fillStyle = `rgba(8,8,26,${alpha})`;
  for (const dx of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + dx * gw * 0.18, top + s * 0.32, s * 0.045, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(x, top + s * 0.52, s * 0.05, s * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
}

function createFlashingGhost(q: number): SceneDraw {
  const sprite = glowSprite(190, 215, 255);
  const rand = mulberry32(60606);
  const stars = Array.from({ length: Math.round(50 * q) }, () => ({
    x: rand(),
    y: rand() * 0.75,
    r: 0.5 + rand() * 1.1,
    phase: rand() * 6,
  }));
  type Wisp = { x: number; y: number; life: number; ttl: number; s: number };
  const wisps: Wisp[] = [];
  let lastWisp = -1;
  type Print = { x: number; y: number; s: number; a: number };
  const prints: Print[] = [];
  let vis = 0;
  let lastFlashAt = -1;
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#020208", "#070514");
    for (const st of stars) {
      ctx.globalAlpha = 0.06 + 0.14 * Math.abs(Math.sin(t * 0.6 + st.phase));
      ctx.fillStyle = "#cfd8ff";
      ctx.fillRect(st.x * w, st.y * h, st.r, st.r);
    }
    ctx.globalAlpha = 1;
    // The ghost drifts on slow crossed sines, never sitting still.
    const gx = w * (0.5 + Math.sin(t * 0.11) * 0.17 + Math.sin(t * 0.043 + 1.7) * 0.05);
    const gy = h * (0.47 + Math.cos(t * 0.09 + 0.6) * 0.08);
    const gs = Math.min(w, h) * 0.36;
    // Visibility: fast attack onto the flash, then a slow melt away.
    if (sig.flashPulse > vis) vis = sig.flashPulse;
    else vis *= Math.exp(-dt / 0.5);
    // A fresh strong flash stamps a fading outline where the ghost was.
    if (sig.flashPulse > 0.78 && t - lastFlashAt > 0.3) {
      prints.push({ x: gx, y: gy, s: gs, a: 0.5 });
      if (prints.length > 3) prints.shift();
      lastFlashAt = t;
    }
    // Low mist crawling along the floor.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [mx, ms, ma] of [
      [0.3 + Math.sin(t * 0.05) * 0.05, 0.55, 0.05],
      [0.72 + Math.cos(t * 0.04) * 0.05, 0.45, 0.04],
    ] as const) {
      ctx.globalAlpha = ma + sig.energy * 0.02;
      ctx.drawImage(sprite, (mx - ms / 2) * w, h * 0.74, ms * w, h * 0.32);
    }
    ctx.restore();
    // Afterimage outlines, fading where the ghost flashed.
    for (let i = prints.length - 1; i >= 0; i--) {
      const p = prints[i]!;
      p.a -= dt * 0.55;
      if (p.a <= 0) {
        prints.splice(i, 1);
        continue;
      }
      ghostPath(ctx, p.x, p.y, p.s * 1.06, t * 2.2);
      ctx.strokeStyle = `rgba(170,205,255,${p.a * 0.6})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    // The ghost itself: a whisper of presence while the song is quiet,
    // a full glowing apparition the moment a strong hit lands.
    const presence = 0.045 + vis * 0.92;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = vis * 0.5;
    const glowS = gs * (1.15 + vis * 0.35);
    ctx.drawImage(sprite, gx - glowS, gy - glowS, glowS * 2, glowS * 2);
    ctx.restore();
    const body = ctx.createLinearGradient(0, gy - gs / 2, 0, gy + gs / 2);
    body.addColorStop(0, `rgba(228,240,255,${presence})`);
    body.addColorStop(1, `rgba(165,195,255,${presence * 0.72})`);
    ghostPath(ctx, gx, gy, gs, t * 2.2);
    ctx.fillStyle = body;
    ctx.fill();
    ghostFace(ctx, gx, gy, gs, Math.min(1, presence + 0.15), t);
    // Wisps: baby ghosts that flicker in and out on treble onsets.
    if (sig.onsetPulse > 0.6 && t - lastWisp > 0.18 && wisps.length < Math.round(6 * q) + 1) {
      wisps.push({
        x: 0.08 + Math.random() * 0.84,
        y: 0.12 + Math.random() * 0.7,
        life: 0,
        ttl: 0.5 + Math.random() * 0.45,
        s: Math.min(w, h) * (0.06 + Math.random() * 0.05),
      });
      lastWisp = t;
    }
    for (let i = wisps.length - 1; i >= 0; i--) {
      const wp = wisps[i]!;
      wp.life += dt;
      if (wp.life >= wp.ttl) {
        wisps.splice(i, 1);
        continue;
      }
      const a = Math.sin((wp.life / wp.ttl) * Math.PI) * 0.8;
      ghostPath(ctx, wp.x * w, wp.y * h, wp.s, t * 3 + i);
      ctx.fillStyle = `rgba(215,232,255,${a})`;
      ctx.fill();
      ghostFace(ctx, wp.x * w, wp.y * h, wp.s, a, t + i * 1.3);
    }
  };
}

/* ── Apparition (1.96.0) ────────────────────────────────────────────── */

function createApparition(q: number): SceneDraw {
  const sprite = glowSprite(200, 215, 255);
  // Each face wakes at its own flash threshold: a soft hit surfaces the
  // big face; only a real slam brings all three out of the dark.
  const faces = [
    { x: 0.3, y: 0.42, s: 0.32, thresh: 0.3, vis: 0, phase: 0.7 },
    { x: 0.69, y: 0.37, s: 0.25, thresh: 0.52, vis: 0, phase: 1.9 },
    { x: 0.52, y: 0.58, s: 0.2, thresh: 0.72, vis: 0, phase: 3.1 },
  ];
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#02030a", "#060312");
    void q;
    for (const face of faces) {
      if (sig.flashPulse >= face.thresh) face.vis = Math.max(face.vis, sig.flashPulse);
      face.vis *= Math.exp(-dt / 0.8);
      const a = 0.035 + face.vis * 0.92;
      const fx = (face.x + Math.sin(t * 0.09 + face.phase * 3) * 0.018) * w;
      const fy = (face.y + Math.cos(t * 0.07 + face.phase * 2) * 0.012 - face.vis * 0.012) * h;
      const s = Math.min(w, h) * face.s * (1 + face.vis * 0.07);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = face.vis * 0.32;
      ctx.drawImage(sprite, fx - s, fy - s, s * 2, s * 2);
      ctx.restore();
      const drawHead = (yy: number, alpha: number) => {
        ctx.save();
        ctx.translate(fx, yy);
        ctx.scale(1 + Math.sin(t * 0.9 + face.phase) * 0.03, 1);
        const head = ctx.createRadialGradient(0, -s * 0.2, s * 0.05, 0, 0, s * 0.55);
        head.addColorStop(0, `rgba(233,240,255,${alpha})`);
        head.addColorStop(0.7, `rgba(190,205,245,${alpha * 0.75})`);
        head.addColorStop(1, "rgba(190,205,245,0)");
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.33, s * 0.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = head;
        ctx.fill();
        // Hollow sockets, and a mouth that opens as the face surfaces.
        ctx.fillStyle = `rgba(4,4,14,${Math.min(1, alpha + 0.1)})`;
        for (const dx of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(dx * s * 0.13, -s * 0.1, s * 0.055, s * 0.105, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.ellipse(0, s * 0.2, s * 0.07, s * (0.1 + face.vis * 0.07), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawHead(fy + s * 0.07, a * 0.35); // spectral smear trailing below
      drawHead(fy, a);
    }
    // The flash itself veils the whole stage for a breath.
    if (sig.flashPulse > 0.03) {
      ctx.fillStyle = `rgba(190,210,255,${sig.flashPulse * 0.05})`;
      ctx.fillRect(0, 0, w, h);
    }
  };
}

/* ── Poltergeist (1.96.0) ───────────────────────────────────────────── */

function createPoltergeist(q: number): SceneDraw {
  const sprite = glowSprite(190, 170, 255);
  const flameSprite = glowSprite(255, 170, 60);
  type Obj = {
    kind: "frame" | "books" | "plate" | "chair" | "bottle" | "candle";
    hx: number;
    hy: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    rot: number;
    vrot: number;
    flash: number;
    s: number;
  };
  const defs: [Obj["kind"], number, number, number][] = [
    ["frame", 0.15, 0.2, 0.17],
    ["bottle", 0.55, 0.3, 0.13],
    ["books", 0.78, 0.68, 0.15],
    ["chair", 0.26, 0.68, 0.19],
    ["plate", 0.47, 0.74, 0.12],
    ["candle", 0.87, 0.42, 0.12],
  ];
  const objs: Obj[] = defs.map(([kind, hx, hy, s]) => ({ kind, hx, hy, x: hx, y: hy, vx: 0, vy: 0, rot: 0, vrot: 0, flash: 0, s }));
  const rand = mulberry32(24601);
  const dust = Array.from({ length: Math.round(22 * q) }, () => ({ x: rand(), y: rand(), r: 2 + rand() * 4, phase: rand() * 6 }));
  let lastJerk = -1;
  return (f) => {
    const { ctx, w, h, sig, dt, t } = f;
    fillBg(ctx, w, h, "#040310", "#0a0618");
    const S = Math.min(w, h);
    // A window of cold moonlight, back right.
    const winX = w * 0.66;
    const winY = h * 0.08;
    const winW = w * 0.2;
    const winH = h * 0.3;
    const win = ctx.createLinearGradient(0, winY, 0, winY + winH);
    win.addColorStop(0, `rgba(90,110,190,${0.14 + sig.flashPulse * 0.1})`);
    win.addColorStop(1, "rgba(90,110,190,0.03)");
    ctx.fillStyle = win;
    ctx.fillRect(winX, winY, winW, winH);
    ctx.strokeStyle = "rgba(150,160,220,0.25)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(winX, winY, winW, winH);
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.stroke();
    // Floor.
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, h * 0.82, w, h * 0.18);
    ctx.strokeStyle = "rgba(140,130,200,0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.82);
    ctx.lineTo(w, h * 0.82);
    ctx.stroke();
    // The haunting: beats throw the furniture around; a full flash
    // throws everything at once.
    if (sig.beatPulse > 0.72 && t - lastJerk > 0.16) {
      const n = sig.flashPulse > 0.8 ? 3 : 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const o = objs[Math.floor(Math.random() * objs.length)]!;
        o.vx += (Math.random() - 0.5) * 1.1;
        o.vy -= 0.25 + Math.random() * 0.55;
        o.vrot += (Math.random() - 0.5) * 7;
        o.flash = Math.max(o.flash, sig.flashPulse, 0.6);
      }
      lastJerk = t;
    }
    if (sig.flashPulse > 0.85) for (const o of objs) o.flash = Math.max(o.flash, sig.flashPulse * 0.8);
    // Dust hanging in the moonlight.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const d of dust) {
      ctx.globalAlpha = 0.05 + 0.07 * Math.abs(Math.sin(t * 0.5 + d.phase));
      ctx.drawImage(sprite, d.x * w - d.r, d.y * h - d.r, d.r * 2, d.r * 2);
    }
    ctx.restore();
    for (const o of objs) {
      // Spring home: the room keeps trying to put things back.
      o.vx += (-(o.x - o.hx) * 26 - o.vx * 6.5) * dt;
      o.vy += (-(o.y - o.hy) * 26 - o.vy * 6.5) * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.vrot += (-o.rot * 30 - o.vrot * 7) * dt;
      o.rot += o.vrot * dt;
      o.flash *= Math.exp(-dt / 0.25);
      const px = o.x * w;
      const py = o.y * h;
      const s = o.s * S;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(o.rot);
      const rim = `rgba(196,180,255,${0.3 + o.flash * 0.6})`;
      const wash = `rgba(226,220,255,${o.flash * 0.16})`;
      const paint = () => {
        ctx.fillStyle = "rgba(10,8,22,0.92)";
        ctx.fill();
        if (o.flash > 0.02) {
          ctx.fillStyle = wash;
          ctx.fill();
        }
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      };
      switch (o.kind) {
        case "frame": {
          ctx.beginPath();
          ctx.rect(-s * 0.5, -s * 0.42, s, s * 0.84);
          paint();
          ctx.beginPath();
          ctx.rect(-s * 0.34, -s * 0.26, s * 0.68, s * 0.52);
          ctx.strokeStyle = `rgba(196,180,255,${0.16 + o.flash * 0.35})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(s * 0.08, -s * 0.06, s * 0.11, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(220,225,255,${0.25 + o.flash * 0.4})`;
          ctx.fill();
          break;
        }
        case "books": {
          [0.92, 0.76, 0.58].forEach((wf, i) => {
            ctx.beginPath();
            ctx.rect((-s * wf) / 2 + i * s * 0.02, s * (0.15 - i * 0.15), s * wf, s * 0.15);
            paint();
          });
          break;
        }
        case "plate": {
          ctx.beginPath();
          ctx.ellipse(0, 0, s * 0.5, s * 0.21, 0, 0, Math.PI * 2);
          paint();
          ctx.beginPath();
          ctx.ellipse(0, 0, s * 0.3, s * 0.12, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(196,180,255,${0.16 + o.flash * 0.35})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          break;
        }
        case "chair": {
          ctx.lineCap = "round";
          ctx.lineWidth = Math.max(2, s * 0.07);
          ctx.strokeStyle = rim;
          ctx.beginPath();
          ctx.moveTo(-s * 0.34, -s * 0.52);
          ctx.lineTo(-s * 0.34, s * 0.46);
          ctx.moveTo(-s * 0.34, -s * 0.32);
          ctx.lineTo(-s * 0.04, -s * 0.32);
          ctx.moveTo(-s * 0.34, -s * 0.08);
          ctx.lineTo(s * 0.38, -s * 0.08);
          ctx.moveTo(s * 0.32, -s * 0.08);
          ctx.lineTo(s * 0.32, s * 0.46);
          ctx.stroke();
          break;
        }
        case "bottle": {
          ctx.beginPath();
          ctx.moveTo(-s * 0.22, s * 0.42);
          ctx.lineTo(-s * 0.22, -s * 0.02);
          ctx.quadraticCurveTo(-s * 0.22, -s * 0.22, -s * 0.07, -s * 0.3);
          ctx.lineTo(-s * 0.07, -s * 0.44);
          ctx.lineTo(s * 0.07, -s * 0.44);
          ctx.lineTo(s * 0.07, -s * 0.3);
          ctx.quadraticCurveTo(s * 0.22, -s * 0.22, s * 0.22, -s * 0.02);
          ctx.lineTo(s * 0.22, s * 0.42);
          ctx.closePath();
          paint();
          break;
        }
        case "candle": {
          const flick = 0.5 + 0.5 * Math.sin(t * 13 + px * 0.05);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.18 + flick * 0.12 + o.flash * 0.45;
          const fs = s * 1.5;
          ctx.drawImage(flameSprite, -fs, -s * 0.3 - fs, fs * 2, fs * 2);
          ctx.restore();
          ctx.beginPath();
          ctx.rect(-s * 0.1, -s * 0.02, s * 0.2, s * 0.46);
          paint();
          ctx.beginPath();
          ctx.moveTo(0, -s * 0.5 - flick * s * 0.05);
          ctx.quadraticCurveTo(s * 0.1, -s * 0.18, 0, -s * 0.1);
          ctx.quadraticCurveTo(-s * 0.1, -s * 0.18, 0, -s * 0.5 - flick * s * 0.05);
          const fg = ctx.createLinearGradient(0, -s * 0.5, 0, -s * 0.08);
          fg.addColorStop(0, `rgba(255,230,150,${0.5 + o.flash * 0.5})`);
          fg.addColorStop(1, `rgba(255,130,30,${0.45 + o.flash * 0.45})`);
          ctx.fillStyle = fg;
          ctx.fill();
          break;
        }
      }
      ctx.restore();
    }
  };
}

/* ── Jack-o'-Lantern (1.96.0) ───────────────────────────────────────── */

function createJackLantern(q: number): SceneDraw {
  const embers = risingEmbers(Math.round(42 * q), 1313, [0.01, 0.045]);
  const sprite = glowSprite(255, 150, 40);
  const faceSprite = glowSprite(255, 175, 70);
  /** The carved face as one path: two triangle eyes, a triangle nose
   *  and a jagged grin. (cx, cy) is the pumpkin's centre, R its radius. */
  const facePath = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number) => {
    const tri = (x: number, y: number, s: number) => {
      ctx.moveTo(x - s / 2, y + s * 0.42);
      ctx.lineTo(x + s / 2, y + s * 0.42);
      ctx.lineTo(x, y - s * 0.58);
      ctx.closePath();
    };
    ctx.beginPath();
    tri(cx - R * 0.34, cy - R * 0.16, R * 0.3);
    tri(cx + R * 0.34, cy - R * 0.16, R * 0.3);
    tri(cx, cy + R * 0.08, R * 0.17);
    const gx0 = cx - R * 0.56;
    const gx1 = cx + R * 0.56;
    const gy = cy + R * 0.24;
    const teeth = 6;
    ctx.moveTo(gx0, gy);
    for (let i = 1; i <= teeth; i++) {
      const x = gx0 + ((gx1 - gx0) * i) / teeth;
      ctx.lineTo(x, gy + (i % 2 === 1 ? R * 0.09 : -R * 0.015));
    }
    ctx.quadraticCurveTo(cx, cy + R * 0.62, gx0, gy);
    ctx.closePath();
  };
  const miniPumpkin = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, light: number) => {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#5c2a06";
    ctx.fill();
    facePath(ctx, x, y, r * 0.95);
    ctx.fillStyle = light > 0.04 ? `rgba(255,170,60,${light})` : "rgba(12,5,0,0.85)";
    ctx.fill();
  };
  return (f) => {
    const { ctx, w, h, sig, t } = f;
    fillBg(ctx, w, h, "#030202", "#0c0403");
    const cx = w / 2;
    const cy = h * 0.56;
    const R = Math.min(w, h) * 0.3;
    // Candle gutter: layered sines make the flame-light breathe and
    // sputter with the mids; strong hits blaze it up.
    const gutter = (Math.sin(t * 11) + Math.sin(t * 7.3 + 1.3) + Math.sin(t * 23 + 0.5)) / 3;
    const light = clamp01(0.2 + gutter * 0.1 * (0.5 + sig.mid) + sig.beatPulse * 0.3 + sig.flashPulse * 0.9 + sig.energy * 0.12);
    // Ground and the pool of light the pumpkin spills.
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(0, h * 0.84, w, h * 0.16);
    const spill = ctx.createRadialGradient(cx, h * 0.86, 0, cx, h * 0.86, R * 2.2);
    spill.addColorStop(0, `rgba(255,140,40,${light * 0.16})`);
    spill.addColorStop(1, "rgba(255,140,40,0)");
    ctx.fillStyle = spill;
    ctx.fillRect(0, 0, w, h);
    // Halo behind the pumpkin.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = light * 0.4;
    const hs = R * (2.1 + light * 0.5);
    ctx.drawImage(sprite, cx - hs, cy - hs, hs * 2, hs * 2);
    ctx.restore();
    // Body: one broad ellipse, ribbed with darker arcs.
    const bodyGrad = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R * 1.05);
    bodyGrad.addColorStop(0, "#a34d12");
    bodyGrad.addColorStop(0.6, "#7c3608");
    bodyGrad.addColorStop(1, "#4a1e04");
    ctx.beginPath();
    ctx.ellipse(cx, cy, R, R * 0.86, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, R, R * 0.86, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(40,16,2,0.35)";
    ctx.lineWidth = 2;
    for (const fx of [-0.62, -0.32, 0.32, 0.62]) {
      ctx.beginPath();
      ctx.ellipse(cx + fx * R, cy, R * 0.34, R * 0.88, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // Stem.
    ctx.save();
    ctx.translate(cx, cy - R * 0.84);
    ctx.rotate(0.18);
    ctx.fillStyle = "#2e4416";
    ctx.fillRect(-R * 0.05, -R * 0.16, R * 0.1, R * 0.18);
    ctx.restore();
    // The face: dark carved holes, lit from inside by the candle.
    facePath(ctx, cx, cy, R);
    ctx.fillStyle = "rgba(16,6,0,0.88)";
    ctx.fill();
    if (light > 0.03) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = light * 0.55;
      const fs = R * 1.5;
      ctx.drawImage(faceSprite, cx - fs, cy - fs * 0.6, fs * 2, fs * 1.2);
      ctx.restore();
      facePath(ctx, cx, cy, R);
      const flame = ctx.createLinearGradient(0, cy - R * 0.3, 0, cy + R * 0.45);
      flame.addColorStop(0, `rgba(255,225,140,${light})`);
      flame.addColorStop(1, `rgba(255,120,20,${light * 0.9})`);
      ctx.fillStyle = flame;
      ctx.fill();
    }
    // Two little pumpkins in the dark, blinking alight on onsets.
    miniPumpkin(ctx, w * 0.13, h * 0.8, Math.min(w, h) * 0.075, sig.onsetPulse);
    miniPumpkin(ctx, w * 0.87, h * 0.82, Math.min(w, h) * 0.06, sig.onsetPulse * 0.8);
    drawEmbers(f, embers, sprite, sig.energy, 0.5);
  };
}

/* ── component ──────────────────────────────────────────────────────── */

const SCENE_FACTORIES: Record<GeniusVfxSceneId, (q: number) => SceneDraw> = {
  inferno: createInferno,
  pentagram: createPentagram,
  hellgate: createHellgate,
  bloodmoon: createBloodMoon,
  ritual: createRitualCircle,
  ghost: createFlashingGhost,
  apparition: createApparition,
  poltergeist: createPoltergeist,
  jacklantern: createJackLantern,
  ember: createEmberDrift,
  neon: createNeonPulse,
  aurora: createAurora,
  starfall: createStarfall,
  glitch: createGlitchStorm,
  neonrain: createNeonRain,
  glyphrain: createGlyphRain,
  fireflies: createFireflies,
  lightning: createLightning,
  ocean: createOcean,
  petals: createPetals,
};

export type GeniusVfxProps = {
  /** Effective choice (never "off" — the panel doesn't mount us then). */
  vfx: GeniusVfxId;
  playing: boolean;
  /** The panel's analyser, when Web Audio hooked up; null → fallback. */
  getAnalyser: () => AnalyserNode | null;
  /** Live playback position (seconds) for the fallback signal. */
  getTime: () => number;
  lines: LyricLine[];
};

export default function GeniusVfx(props: GeniusVfxProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [osReduced, setOsReduced] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setOsReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (osReduced) return;
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    let size = { w: 0, h: 0, dpr: 1 };
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      // Coarse pointers (phones) cap at 1.5 (1.94.0): full-stage gradient
      // fills are the frame budget on low-end GPUs, and the softness of
      // these scenes hides the difference; desktops keep 1.75.
      const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 1.75);
      size = { w: Math.max(1, rect.width), h: Math.max(1, rect.height), dpr };
      canvas.width = Math.round(size.w * dpr);
      canvas.height = Math.round(size.h * dpr);
    };
    resize();

    const quality = () => {
      const area = clamp01((size.w * size.h) / (900 * 320));
      return Math.max(0.45, Math.min(1, 0.55 + area * 0.55)) * (coarse ? 0.65 : 1);
    };

    const renderers = new Map<GeniusVfxSceneId, SceneDraw>();
    const getRenderer = (id: GeniusVfxSceneId): SceneDraw => {
      let r = renderers.get(id);
      if (!r) {
        r = SCENE_FACTORIES[id](quality());
        renderers.set(id, r);
      }
      return r;
    };

    const processor = createSignalProcessor();
    const tracker = createSectionTracker();
    let fallback = createFallbackSignal(propsRef.current.lines);
    let fallbackLines: LyricLine[] = propsRef.current.lines;
    let freq: Uint8Array | null = null;
    let auto = initialAutoState();
    let lastBeatVar = -1;
    let currentScene: GeniusVfxSceneId = propsRef.current.vfx === "auto" ? auto.scene : (propsRef.current.vfx as GeniusVfxSceneId);
    let prevDraw: SceneDraw | null = null;
    let fade = 1;
    let sceneTime = 0;
    let lastSignal: VfxSignal = zeroSignal();
    let lastFrameMs: number | null = null;

    const setScene = (id: GeniusVfxSceneId) => {
      if (id === currentScene) return;
      prevDraw = getRenderer(currentScene);
      currentScene = id;
      fade = 0;
    };

    const drawFrame = (dt: number, nowMs: number) => {
      const p = propsRef.current;
      if (p.lines !== fallbackLines) {
        fallbackLines = p.lines;
        fallback = createFallbackSignal(p.lines);
      }
      let sig: VfxSignal;
      const analyser = p.getAnalyser();
      if (analyser) {
        if (!freq || freq.length !== analyser.frequencyBinCount) freq = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freq as Uint8Array<ArrayBuffer>);
        sig = processor.push(freq, analyser.context.sampleRate, analyser.fftSize, nowMs);
      } else {
        sig = fallback.push(p.getTime());
      }
      lastSignal = sig;
      // Beat-reactive lyric glow (1.93.0): publish the beat pulse as a
      // CSS variable on the stage element so the active lyric line can
      // glow/scale with the same signal the canvas draws from — no
      // React state, no re-render, and when this component isn't
      // mounted (VFX off) the variable is simply absent and the line
      // renders statically. Only written when it actually moves.
      const beat = Math.round(sig.beatPulse * 50) / 50;
      if (beat !== lastBeatVar) {
        lastBeatVar = beat;
        wrap.parentElement?.style.setProperty("--genius-beat", String(beat));
      }
      sceneTime += dt;
      if (p.vfx === "auto") {
        const rolling = tracker.push(sig.energy, nowMs);
        const next = nextAutoScene(auto, rolling, nowMs);
        if (next !== auto) {
          auto = next;
          setScene(next.scene);
        }
      } else {
        setScene(p.vfx as GeniusVfxSceneId);
      }
      if (fade < 1) fade = Math.min(1, fade + dt / 0.8);
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      const frame: Frame = { ctx, canvas, w: size.w, h: size.h, dpr: size.dpr, sig, dt, t: sceneTime };
      getRenderer(currentScene)(frame);
      if (prevDraw && fade < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - fade;
        prevDraw({ ...frame, dt: 0 });
        ctx.restore();
      } else {
        prevDraw = null;
      }
    };

    const flags = { playing: propsRef.current.playing, visible: !document.hidden, inView: true };
    let raf = 0;
    let running = false;
    const loop = (nowMs: number) => {
      if (!running) return;
      const dt = lastFrameMs == null ? 0.016 : Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      drawFrame(dt, nowMs);
      raf = requestAnimationFrame(loop);
    };
    const syncLoop = () => {
      const should = flags.playing && flags.visible && flags.inView;
      if (should && !running) {
        running = true;
        lastFrameMs = null;
        raf = requestAnimationFrame(loop);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(raf);
        // One calm static frame so the backdrop never freezes mid-burst.
        const calm: VfxSignal = { ...lastSignal, beatPulse: 0, onsetPulse: 0, flashPulse: 0, energy: lastSignal.energy * 0.4 };
        const keep = lastSignal;
        lastSignal = calm;
        ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
        getRenderer(currentScene)({ ctx, canvas, w: size.w, h: size.h, dpr: size.dpr, sig: calm, dt: 0, t: sceneTime });
        lastSignal = keep;
      }
    };

    const ro = new ResizeObserver(() => {
      resize();
      if (!running) drawFrame(0, performance.now());
    });
    ro.observe(wrap);
    const io = new IntersectionObserver(
      (entries) => {
        flags.inView = entries.some((e) => e.isIntersecting);
        syncLoop();
      },
      { threshold: 0.04 },
    );
    io.observe(wrap);
    const onVis = () => {
      flags.visible = !document.hidden;
      syncLoop();
    };
    document.addEventListener("visibilitychange", onVis);
    const unsubProps = (() => {
      // Poll the playing flag cheaply: the panel re-renders on play/pause,
      // but a rAF-free interval keeps this component decoupled.
      const id = window.setInterval(() => {
        const playing = propsRef.current.playing;
        if (playing !== flags.playing) {
          flags.playing = playing;
          syncLoop();
        }
      }, 120);
      return () => window.clearInterval(id);
    })();

    drawFrame(0, performance.now());
    syncLoop();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      unsubProps();
      renderers.clear();
      wrap.parentElement?.style.removeProperty("--genius-beat");
    };
  }, [osReduced]);

  if (osReduced) return null;
  return (
    <div ref={wrapRef} className="genius-vfx" aria-hidden="true">
      <canvas ref={canvasRef} className="genius-vfx-canvas" />
      <div className="genius-vfx-scrim" />
    </div>
  );
}
