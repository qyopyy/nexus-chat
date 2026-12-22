"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppearance } from "@/store/appearance";
import { CHRISTMAS_THEME_ID, christmasCountdown, snowFlakeCount } from "@/lib/winter";
import { playChristmasSound } from "@/lib/winterSound";
import { prefs } from "@/lib/prefs";
import { effectiveFxSounds } from "@/lib/profileClean";
import { isLiteNow } from "@/lib/perfClient";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";

const BULB_COLORS = ["#e63946", "#f4c542", "#2a9d5a", "#4cc9f0", "#ff8fab"];

/**
 * Winter Christmas FX overlay: falling snow (canvas), twinkling garland
 * lights, and a countdown pill. Pointer-events none except the pill.
 * Respects the in-app Reduce motion setting and prefers-reduced-motion,
 * pauses when the tab is hidden, and caps flake count / pixel ratio.
 */
export default function ChristmasFx() {
  const theme = useAppearance((s) => s.theme);
  const snowFx = useAppearance((s) => s.snowFx);
  const lights = useAppearance((s) => s.christmasLights);
  const sound = useAppearance((s) => s.christmasSound);
  const reduceMotion = useAppearance((s) => s.reduceMotion);
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const burstRef = useRef(0);
  const [dismissed, setDismissed] = useState(false);
  const [osReduced, setOsReduced] = useState(false);
  const countdown = useMemo(() => christmasCountdown(), []);

  const isChristmas = theme === CHRISTMAS_THEME_ID;
  const showSnow = !saver && snowFx !== "off" && !reduceMotion && !osReduced;
  const showLights = isChristmas && lights && !saver;
  const showPill = isChristmas && !dismissed;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setOsReduced(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  // Mirror Data Saver onto <html> so pure-CSS background FX (the
  // Pentagon / Obsidian theme glows in globals.css) can pause too,
  // exactly like the snow and lights above.
  useEffect(() => {
    const root = document.documentElement;
    if (saver) root.dataset.saver = "on";
    else delete root.dataset.saver;
  }, [saver]);

  useEffect(() => {
    if (!showSnow) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    type Flake = { x: number; y: number; r: number; vy: number; sway: number; phase: number; alpha: number };
    let flakes: Flake[] = [];

    const resize = () => {
      const dpr = isLiteNow() ? 1 : Math.min(1.25, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(snowFlakeCount(snowFx, w) * (isLiteNow() ? 0.45 : 1));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.8 + Math.random() * 2.4,
        vy: 22 + Math.random() * 46,
        sway: 8 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.6,
      }));
    };
    resize();
    window.addEventListener("resize", resize);

    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) {
        last = now;
        return;
      }
      if (now - last < 33) return; // snow at ~30fps: half the canvas CPU, same look
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const burst = burstRef.current > now ? 2.6 : 1;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#ffffff";
      for (const f of flakes) {
        f.y += f.vy * burst * dt;
        f.phase += dt * 1.4;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        const x = f.x + Math.sin(f.phase) * f.sway * 0.35;
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [showSnow, snowFx]);

  if (!showSnow && !showLights && !showPill) return null;

  const bulbs = Array.from({ length: 28 }, (_, i) => i);

  return (
    <>
      {showSnow && (
        <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-30" />
      )}
      {showLights && (
        <div aria-hidden="true" className="christmas-garland pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-between px-1">
          {bulbs.map((i) => (
            <span
              key={i}
              className="christmas-bulb"
              style={{
                background: BULB_COLORS[i % BULB_COLORS.length],
                boxShadow: `0 0 8px 2px ${BULB_COLORS[i % BULB_COLORS.length]}88`,
                animationDelay: `${(i % 7) * 0.28}s`,
                transform: `translateY(${i % 2 ? 3 : 0}px)`,
              }}
            />
          ))}
        </div>
      )}
      {/* Compact countdown at the TOP, centered below the header + safe area,
          so it never covers the mobile bottom navigation or header icons. */}
      {showPill && (
        <div
          className="fixed left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-line bg-panel/85 py-0.5 pr-0.5 pl-2 text-[10px] leading-none font-semibold whitespace-nowrap text-txt shadow-md backdrop-blur"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 3.25rem)" }}
        >
          <button
            type="button"
            title="Snow burst"
            className="cursor-pointer"
            onClick={() => {
              burstRef.current = performance.now() + 2200;
              if (sound && prefs().uiSounds && effectiveFxSounds(useAppearance.getState().fxSoundsChoice)) playChristmasSound(prefs().uiVolume);
            }}
          >
            {countdown.label}
          </button>
          <button
            type="button"
            aria-label="Hide Christmas countdown"
            className="grid size-4 cursor-pointer place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
            onClick={() => setDismissed(true)}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
