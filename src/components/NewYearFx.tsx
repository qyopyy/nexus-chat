"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAppearance } from "@/store/appearance";
import { isLiteNow } from "@/lib/perfClient";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import { BIG_SECONDS, fireworkVolley, shellsFor } from "@/lib/newYear";
import NewYearCountdownPill, { FIREWORKS_EVENT, useNewYear, useNewYearClock } from "./NewYearCountdownPill";

/**
 * New Year overlay (1.107.0; took the place of the Winter Christmas FX).
 *
 * - The countdown pill, on every theme, from 26 December to 2 January.
 * - Big numerals for the last ten seconds of the year, then "Happy New Year".
 * - Fireworks on a canvas: for ten minutes from midnight, and for a few
 *   seconds whenever the pill is tapped. Nothing is drawn, and no frame is
 *   asked for, at any other time.
 *
 * 999 Studio and Skypost take the whole screen for their own work, so the
 * overlay stays out of them: no pill, no numerals, no fireworks there.
 *
 * Pointer-events none except the pill. Fireworks respect the in-app Reduce
 * motion setting, prefers-reduced-motion and Data Saver (the numerals and
 * the greeting still show, standing still), pause in a hidden tab, and cap
 * the shell count and the pixel ratio.
 */
type Rocket = { x: number; y: number; vy: number; peakY: number; hue: number; sparks: number; ring: boolean; at: number };
type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; max: number; hue: number; light: number };

export default function NewYearFx() {
  const reduceMotion = useAppearance((s) => s.reduceMotion);
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const fx = useNewYear((s) => s.fx);
  const state = useNewYearClock();
  const path = usePathname() ?? "";
  const ownScreen = path === "/daw" || path.startsWith("/daw/") || path === "/skypost" || path.startsWith("/skypost/");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [osReduced, setOsReduced] = useState(false);
  /** fireworks asked for by a tap on the pill: lit until this moment */
  const [burstUntil, setBurstUntil] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setOsReduced(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  // Mirror Data Saver onto <html> so pure-CSS background FX (the
  // Pentagon / Obsidian theme glows in globals.css) can pause too.
  // (This lived in the Christmas FX overlay; it is not seasonal.)
  useEffect(() => {
    const root = document.documentElement;
    if (saver) root.dataset.saver = "on";
    else delete root.dataset.saver;
  }, [saver]);

  const still = reduceMotion || osReduced || saver;
  const season = !!state && state.phase !== "off" && fx && !ownScreen;

  useEffect(() => {
    if (!season) return;
    const on = () => setBurstUntil(Date.now() + 4200);
    window.addEventListener(FIREWORKS_EVENT, on);
    return () => window.removeEventListener(FIREWORKS_EVENT, on);
  }, [season]);

  const midnight = season && state?.phase === "midnight";
  const lit = season && !still && (midnight || burstUntil > 0);

  useEffect(() => {
    if (!lit) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    let last = 0;
    let seed = (Date.now() % 100000) + 1;
    let nextVolley = 0;
    let rockets: Rocket[] = [];
    let sparks: Spark[] = [];
    const lite = isLiteNow();
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const volley = (now: number) => {
      for (const s of fireworkVolley(seed++, shellsFor(w, lite))) {
        const peakY = h * s.peak;
        // up from the bottom edge to its peak in about a second, slowing as it climbs
        const rise = 0.95 + (1 - s.peak) * 0.35;
        rockets.push({ x: w * s.x, y: h + 8, vy: -(2 * (h - peakY)) / rise, peakY, hue: s.hue, sparks: lite ? Math.round(s.sparks * 0.6) : s.sparks, ring: s.ring, at: now + s.delay });
      }
    };
    const burst = (r: Rocket) => {
      const speed = Math.min(w, h) * 0.34;
      for (let i = 0; i < r.sparks; i++) {
        const a = (i / r.sparks) * Math.PI * 2 + Math.random() * 0.2;
        const v = speed * (r.ring ? 0.82 + Math.random() * 0.08 : 0.25 + Math.random() * 0.75);
        const max = 1.1 + Math.random() * 0.7;
        sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, hue: r.hue + (Math.random() - 0.5) * 16, light: 58 + Math.random() * 22 });
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) {
        last = 0;
        return;
      }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const wall = Date.now();
      // a volley every two seconds or so while the sky is meant to be lit
      const wanted = midnight || wall < burstUntil;
      if (wanted && now >= nextVolley) {
        volley(now);
        nextVolley = now + 1900 + Math.random() * 900;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      const g = h * 0.42;
      rockets = rockets.filter((r) => {
        if (now < r.at) return true;
        const py = r.y;
        r.vy += ((r.vy * r.vy) / (2 * Math.max(1, r.y - r.peakY + 1))) * dt; // slows to a stop at its peak
        r.y += r.vy * dt;
        if (r.y <= r.peakY || r.vy >= -12) {
          burst(r);
          return false;
        }
        ctx.strokeStyle = `hsla(${r.hue}, 100%, 82%, 0.9)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x, py + 10);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        return true;
      });
      sparks = sparks.filter((s) => {
        s.life -= dt;
        if (s.life <= 0) return false;
        s.px = s.x;
        s.py = s.y;
        const drag = Math.pow(0.12, dt);
        s.vx *= drag;
        s.vy = s.vy * drag + g * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const f = s.life / s.max;
        ctx.strokeStyle = `hsla(${s.hue}, 100%, ${s.light}%, ${Math.min(1, f * 1.6)})`;
        ctx.lineWidth = 1.2 + f * 1.4;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
        return true;
      });
      // a tapped burst is over when its last spark has gone out: stop asking for frames
      if (!wanted && rockets.length === 0 && sparks.length === 0) setBurstUntil(0);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, w, h);
    };
  }, [lit, midnight, burstUntil]);

  if (!season || !state) return null;
  const big = state.phase === "final" && state.seconds <= BIG_SECONDS;
  const struck = state.phase === "midnight" && Date.now() - new Date(state.year, 0, 1).getTime() < 15000;

  return (
    <>
      {lit && <canvas ref={canvasRef} aria-hidden="true" data-newyear-sky className="pointer-events-none fixed inset-0 z-30" />}
      {(big || struck) && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center px-6 text-center" data-newyear-moment={big ? "count" : "struck"} role="status">
          <div
            key={big ? state.seconds : "struck"}
            className={still ? "" : "newyear-pop"}
            style={{ color: "#f4c542", fontWeight: 900, lineHeight: 1, textShadow: "0 0 34px rgba(244, 197, 66, 0.55), 0 6px 0 rgba(7, 10, 23, 0.55)", fontSize: big ? "min(46vmin, 320px)" : "min(13vmin, 96px)", fontVariantNumeric: "tabular-nums", letterSpacing: big ? "-0.04em" : "-0.02em" }}
          >
            {big ? state.seconds : `Happy New Year ${state.year}`}
          </div>
        </div>
      )}
      {/* Countdown pill: floating on desktop; on mobile the shell renders the
          in-flow variant instead (one dismiss state for both). */}
      <NewYearCountdownPill variant="floating" />
    </>
  );
}
