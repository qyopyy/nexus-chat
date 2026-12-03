"use client";

import { useEffect, useRef, useState } from "react";
import RiderDeck from "./RiderDeck";
import type { RiderEngine } from "@/lib/riderEngine";
import { flipRate, landingOk, leavesWire } from "@/lib/riderEngine";
import type { RiderMap } from "@/lib/synthRider";
import type { RiderTheme } from "@/lib/riderLook";

/** Neon line rider: hold speeds you up on the wire, and flips you in the air. */
export default function RiderTrack({
  runId,
  map,
  bikeColor,
  engine,
  theme,
  background,
  best,
  multiplier,
  elixirs,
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
  multiplier: number;
  elixirs: number;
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
  const pausedRef = useRef(false);
  crashRef.current = onCrash;
  const [score, setScore] = useState(0);
  const [hint, setHint] = useState("hold to accelerate");
  const [mission, setMission] = useState(false);
  const [pausedOn, setPausedOn] = useState(false);
  const [streak, setStreak] = useState(0);
  const [boosts, setBoosts] = useState(engine.boosts);
  const [hand, setHand] = useState(true);

  useEffect(() => {
    setMission(false);
    setPausedOn(false);
    pausedRef.current = false;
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
    const ground = (world: number) => H * 0.6 + Math.sin(world * map.freq) * H * map.amp * 0.85 + Math.sin(world * map.freq * 0.37 + 1.2) * H * map.amp * 0.28;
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
    const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random() * 0.7, s: Math.random() * 1.6 + 0.4 }));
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
      if (run && !pausedRef.current) {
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
        if (points >= map.target) setMission(true);
        const nextHint = grounded ? "hold to accelerate" : "hold to flip in the air";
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
        ctx.fillStyle = "rgba(6,16,40,.55)";
        ctx.fillRect(0, 0, W, H);
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, "#071433");
        sky.addColorStop(0.42, "#0c3268");
        sky.addColorStop(1, "#07101c");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.fillStyle = "rgba(255,255,255,.85)";
      for (const s of stars) ctx.fillRect(((s.x * W - dist * 0.04) % W + W) % W, s.y * H * 0.72, s.s, s.s);
      ctx.fillStyle = "#071833";
      for (let i = 0; i < 7; i++) {
        const span = W * 2.4;
        const base = ((i * W * 0.42 - dist * 0.12) % span + span) % span - W * 0.5;
        const peak = H * (0.16 + (i % 3) * 0.05);
        ctx.beginPath();
        ctx.moveTo(base, H * 0.84);
        ctx.lineTo(base + W * 0.18, H * 0.84 - peak);
        ctx.lineTo(base + W * 0.28, H * 0.84 - peak * 0.45);
        ctx.lineTo(base + W * 0.46, H * 0.84);
        ctx.fill();
      }

      const bikeX = W * 0.2;
      ctx.beginPath();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (let x = 0; x <= W; x += 6) {
        const py = ground(dist + (x - bikeX));
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.strokeStyle = "#ff3df2";
      ctx.lineWidth = 8;
      ctx.shadowColor = "#ff4df0";
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.save();
      ctx.translate(bikeX, y - 10);
      ctx.rotate(angle);
      ctx.scale(0.78, 0.78);
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = bikeColor;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.arc(-20, 8, 6.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(16, 8, 6.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-20, 8, 1.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(16, 8, 1.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-22, 7);
      ctx.lineTo(-4, 7);
      ctx.lineTo(4, -1);
      ctx.lineTo(24, 1);
      ctx.lineTo(20, 8);
      ctx.lineTo(-6, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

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
      <div className="pointer-events-none absolute inset-x-0 top-0 px-3 pt-[max(8px,env(safe-area-inset-top))] text-white">
        {mission && (
          <div className="mx-auto mb-1 w-fit border border-white/80 bg-black/20 px-3 py-1 text-[11px] font-black tracking-[0.18em]">✓ MISSION completed</div>
        )}
        <div className="flex items-start justify-between">
          <button
            type="button"
            onClick={() => {
              pausedRef.current = !pausedRef.current;
              setPausedOn(pausedRef.current);
            }}
            className="pointer-events-auto text-lg font-black tracking-widest text-white/80"
            aria-label={pausedOn ? "Resume" : "Pause"}
          >
            {pausedOn ? "▶" : "Ⅱ"} <span className="text-sm font-bold text-white/45">bonus</span>
          </button>
          <div className="relative text-center">
            <div className="absolute -top-1 right-[-18px] rounded bg-[#c6ff3a] px-1 text-[10px] font-black text-black">x{Math.max(1, multiplier)}</div>
            <div className="text-5xl font-black leading-none">{score}</div>
          </div>
          <div className="text-sm font-black text-white/80">◆ {elixirs}</div>
        </div>
      </div>
      {!over && (
        <>
          <p className="pointer-events-none absolute inset-x-0 bottom-24 text-center text-xl font-semibold text-white">{hint}{streak > 1 ? ` · ${streak} clean` : ""}</p>
          {hand && <div className="pointer-events-none absolute right-8 bottom-36 text-4xl" aria-hidden>✋</div>}
          {engine.boosts > 0 && (
            <button type="button" onClick={() => { wantBoost.current = true; }} className="absolute right-3 bottom-28 rounded-full bg-white px-3 py-1.5 text-xs font-black text-black">
              Boost {boosts}
            </button>
          )}
        </>
      )}
      {pausedOn && !over && (
        <div className="absolute inset-0 grid place-items-center bg-black/45">
          <div className="flex flex-col gap-2">
            <button type="button" onClick={() => { pausedRef.current = false; setPausedOn(false); }} className="rounded-full bg-white px-6 py-2 text-sm font-black text-black">resume</button>
            <button type="button" onClick={() => onExit(scoreRef.current)} className="rounded-full bg-white/15 px-6 py-2 text-sm font-black text-white">garage · best {best}</button>
          </div>
        </div>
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
