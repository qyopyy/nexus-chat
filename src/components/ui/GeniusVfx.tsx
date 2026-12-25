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
 * Audio-reactive VFX backdrop for the Genius player (1.90.0).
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
    // Glitch burst on the heavy beats: slice the frame against itself.
    if (sig.beatPulse > 0.82 && t - lastGlitch > 0.3) {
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
    halo.addColorStop(0, `rgba(139,92,255,${0.07 + sig.beatPulse * 0.13})`);
    halo.addColorStop(1, "rgba(139,92,255,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    // Shockwave rings on beats.
    if (sig.beatPulse > 0.72 && t - lastRing > 0.14) {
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
      const v = clamp01(band * (0.75 + 0.25 * Math.sin(t * 3.1 + i * 1.3)) + sig.beatPulse * 0.12);
      const bh = (0.05 + v * 0.42) * h;
      ctx.fillStyle = `hsla(${262 + pos * 68}, 95%, 62%, ${0.34 + v * 0.3})`;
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
      const a = 0.1 + sig.energy * 0.11;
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
      ctx.globalAlpha = 0.22 + 0.55 * Math.abs(Math.sin(t * s.speed + s.phase));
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

/* ── component ──────────────────────────────────────────────────────── */

const SCENE_FACTORIES: Record<GeniusVfxSceneId, (q: number) => SceneDraw> = {
  inferno: createInferno,
  ember: createEmberDrift,
  neon: createNeonPulse,
  aurora: createAurora,
  starfall: createStarfall,
  glitch: createGlitchStorm,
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
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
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
        const calm: VfxSignal = { ...lastSignal, beatPulse: 0, onsetPulse: 0, energy: lastSignal.energy * 0.4 };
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
