"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

const BEST_KEY = "nx.synth-rider-best";

/** Synthwave endless rider: hold to climb the neon wire, release to drop. Stay on the line. */
export default function SynthRider({ onBack }: { onBack: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [over, setOver] = useState(false);
  const [hint, setHint] = useState(true);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    setBest(Number(localStorage.getItem(BEST_KEY) || 0) || 0);
  }, []);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let W = 1;
    let H = 1;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth || 1;
      H = cv.clientHeight || 1;
      cv.width = Math.floor(W * dpr);
      cv.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const bikeX = () => W * 0.28;
    const pathY = (world: number) => H * 0.58 + Math.sin(world * 0.0075) * H * 0.16 + Math.sin(world * 0.0026 + 1.3) * H * 0.09;
    let dist = 0;
    let y = 0;
    let vy = 0;
    let hold = false;
    let run = true;
    let crashed = false;
    let off = 0;
    let points = 0;
    let shown = 0;
    let pop: { x: number; y: number; life: number } | null = null;
    let gates: { at: number; taken: boolean }[] = [];
    let nextGate = 420;
    const stars = Array.from({ length: 48 }, () => ({ x: Math.random(), y: Math.random() * 0.55, s: Math.random() * 1.6 + 0.4 }));

    const seedY = () => {
      y = pathY(0);
    };
    seedY();

    const crash = () => {
      if (crashed) return;
      crashed = true;
      run = false;
      const prev = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
      if (points > prev) localStorage.setItem(BEST_KEY, String(points));
      setBest(Math.max(prev, points));
      setScore(points);
      setOver(true);
    };

    const pointer = (down: boolean) => {
      hold = down;
      if (down) setHint(false);
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      cv.setPointerCapture(e.pointerId);
      pointer(true);
    };
    const up = () => pointer(false);
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        pointer(e.type === "keydown");
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (run) {
        const speed = 260 + Math.min(220, points * 4);
        dist += speed * dt;
        vy += (hold ? -1500 : 1100) * dt;
        vy *= 0.985;
        y += vy * dt;
        y = Math.max(36, Math.min(H - 28, y));
        while (nextGate < dist + W + 80) {
          gates.push({ at: nextGate, taken: false });
          nextGate += 380 + Math.random() * 160;
        }
        gates = gates.filter((g) => g.at > dist - 80);
        const line = pathY(dist);
        const gap = Math.abs(y - line);
        if (gap < 46) {
          off = 0;
          points += dt * 6;
        } else {
          off += dt;
          if (off > 0.42) crash();
        }
        for (const g of gates) {
          if (!g.taken && g.at <= dist) {
            g.taken = true;
            if (gap < 54) {
              points += 1;
              pop = { x: bikeX(), y: y - 28, life: 0.7 };
            }
          }
        }
        if (Math.floor(points) !== shown) {
          shown = Math.floor(points);
          setScore(shown);
        }
        if (pop) {
          pop.life -= dt;
          pop.y -= 30 * dt;
          if (pop.life <= 0) pop = null;
        }
      }

      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#14001f");
      sky.addColorStop(0.45, "#3a0a4a");
      sky.addColorStop(0.72, "#ff2bd6");
      sky.addColorStop(1, "#1a0530");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffb4a2";
      ctx.beginPath();
      ctx.arc(W * 0.72, H * 0.62, Math.min(W, H) * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.75)";
      for (const s of stars) ctx.fillRect(s.x * W, s.y * H, s.s, s.s);

      ctx.save();
      ctx.strokeStyle = "rgba(120,220,255,.25)";
      ctx.lineWidth = 1;
      const horizon = H * 0.62;
      for (let i = 0; i < 8; i++) {
        const gy = horizon + ((i / 8) * (H - horizon));
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
      ctx.restore();

      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const py = pathY(dist + (x - bikeX()));
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.strokeStyle = "rgba(255,43,214,.35)";
      ctx.lineWidth = 16;
      ctx.stroke();
      ctx.strokeStyle = "#ff4df0";
      ctx.lineWidth = 4;
      ctx.shadowColor = "#ff2bd6";
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.shadowBlur = 0;

      for (const g of gates) {
        const sx = bikeX() + (g.at - dist);
        if (sx < -20 || sx > W + 20) continue;
        const gy = pathY(g.at);
        ctx.strokeStyle = g.taken ? "rgba(124,255,107,.35)" : "#7cff6b";
        ctx.lineWidth = 3;
        ctx.strokeRect(sx - 10, gy - 26, 20, 52);
      }

      ctx.save();
      ctx.translate(bikeX(), y);
      ctx.strokeStyle = "#7cff6b";
      ctx.fillStyle = "#7cff6b";
      ctx.shadowColor = "#7cff6b";
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-16, 8, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(14, 8, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, 8);
      ctx.lineTo(0, -6);
      ctx.lineTo(16, 6);
      ctx.lineTo(4, 8);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(2, -10, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.shadowBlur = 0;

      if (pop && pop.life > 0) {
        ctx.globalAlpha = Math.max(0, pop.life);
        ctx.fillStyle = "#7cff6b";
        ctx.font = "700 18px ui-sans-serif, system-ui";
        ctx.fillText("+1", pop.x + 16, pop.y);
        ctx.globalAlpha = 1;
      }

      if (crashed) {
        ctx.fillStyle = "rgba(0,0,0,.45)";
        ctx.fillRect(0, 0, W, H);
      }
      if (run) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      run = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
    };
  }, [runId]);

  return (
    <div className="relative h-full min-h-0 flex-1 bg-black">
      <canvas ref={ref} className="absolute inset-0 h-full w-full touch-none" aria-label="Synth Rider" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-3 pt-[max(10px,env(safe-area-inset-top))]">
        <button type="button" onClick={onBack} className="pointer-events-auto grid size-10 place-items-center rounded-full bg-black/45 text-white" aria-label="Back to apps">
          <ArrowLeft className="size-5" />
        </button>
        <div className="text-center">
          <div className="font-mono text-4xl font-black tracking-tight text-white drop-shadow-[0_0_12px_rgba(124,255,107,.8)]">{score}</div>
          <div className="text-[11px] font-semibold tracking-widest text-white/70 uppercase">Best {best}</div>
        </div>
        <div className="size-10" />
      </div>
      {hint && !over && <p className="pointer-events-none absolute bottom-16 left-0 right-0 text-center text-sm font-semibold text-white/80">Hold to rise · release to drop</p>}
      {over && (
        <button type="button" onClick={() => { setOver(false); setScore(0); setHint(true); setRunId((n) => n + 1); }} className="absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black">
          Ride again
        </button>
      )}
    </div>
  );
}
