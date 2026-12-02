"use client";

// Two original first-person lanes. Not affiliated with any published shooter.

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

type MapId = "yard" | "pier";
const MAPS: Record<MapId, { title: string; rows: string[]; blurb: string }> = {
  yard: {
    title: "Yardline",
    blurb: "A walled yard with two crates. Clear the markers.",
    rows: [
      "##########",
      "#........#",
      "#..##....#",
      "#........#",
      "#....##..#",
      "#..M.....#",
      "#........#",
      "##########",
    ],
  },
  pier: {
    title: "Pier Watch",
    blurb: "A long pier. Markers stand between the posts.",
    rows: [
      "############",
      "#..........#",
      "#.#....#...#",
      "#..........#",
      "#...#....#.#",
      "#..M.......#",
      "#..........#",
      "############",
    ],
  },
};

export function Yardline(props: { onBack: () => void }) {
  return <Lane map="yard" {...props} />;
}
export function PierWatch(props: { onBack: () => void }) {
  return <Lane map="pier" {...props} />;
}

function Lane({ map, onBack }: { map: MapId; onBack: () => void }) {
  const spec = MAPS[map];
  const canvas = useRef<HTMLCanvasElement>(null);
  const [left, setLeft] = useState(0);
  const [score, setScore] = useState(0);
  useEffect(() => {
    const cv0 = canvas.current;
    if (!cv0) return;
    const cv: HTMLCanvasElement = cv0;
    const pen0 = cv.getContext("2d");
    if (!pen0) return;
    const pen: CanvasRenderingContext2D = pen0;
    const rows = spec.rows;
    const H = rows.length;
    const W = rows[0].length;
    const grid = rows.join("");
    const wall = (x: number, y: number) => grid[Math.floor(y) * W + Math.floor(x)] === "#";
    let px = 2.5;
    let py = 2.5;
    let dir = 0;
    const marks: { x: number; y: number; on: boolean }[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (rows[y][x] === "M" || (x + y) % 5 === 0 && rows[y][x] === ".") marks.push({ x: x + 0.5, y: y + 0.5, on: true });
    setLeft(marks.length);
    const keys = new Set<string>();
    let raf = 0;
    let last = performance.now();
    const fit = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.floor(r.width * dpr));
      cv.height = Math.max(1, Math.floor(r.height * dpr));
    };
    fit();
    window.addEventListener("resize", fit);
    const kd = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    const shoot = () => {
      let x = px;
      let y = py;
      for (let i = 0; i < 12; i++) {
        x += Math.cos(dir) * 0.2;
        y += Math.sin(dir) * 0.2;
        if (wall(x, y)) return;
        const hit = marks.find((m) => m.on && Math.hypot(m.x - x, m.y - y) < 0.35);
        if (hit) {
          hit.on = false;
          const n = marks.filter((m) => m.on).length;
          setLeft(n);
          setScore((s) => s + 100);
          return;
        }
      }
    };
    cv.addEventListener("pointerdown", shoot);
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (keys.has("a") || keys.has("arrowleft")) dir -= 1.8 * dt;
      if (keys.has("d") || keys.has("arrowright")) dir += 1.8 * dt;
      const forward = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
      const nx = px + Math.cos(dir) * forward * 2.2 * dt;
      const ny = py + Math.sin(dir) * forward * 2.2 * dt;
      if (!wall(nx, py)) px = nx;
      if (!wall(px, ny)) py = ny;
      if (keys.has(" ")) {
        keys.delete(" ");
        shoot();
      }
      const w = cv.width;
      const h = cv.height;
      pen.fillStyle = "#7dd3fc";
      pen.fillRect(0, 0, w, h / 2);
      pen.fillStyle = "#1e293b";
      pen.fillRect(0, h / 2, w, h / 2);
      const rays = Math.min(240, Math.floor(w / 4));
      for (let i = 0; i < rays; i++) {
        const a = dir - 0.5 + i / rays;
        let dist = 0.05;
        while (dist < 14 && !wall(px + Math.cos(a) * dist, py + Math.sin(a) * dist)) dist += 0.04;
        const shade = Math.max(20, 180 - dist * 14);
        const colH = Math.min(h, (h * 0.7) / dist);
        pen.fillStyle = `rgb(${shade},${shade - 20},${shade - 40})`;
        pen.fillRect((i / rays) * w, (h - colH) / 2, w / rays + 1, colH);
      }
      pen.fillStyle = "#fbbf24";
      for (const m of marks) {
        if (!m.on) continue;
        const dx = m.x - px;
        const dy = m.y - py;
        const a = Math.atan2(dy, dx) - dir;
        const wrapped = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(wrapped) > 0.6) continue;
        const dist = Math.hypot(dx, dy);
        const sx = (0.5 + wrapped) * w;
        const size = Math.max(6, 80 / dist);
        pen.fillRect(sx - size / 2, h / 2 - size / 2, size, size);
      }
      pen.strokeStyle = "#fff";
      pen.strokeRect(w / 2 - 6, h / 2 - 6, 12, 12);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      cv.removeEventListener("pointerdown", shoot);
    };
  }, [spec]);
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">
      <header className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={onBack} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Back"><ArrowLeft className="size-5" /></button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-black">{spec.title}</div>
          <div className="text-[11px] text-white/50">{spec.blurb}</div>
        </div>
        <div className="text-xs">{score} · {left} left</div>
      </header>
      <canvas ref={canvas} className="min-h-0 w-full flex-1" />
      <p className="px-3 py-2 text-[11px] text-white/50">WASD to move and turn. Space or a tap fires. Original lane, not a copy of another shooter.</p>
    </div>
  );
}
