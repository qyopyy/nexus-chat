"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import RiderDeck from "./RiderDeck";
import type { RiderEngine } from "@/lib/riderEngine";
import { flipRate, landingOk, leavesWire } from "@/lib/riderEngine";
import type { RiderMap } from "@/lib/synthRider";
import { themeById, type RiderTheme } from "@/lib/riderLook";

/** Neon line rider: hold speeds you up on the wire, and flips you in the air. */
export default function RiderTrack({
  runId,
  map,
  bikeColor,
  engine,
  theme,
  background,
  best,
  onExit,
  onCrash,
  over,
  earned,
  cleared,
  onAgain,
}: {
  runId: number;
  map: RiderMap;
  bikeColor: string;
  engine: RiderEngine;
  theme: RiderTheme;
  background: string | null;
  best: number;
  onExit: (score: number) => void;
  onCrash: (score: number) => void;
  over: boolean;
  earned: number;
  cleared: boolean;
  onAgain: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef(0);
  const crashRef = useRef(onCrash);
  const hintRef = useRef("hold to accelerate");
  const wantBoost = useRef(false);
  crashRef.current = onCrash;
  const [score, setScore] = useState(0);
  const [hint, setHint] = useState("hold to accelerate");
  const [streak, setStreak] = useState(0);
  const [boosts, setBoosts] = useState(engine.boosts);
  const [hand, setHand] = useState(true);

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
    const ground = (world: number) => H * 0.68 + Math.sin(world * map.freq) * H * map.amp + Math.sin(world * map.freq * 0.35 + 1.1) * H * map.amp * 0.45;
    let dist = 0;
    let speed = 220;
    let y = 0;
    let vy = 0;
    let angle = 0;
    let angVel = 0;
    let grounded = true;
    let hold = false;
    let run = true;
    let crashed = false;
    let points = 0;
    let streak = 0;
    let boostsLeft = engine.boosts;
    let boostTime = 0;
    const stars = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random() * 0.7, s: Math.random() * 1.8 + 0.3 }));
    const look = themeById(theme.id);
    const photo = background ? new Image() : null;
    if (photo && background) photo.src = background;

    const crash = () => {
      if (crashed) return;
      crashed = true;
      run = false;
      scoreRef.current = points;
      crashRef.current(points);
    };

    const pointer = (down: boolean) => {
      hold = down;
      if (down) setHand(false);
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
    const boostKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyB" || e.type !== "keydown") return;
      if (boostsLeft <= 0 || boostTime > 0) return;
      boostsLeft -= 1;
      boostTime = 0.45;
      setBoosts(boostsLeft);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keydown", boostKey);
    window.addEventListener("keyup", key);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (run) {
        if (wantBoost.current && boostsLeft > 0 && boostTime <= 0) {
          wantBoost.current = false;
          boostsLeft -= 1;
          boostTime = 0.45;
          setBoosts(boostsLeft);
        } else wantBoost.current = false;
        if (boostTime > 0) boostTime -= dt;
        if (grounded) speed += (hold ? engine.accel : -engine.brake) * dt;
        if (boostTime > 0) speed += engine.accel * 1.4 * dt;
        speed = Math.max(140, Math.min(engine.top * (boostTime > 0 ? 1.2 : 1), speed));
        dist += speed * dt;
        const gy = ground(dist);
        const slope = ground(dist + 12) - gy;
        if (grounded) {
          y = gy;
          angle = Math.atan2(slope, 18);
          if (leavesWire(slope, speed)) {
            grounded = false;
            vy = -140;
            angVel = hold ? -1.8 : 0;
          }
        } else {
          vy += 1100 * dt;
          y += vy * dt;
          angVel = flipRate(hold, engine.flip, angVel, dt);
          angle += angVel * dt;
          if (y >= gy) {
            const target = Math.atan2(slope, 18);
            if (landingOk(angle, target, engine.grip)) {
              grounded = true;
              angle = target;
              angVel = 0;
              y = gy;
              streak += 1;
              points += streak;
              if (boostsLeft < engine.boosts) boostsLeft += 1;
              setStreak(streak);
              setBoosts(boostsLeft);
            } else crash();
          }
        }
        points = Math.floor(dist / 48);
        if (points !== scoreRef.current) {
          scoreRef.current = points;
          setScore(points);
        }
        const nextHint = grounded ? "hold to accelerate" : "hold to flip";
        if (nextHint !== hintRef.current) {
          hintRef.current = nextHint;
          setHint(nextHint);
        }
      }

      if (photo && photo.complete && photo.naturalWidth > 0) {
        const scale = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
        const dw = photo.naturalWidth * scale;
        const dh = photo.naturalHeight * scale;
        ctx.drawImage(photo, (W - dw) / 2, (H - dh) / 2, dw, dh);
        ctx.fillStyle = "rgba(0,0,0,.28)";
        ctx.fillRect(0, 0, W, H);
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, look.sky[0]);
        sky.addColorStop(0.55, look.sky[1]);
        sky.addColorStop(1, look.sky[2]);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.fillStyle = look.sun;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(W * 0.72, H * 0.58, Math.min(W, H) * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(255,255,255,.8)";
      for (const s of stars) ctx.fillRect(((s.x * W - dist * 0.05) % W + W) % W, s.y * H, s.s, s.s);

      const bikeX = W * 0.22;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const py = ground(dist + (x - bikeX));
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.strokeStyle = look.line;
      ctx.lineWidth = 14;
      ctx.shadowColor = look.line;
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.save();
      ctx.translate(bikeX, y - 16);
      ctx.rotate(angle);
      ctx.strokeStyle = "#fff";
      ctx.fillStyle = bikeColor;
      ctx.lineWidth = 3;
      ctx.shadowColor = bikeColor;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(-16, 10, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(18, 10, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-18, 8);
      ctx.quadraticCurveTo(0, -16, 22, 6);
      ctx.quadraticCurveTo(6, 14, -18, 8);
      ctx.fill();
      ctx.restore();
      ctx.shadowBlur = 0;

      if (run) raf = requestAnimationFrame(frame);
    };
    y = ground(0);
    raf = requestAnimationFrame(frame);
    return () => {
      run = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keydown", boostKey);
      window.removeEventListener("keyup", key);
    };
  }, [runId, map, bikeColor, theme, background, engine]);

  return (
    <div className="relative h-full min-h-0 flex-1 bg-black">
      <canvas ref={ref} className="absolute inset-0 h-full w-full touch-none" aria-label="Rider" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-3 pt-[max(10px,env(safe-area-inset-top))]">
        <button type="button" onClick={() => onExit(scoreRef.current)} className="pointer-events-auto grid size-10 place-items-center rounded-full bg-black/45 text-white" aria-label="Back to garage">
          <ArrowLeft className="size-5" />
        </button>
        <div className="text-center">
          <div className="font-mono text-4xl font-black tracking-tight text-white">{score}</div>
          <div className="text-[11px] font-semibold tracking-widest text-white/70 uppercase">{engine.name} · {map.name} · best {best}</div>
        </div>
        <div className="w-10" />
      </div>
      {!over && (
        <>
          <p className="pointer-events-none absolute top-16 left-0 right-0 text-center text-2xl font-black tracking-wide text-white">{hint}{streak > 1 ? ` · ${streak} clean` : ""}</p>
          {hand && (
            <div className="pointer-events-none absolute right-8 bottom-28 text-4xl" aria-hidden>✋</div>
          )}
          {engine.boosts > 0 && (
            <button type="button" onClick={() => { wantBoost.current = true; }} className="absolute right-3 bottom-20 rounded-full bg-white px-4 py-2 text-xs font-black text-black">
              Boost {boosts}
            </button>
          )}
        </>
      )}
      <RiderDeck />
      {over && (
        <div className="absolute bottom-24 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
          <p className="text-sm font-bold text-white">{cleared ? `Level clear · +${earned} coins` : `+${earned} coins`}</p>
          <button type="button" onClick={onAgain} className="rounded-full bg-[#39e07a] px-6 py-2.5 text-sm font-black text-black">play</button>
        </div>
      )}
    </div>
  );
}
