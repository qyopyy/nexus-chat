"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Game = "menu" | "parkour" | "tap" | "lane";

/** Three small games on top of the map. Scores stay on this phone. */
export default function WumpArcade({ onClose }: { onClose: () => void }) {
  const [game, setGame] = useState<Game>("menu");
  return (
    <div className="wump-glass absolute inset-x-3 z-40 max-h-[70%] overflow-y-auto rounded-3xl p-4 text-white" style={{ bottom: "calc(var(--wump-dock, 0px) + 0.75rem)" }}>
      <div className="mb-3 flex items-center">
        <div className="flex-1 text-sm font-black tracking-wide">{game === "menu" ? "Arcade" : game === "parkour" ? "Parkour" : game === "tap" ? "Neon tap" : "Vice run"}</div>
        <button type="button" className="text-xs font-bold text-white/60" onClick={() => (game === "menu" ? onClose() : setGame("menu"))}>
          {game === "menu" ? "Close" : "Back"}
        </button>
      </div>
      {game === "menu" && (
        <div className="grid gap-2">
          <GameButton title="Parkour" detail="Jump the roofs. Tap to hop." onClick={() => setGame("parkour")} />
          <GameButton title="Neon tap" detail="Wait for cyan, then tap." onClick={() => setGame("tap")} />
          <GameButton title="Vice run" detail="Three lanes. Dodge the blocks." onClick={() => setGame("lane")} />
        </div>
      )}
      {game === "parkour" && <Parkour />}
      {game === "tap" && <NeonTap />}
      {game === "lane" && <ViceRun />}
    </div>
  );
}

function GameButton({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-2xl bg-white/10 px-3 py-3 text-left hover:bg-white/15">
      <div className="text-sm font-bold">{title}</div>
      <div className="text-[11px] text-white/60">{detail}</div>
    </button>
  );
}

function bestKey(id: string) {
  return `wump.arcade.${id}`;
}
function readBest(id: string) {
  const n = Number(localStorage.getItem(bestKey(id)) || 0);
  return Number.isFinite(n) ? n : 0;
}
function writeBest(id: string, score: number) {
  const prev = readBest(id);
  if (score > prev) localStorage.setItem(bestKey(id), String(score));
  return Math.max(prev, score);
}

function Parkour() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let y = 0;
    let vy = 0;
    let onGround = true;
    let x = 0;
    let alive = true;
    let points = 0;
    let raf = 0;
    const obstacles: number[] = [420, 680, 960];
    const ground = 150;
    const jump = () => {
      if (!alive) {
        alive = true;
        y = 0;
        vy = 0;
        x = 0;
        points = 0;
        obstacles.splice(0, obstacles.length, 420, 680, 960);
        return;
      }
      if (onGround) {
        vy = -9.2;
        onGround = false;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        jump();
      }
    };
    canvas.addEventListener("pointerdown", jump);
    window.addEventListener("keydown", onKey);
    const tick = () => {
      if (alive) {
        x += 4.2;
        vy += 0.45;
        y += vy;
        if (y > 0) {
          y = 0;
          vy = 0;
          onGround = true;
        }
        for (let i = 0; i < obstacles.length; i++) {
          obstacles[i] -= 4.2;
          if (obstacles[i] < -30) obstacles[i] = 520 + Math.random() * 280;
          const ox = obstacles[i];
          const playerLeft = 48;
          const playerRight = 76;
          const playerTop = ground - 28 + y;
          if (ox < playerRight && ox + 22 > playerLeft && playerTop + 28 > ground - 26) {
            alive = false;
            setBest(writeBest("parkour", points));
          }
        }
        points += 1;
        if (points % 8 === 0) setScore(points);
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#120818";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#00e5ff";
      ctx.fillRect(0, ground, canvas.width, 4);
      ctx.fillStyle = "#ff2bd6";
      for (const ox of obstacles) ctx.fillRect(ox, ground - 26, 22, 26);
      ctx.fillStyle = alive ? "#ffe56a" : "#ffffff";
      ctx.fillRect(48, ground - 28 + y, 28, 28);
      ctx.fillStyle = "#f4fbff";
      ctx.font = "12px sans-serif";
      ctx.fillText(alive ? "Tap or space to jump" : "Hit. Tap to run again.", 12, 22);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    setBest(readBest("parkour"));
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", jump);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div>
      <canvas ref={ref} width={320} height={180} className="w-full rounded-2xl bg-[#120818]" />
      <p className="mt-2 text-[11px] text-white/70">Score {score} · best {best}</p>
    </div>
  );
}

function NeonTap() {
  const [wait, setWait] = useState(true);
  const [msg, setMsg] = useState("Wait for cyan");
  const [best, setBest] = useState(0);
  const arm = useRef(0);
  const round = () => {
    setWait(true);
    setMsg("Wait for cyan");
    arm.current = 0;
    window.setTimeout(() => {
      arm.current = performance.now();
      setWait(false);
      setMsg("Tap");
    }, 700 + Math.random() * 1400);
  };
  useEffect(() => {
    setBest(readBest("tap"));
    round();
    // one round on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <button
      type="button"
      className={cn("grid h-40 w-full place-items-center rounded-2xl text-lg font-black", wait ? "bg-[#141026]" : "bg-[#00e5ff] text-[#041018]")}
      onClick={() => {
        if (wait || !arm.current) {
          setMsg("Too soon");
          return;
        }
        const ms = Math.round(performance.now() - arm.current);
        setBest(writeBest("tap", ms === 0 ? 0 : 10000 - ms));
        setMsg(`${ms} ms`);
        arm.current = 0;
        window.setTimeout(round, 700);
      }}
    >
      <span>
        {msg}
        <span className="mt-1 block text-[11px] font-semibold opacity-70">Best reflex score {best}</span>
      </span>
    </button>
  );
}

function ViceRun() {
  const [lane, setLane] = useState(1);
  const [blocks, setBlocks] = useState<{ lane: number; y: number }[]>([{ lane: 0, y: 0 }, { lane: 2, y: 40 }]);
  const [alive, setAlive] = useState(true);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const laneRef = useRef(1);
  const scoreRef = useRef(0);
  laneRef.current = lane;
  useEffect(() => {
    if (!alive) return;
    setBest(readBest("lane"));
    const t = window.setInterval(() => {
      scoreRef.current += 1;
      setScore(scoreRef.current);
      setBlocks((cur) => {
        const next = cur.map((b) => ({ ...b, y: b.y + 8 })).filter((b) => b.y < 120);
        if (Math.random() < 0.35) next.push({ lane: Math.floor(Math.random() * 3), y: 0 });
        if (next.some((b) => b.y > 88 && b.y < 108 && b.lane === laneRef.current)) {
          setAlive(false);
          setBest(writeBest("lane", scoreRef.current));
        }
        return next;
      });
    }, 80);
    return () => clearInterval(t);
  }, [alive]);
  return (
    <div>
      <div className="grid h-40 grid-cols-3 gap-1 rounded-2xl bg-[#120818] p-2">
        {[0, 1, 2].map((col) => (
          <button key={col} type="button" className="relative rounded-xl bg-white/5" onClick={() => alive && setLane(col)}>
            {blocks.filter((b) => b.lane === col).map((b, i) => (
              <span key={i} className="absolute left-2 right-2 h-4 rounded bg-[#ff2bd6]" style={{ top: b.y }} />
            ))}
            {lane === col && <span className="absolute bottom-2 left-1/2 size-5 -translate-x-1/2 rounded-full bg-[#ffe56a]" />}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-white/70">
        {alive ? `Score ${score}` : `Crashed at ${score}. `}
        Best {best}. {!alive && <button type="button" className="font-bold text-[#7af6ff]" onClick={() => { scoreRef.current = 0; setScore(0); setBlocks([]); setAlive(true); }}>Run again</button>}
      </p>
    </div>
  );
}
