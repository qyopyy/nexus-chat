"use client";

import { useEffect, useRef, useState } from "react";
import { type GameProps } from "../common";
import {
  BUBBLE_COLS, BUBBLE_COLORS, TD_COLS, TD_PATH, TD_ROWS, TOWERS, bubbleBoard, bubbleNeighbors, bubbleResolve,
  bubbleShotColor, tdCanPlace, tdEnemyHp, tdPathLength, tdPathPos, tdWaveReward, tdWaveSize, type BubbleGrid, type TowerKind,
} from "@/lib/powerGames2";
import { rng } from "@/lib/powerGames";

const shell = "flex size-full flex-col items-center overflow-y-auto bg-[#07070d] p-4 text-white";
const btn = "rounded-full bg-accent px-5 py-2.5 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold active:opacity-80 disabled:opacity-40";
const hud = "mb-3 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold";

// ── Nexus Defense (tower defense) ────────────────────────────────────────────
type Enemy = { d: number; hp: number; maxHp: number; speed: number; slowUntil: number };
type Tower = { col: number; row: number; kind: TowerKind; cooldown: number };

export function TowerDefenseGame({ onOver, onScore }: GameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const towers = useRef<Tower[]>([]);
  const enemies = useRef<Enemy[]>([]);
  const tracers = useRef<{ x1: number; y1: number; x2: number; y2: number; until: number; color: string }[]>([]);
  const sim = useRef({ gold: 180, lives: 10, wave: 0, score: 0, spawning: 0, spawnTimer: 0, over: false });
  const [view, setView] = useState({ gold: 180, lives: 10, wave: 0, score: 0, enemies: 0, over: false });
  const [kind, setKind] = useState<TowerKind>("blaster");
  const [msg, setMsg] = useState("Place towers beside the path, then start wave 1. Frost slows, Cannon splashes hard, Blaster is cheap and fast.");

  useEffect(() => {
    let raf = 0; let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const s = sim.current;
      if (!s.over) {
        if (s.spawning > 0) {
          s.spawnTimer -= dt;
          if (s.spawnTimer <= 0) {
            const idx = tdWaveSize(s.wave) - s.spawning;
            enemies.current.push({ d: 0, hp: tdEnemyHp(s.wave, idx), maxHp: tdEnemyHp(s.wave, idx), speed: 0.55 + s.wave * 0.03, slowUntil: 0 });
            s.spawning--; s.spawnTimer = 0.8;
          }
        }
        for (const e of enemies.current) e.d += e.speed * (now < e.slowUntil ? 0.5 : 1) * dt;
        // leaks
        const leaked = enemies.current.filter((e) => tdPathPos(e.d).done);
        if (leaked.length) {
          enemies.current = enemies.current.filter((e) => !tdPathPos(e.d).done);
          s.lives -= leaked.length;
          if (s.lives <= 0) { s.over = true; onScore(s.score); onOver(s.score); }
        }
        // towers fire
        for (const t of towers.current) {
          t.cooldown -= dt;
          if (t.cooldown > 0) continue;
          const spec = TOWERS[t.kind];
          const target = enemies.current
            .map((e) => ({ e, pos: tdPathPos(e.d) }))
            .filter(({ pos }) => Math.hypot(pos.x - (t.col + 0.5), pos.y - (t.row + 0.5)) <= spec.range)
            .sort((a, b) => b.e.d - a.e.d)[0];
          if (!target) continue;
          t.cooldown = 1 / spec.rate;
          target.e.hp -= spec.damage;
          if (spec.slow) target.e.slowUntil = now + 1600;
          tracers.current.push({ x1: t.col + 0.5, y1: t.row + 0.5, x2: target.pos.x, y2: target.pos.y, until: now + 90, color: t.kind === "frost" ? "#7dd3fc" : t.kind === "cannon" ? "#fb923c" : "#facc15" });
        }
        const dead = enemies.current.filter((e) => e.hp <= 0);
        if (dead.length) {
          enemies.current = enemies.current.filter((e) => e.hp > 0);
          s.gold += dead.length * 8;
          s.score += dead.length * 25 + s.wave * 5;
          onScore(s.score);
        }
        if (s.wave > 0 && s.spawning === 0 && enemies.current.length === 0 && !s.over) {
          s.gold += tdWaveReward(s.wave);
          s.score += tdWaveReward(s.wave);
          s.wave = -s.wave; // mark wave cleared, waiting for next start
          setMsg(`Wave cleared! Bonus gold banked. Place more towers, then start the next wave.`);
        }
      }
      tracers.current = tracers.current.filter((t) => t.until > now);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const cw = canvas.width / TD_COLS, ch = canvas.height / TD_ROWS;
        ctx.fillStyle = "#0b1220"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (let r = 0; r < TD_ROWS; r++) for (let c = 0; c < TD_COLS; c++) {
          ctx.fillStyle = (r + c) % 2 ? "#101a2e" : "#0d1626";
          ctx.fillRect(c * cw, r * ch, cw, ch);
        }
        ctx.fillStyle = "#3b2f1d";
        for (const [c, r] of TD_PATH) ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
        ctx.font = `${Math.floor(ch * 0.62)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for (const t of towers.current) ctx.fillText(TOWERS[t.kind].emoji, (t.col + 0.5) * cw, (t.row + 0.55) * ch);
        for (const e of enemies.current) {
          const pos = tdPathPos(e.d);
          ctx.fillText("👾", pos.x * cw, pos.y * ch);
          ctx.fillStyle = "#1f2937"; ctx.fillRect(pos.x * cw - 14, pos.y * ch - ch * 0.42, 28, 4);
          ctx.fillStyle = "#22c55e"; ctx.fillRect(pos.x * cw - 14, pos.y * ch - ch * 0.42, 28 * Math.max(0, e.hp / e.maxHp), 4);
          ctx.fillStyle = "#fff";
        }
        for (const t of tracers.current) {
          ctx.strokeStyle = t.color; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(t.x1 * cw, t.y1 * ch); ctx.lineTo(t.x2 * cw, t.y2 * ch); ctx.stroke();
        }
        ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      }
      setView({ gold: s.gold, lives: Math.max(0, s.lives), wave: Math.abs(s.wave), score: s.score, enemies: enemies.current.length + s.spawning, over: s.over });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startWave = () => {
    const s = sim.current;
    if (s.over || s.spawning > 0 || enemies.current.length > 0) return;
    s.wave = Math.abs(s.wave) + 1;
    s.spawning = tdWaveSize(s.wave);
    s.spawnTimer = 0;
    setMsg(`Wave ${s.wave} incoming — ${tdWaveSize(s.wave)} enemies.`);
  };
  const place = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * TD_COLS);
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * TD_ROWS);
    const s = sim.current;
    if (!tdCanPlace(towers.current, col, row, s.gold, kind)) { setMsg("Can't build there — path, occupied, or not enough gold."); return; }
    towers.current.push({ col, row, kind, cooldown: 0 });
    s.gold -= TOWERS[kind].cost;
    setMsg(`${TOWERS[kind].name} placed. Gold left: ${s.gold}.`);
  };
  return (
    <div className={shell}>
      <div className={hud}>
        <span>🪙 {view.gold}</span><span>❤️ {view.lives}</span><span>Wave {view.wave}</span><span>👾 {view.enemies}</span><span>⭐ {view.score}</span>
        {(Object.keys(TOWERS) as TowerKind[]).map((k) => (
          <button key={k} className={kind === k ? btn : ghost} onClick={() => setKind(k)}>{TOWERS[k].emoji} {TOWERS[k].name} · {TOWERS[k].cost}</button>
        ))}
        <button className={btn} onClick={startWave} disabled={view.over || view.enemies > 0}>{view.wave === 0 ? "Start wave 1" : `Start wave ${view.wave + 1}`}</button>
      </div>
      <canvas ref={canvasRef} width={768} height={512} onClick={place} className="w-full max-w-3xl cursor-crosshair rounded-2xl border border-white/15" aria-label="Tower defense board" />
      <p className="mt-2 max-w-2xl text-center text-sm text-white/70">{view.over ? `The base fell on wave ${view.wave}. Final score ${view.score}.` : msg}</p>
    </div>
  );
}

// ── Bubble Pop ───────────────────────────────────────────────────────────────
const BUBBLE_EMOJI = ["🔴", "🔵", "🟢", "🟡", "🟣"];
const BW = 460, BH = 560, BR = 21;
const bubbleXY = (idx: number) => {
  const r = Math.floor(idx / BUBBLE_COLS), c = idx % BUBBLE_COLS;
  return { x: 28 + c * (BR * 2) + (r % 2 ? BR : 0), y: 28 + r * (BR * 1.74) };
};

export function BubblePopGame({ onOver, onScore }: GameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const grid = useRef<BubbleGrid>(bubbleBoard(Date.now() % 100000));
  const shot = useRef<{ x: number; y: number; vx: number; vy: number; color: number } | null>(null);
  const aim = useRef(-Math.PI / 2);
  const meta = useRef({ score: 0, shots: 0, over: false, color: bubbleShotColor(grid.current, Date.now() % 100000) });
  const [view, setView] = useState({ score: 0, shots: 0, over: false, color: meta.current.color });
  const [msg, setMsg] = useState("Aim with mouse or finger, tap/click to shoot. Match 3+ to pop — floaters drop for bonus points.");

  useEffect(() => {
    let raf = 0; let last = performance.now();
    const settle = (x: number, y: number, color: number) => {
      // snap to nearest empty cell that touches the cluster or the ceiling
      let best = -1, bestDist = Infinity;
      for (let i = 0; i < grid.current.length; i++) {
        if (grid.current[i] !== null) continue;
        const row = Math.floor(i / BUBBLE_COLS);
        const touches = row === 0 || bubbleNeighbors(i).some((n) => grid.current[n] !== null);
        if (!touches) continue;
        const p = bubbleXY(i);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      if (best === -1) return;
      grid.current[best] = color;
      const resolved = bubbleResolve(grid.current, best);
      grid.current = resolved.grid;
      meta.current.score += resolved.score;
      meta.current.shots++;
      onScore(meta.current.score);
      if (resolved.popped) setMsg(`Popped ${resolved.popped}${resolved.dropped ? ` + dropped ${resolved.dropped}` : ""} for ${resolved.score}!`);
      else setMsg("No match — set up a bigger cluster.");
      // every 6 shots a new row pushes down
      if (meta.current.shots % 6 === 0 && grid.current.some((v) => v !== null)) {
        const rand = rng(Date.now() % 100000);
        const top = Array.from({ length: BUBBLE_COLS }, () => Math.floor(rand() * BUBBLE_COLORS));
        grid.current = [...top, ...grid.current.slice(0, BUBBLE_COLS * 11)];
        setMsg("⚠️ A new row pushes down!");
      }
      const cleared = grid.current.every((v) => v === null);
      const tooLow = grid.current.some((v, i) => v !== null && Math.floor(i / BUBBLE_COLS) >= 10);
      if (cleared || tooLow) {
        meta.current.over = true;
        const bonus = cleared ? 1000 : 0;
        meta.current.score += bonus;
        onScore(meta.current.score); onOver(meta.current.score);
        setMsg(cleared ? `Board cleared! +${bonus} bonus 🎉` : "Bubbles reached the line — game over.");
      }
      meta.current.color = bubbleShotColor(grid.current, Date.now() % 100000);
    };
    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const s = shot.current;
      if (s && !meta.current.over) {
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.x < BR || s.x > BW - BR) { s.vx *= -1; s.x = Math.max(BR, Math.min(BW - BR, s.x)); }
        const hitTop = s.y <= BR + 4;
        const hitBubble = grid.current.some((v, i) => v !== null && Math.hypot(bubbleXY(i).x - s.x, bubbleXY(i).y - s.y) < BR * 1.85);
        if (hitTop || hitBubble) { settle(s.x, s.y, s.color); shot.current = null; }
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        ctx.fillStyle = "#0b1026"; ctx.fillRect(0, 0, BW, BH);
        ctx.strokeStyle = "rgba(239,68,68,.6)"; ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(0, 28 + 10 * BR * 1.74); ctx.lineTo(BW, 28 + 10 * BR * 1.74); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `${BR * 1.7}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        grid.current.forEach((v, i) => { if (v !== null) { const p = bubbleXY(i); ctx.fillText(BUBBLE_EMOJI[v], p.x, p.y); } });
        // aim guide + shooter
        const sx = BW / 2, sy = BH - 34;
        if (!shot.current && !meta.current.over) {
          ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.setLineDash([4, 8]);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(aim.current) * 130, sy + Math.sin(aim.current) * 130); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.fillText(BUBBLE_EMOJI[meta.current.color], sx, sy);
        if (shot.current) ctx.fillText(BUBBLE_EMOJI[shot.current.color], shot.current.x, shot.current.y);
        ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      }
      setView({ score: meta.current.score, shots: meta.current.shots, over: meta.current.over, color: meta.current.color });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pointAim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * BW;
    const y = ((e.clientY - rect.top) / rect.height) * BH;
    const angle = Math.atan2(y - (BH - 34), x - BW / 2);
    aim.current = Math.max(-Math.PI + 0.25, Math.min(-0.25, angle));
  };
  const fire = () => {
    if (shot.current || meta.current.over) return;
    const speed = 620;
    shot.current = { x: BW / 2, y: BH - 34, vx: Math.cos(aim.current) * speed, vy: Math.sin(aim.current) * speed, color: meta.current.color };
  };
  return (
    <div className={shell}>
      <div className={hud}><span>⭐ {view.score}</span><span>Shots {view.shots}</span><span>Next {BUBBLE_EMOJI[view.color]}</span>
        <button className={ghost} onClick={() => { if (!meta.current.over) { meta.current.over = true; onOver(meta.current.score); } }}>Finish</button>
      </div>
      <canvas ref={canvasRef} width={BW} height={BH} onPointerMove={pointAim} onPointerDown={(e) => { pointAim(e); fire(); }}
        className="w-full max-w-[460px] touch-none rounded-2xl border border-white/15" aria-label="Bubble popper board" />
      <p className="mt-2 max-w-md text-center text-sm text-white/70">{msg}</p>
    </div>
  );
}
