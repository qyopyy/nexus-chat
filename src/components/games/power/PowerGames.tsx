"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type GameProps } from "../common";
import {
  GEM_SIZE, LANDER_START, echoCheck, echoScore, echoSequence, forgeRack, gemBoard, gemResolve, gemSwap,
  generateSudoku, isForgeWord, landerScore, landerStep, landerVerdict, possibleWords, shuffle, rng, wordScore,
  type LanderState,
} from "@/lib/powerGames";

const shell = "flex size-full flex-col items-center overflow-y-auto bg-[#07070d] p-4 text-white";
const btn = "rounded-full bg-accent px-5 py-2.5 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold active:opacity-80 disabled:opacity-40";
const hud = "mb-3 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold";

// ── Sudoku ───────────────────────────────────────────────────────────────────
export function SudokuGame({ onOver, onScore }: GameProps) {
  const [difficulty, setDifficulty] = useState(42);
  const [game, setGame] = useState(() => generateSudoku(Date.now() % 100000, 42));
  const [grid, setGrid] = useState<number[]>(game.puzzle);
  const [selected, setSelected] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState(false);
  const given = useRef(new Set(game.puzzle.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)));

  const start = useCallback((removals: number) => {
    const g = generateSudoku(Date.now() % 100000, removals);
    setGame(g); setGrid(g.puzzle); setMistakes(0); setSeconds(0); setDone(false); setSelected(null);
    given.current = new Set(g.puzzle.map((v, i) => (v ? i : -1)).filter((i) => i >= 0));
  }, []);
  useEffect(() => { if (done) return; const t = setInterval(() => setSeconds((s) => s + 1), 1000); return () => clearInterval(t); }, [done]);

  const place = (n: number) => {
    if (selected === null || given.current.has(selected) || done) return;
    const next = [...grid];
    next[selected] = n;
    setGrid(next);
    if (n !== 0 && n !== game.solution[selected]) {
      const m = mistakes + 1;
      setMistakes(m);
      if (m >= 3) { setDone(true); onOver(Math.max(0, 300 - seconds)); }
      return;
    }
    if (next.every((v, i) => v === game.solution[i])) {
      const score = Math.max(100, 3000 - seconds * 3 - mistakes * 250 + difficulty * 20);
      setDone(true); onScore(score); onOver(score);
    }
  };
  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className={shell}>
      <div className={hud}><span>⏱ {mm}</span><span>❌ {mistakes}/3</span>
        {[["Easy", 36], ["Medium", 46], ["Hard", 54]].map(([label, r]) => (
          <button key={label} className={difficulty === r ? btn : ghost} onClick={() => { setDifficulty(r as number); start(r as number); }}>{label}</button>
        ))}
        <button className={ghost} onClick={() => start(difficulty)}>New puzzle</button>
      </div>
      <div className="grid w-full max-w-[min(92vw,430px)] grid-cols-9 overflow-hidden rounded-xl border-2 border-white/30" role="grid" aria-label="Sudoku board">
        {grid.map((v, i) => {
          const r = Math.floor(i / 9), c = i % 9;
          const wrong = v !== 0 && v !== game.solution[i];
          return (
            <button key={i} onClick={() => setSelected(i)} aria-label={`Row ${r + 1} column ${c + 1}${v ? ` value ${v}` : ""}`}
              className={`aspect-square text-lg font-bold sm:text-xl ${selected === i ? "bg-accent text-white" : wrong ? "bg-red-500/40 text-red-200" : given.current.has(i) ? "bg-white/10 text-white" : "bg-white/[.03] text-sky-300"} ${c % 3 === 2 && c < 8 ? "border-r-2 border-r-white/30" : "border-r border-r-white/10"} ${r % 3 === 2 && r < 8 ? "border-b-2 border-b-white/30" : "border-b border-b-white/10"}`}>
              {v || ""}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} className="size-11 rounded-xl bg-white/10 text-lg font-bold active:bg-accent" onClick={() => place(n)}>{n}</button>)}
        <button className="h-11 rounded-xl bg-white/10 px-3 font-bold" onClick={() => place(0)}>Erase</button>
      </div>
      <p className="mt-3 text-sm text-white/70">{done ? (mistakes >= 3 ? "Three mistakes — puzzle over. Start a new one!" : `Solved in ${mm}! 🎉`) : "Tap a cell, then a number. Unique-solution puzzles, generated fresh."}</p>
    </div>
  );
}

// ── Word Forge ───────────────────────────────────────────────────────────────
export function WordForgeGame({ onOver, onScore }: GameProps) {
  const [rack, setRack] = useState(() => forgeRack(Date.now() % 100000));
  const [input, setInput] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(90);
  const [msg, setMsg] = useState("Forge words from the rack. Longer + rarer letters = more points.");
  const over = useRef(false);
  useEffect(() => {
    if (left <= 0) { if (!over.current) { over.current = true; onOver(score); } return; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left, score, onOver]);
  const submit = () => {
    const w = input.trim().toLowerCase();
    if (!w) return;
    if (found.includes(w)) setMsg(`Already forged “${w}”.`);
    else if (isForgeWord(w, rack)) {
      const pts = wordScore(w);
      const next = score + pts;
      setFound([w, ...found]); setScore(next); onScore(next); setMsg(`+${pts} — “${w}” forged!`);
    } else setMsg(`“${w}” doesn't forge from this rack (or isn't in the word bank).`);
    setInput("");
  };
  const best = possibleWords(rack)[0];
  return (
    <div className={shell}>
      <div className={hud}><span>⏱ {left}s</span><span>⭐ {score}</span><span>Words {found.length}</span>
        <button className={ghost} onClick={() => setRack(shuffle(rack.split(""), rng(Date.now() % 100000)).join(""))}>Shuffle</button>
        <button className={ghost} onClick={() => setLeft(0)}>Finish</button>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {rack.split("").map((ch, i) => <span key={i} className="grid size-11 place-items-center rounded-xl bg-gradient-to-b from-amber-300 to-amber-600 text-xl font-black text-black uppercase shadow">{ch}</span>)}
      </div>
      <form className="mt-4 flex w-full max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type a word…" autoCapitalize="none" className="min-w-0 flex-1 rounded-xl bg-white/10 px-4 py-3 text-lg outline-none focus:ring-2 focus:ring-accent" />
        <button className={btn} type="submit">Forge</button>
      </form>
      <p className="mt-3 text-center text-sm text-white/75">{left <= 0 ? `Time! Best possible was “${best ?? "—"}”.` : msg}</p>
      <div className="mt-3 flex max-w-lg flex-wrap justify-center gap-1.5">
        {found.map((w) => <span key={w} className="rounded-full bg-white/10 px-2.5 py-1 text-sm">{w} · {wordScore(w)}</span>)}
      </div>
    </div>
  );
}

// ── Gem Cascade ──────────────────────────────────────────────────────────────
const GEMS = ["💎", "🔮", "🟢", "🟡", "🔴", "🔵"];
export function GemCascadeGame({ onOver, onScore }: GameProps) {
  const [board, setBoard] = useState(() => gemBoard(Date.now() % 100000));
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [moves, setMoves] = useState(25);
  const [msg, setMsg] = useState("Swap neighbouring gems to match 3+. Cascades multiply your score.");
  const tap = (i: number) => {
    if (moves <= 0) return;
    if (selected === null) { setSelected(i); return; }
    if (selected === i) { setSelected(null); return; }
    const swapped = gemSwap(board, selected, i);
    setSelected(null);
    if (!swapped) { setMsg("That swap makes no match — try another."); return; }
    const resolved = gemResolve(swapped, Date.now() % 100000);
    const nextScore = score + resolved.score;
    const nextMoves = moves - 1;
    setBoard(resolved.board); setScore(nextScore); setMoves(nextMoves); onScore(nextScore);
    setMsg(resolved.cascades > 1 ? `Cascade ×${resolved.cascades}! Cleared ${resolved.cleared} gems for ${resolved.score}.` : `Cleared ${resolved.cleared} gems for ${resolved.score}.`);
    if (nextMoves <= 0) onOver(nextScore);
  };
  return (
    <div className={shell}>
      <div className={hud}><span>⭐ {score}</span><span>Moves {moves}</span><span>Target 2,500</span></div>
      <div className="grid w-full max-w-[min(92vw,420px)] grid-cols-8 gap-1 rounded-2xl bg-white/[.04] p-2">
        {board.map((g, i) => (
          <button key={i} onClick={() => tap(i)} aria-label={`Gem row ${Math.floor(i / GEM_SIZE) + 1} column ${(i % GEM_SIZE) + 1}`}
            className={`aspect-square rounded-lg text-[clamp(18px,5vw,28px)] transition ${selected === i ? "scale-110 bg-accent ring-2 ring-white" : "bg-white/[.06] active:scale-95"}`}>
            {GEMS[g]}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-sm text-white/75">{moves <= 0 ? (score >= 2500 ? `Target smashed with ${score}! 🎉` : `Out of moves at ${score} — target was 2,500.`) : msg}</p>
    </div>
  );
}

// ── Echo Pads ────────────────────────────────────────────────────────────────
const PADS = [
  { emoji: "🟢", bg: "#22c55e", freq: 329.63 },
  { emoji: "🔴", bg: "#ef4444", freq: 261.63 },
  { emoji: "🟡", bg: "#eab308", freq: 392 },
  { emoji: "🔵", bg: "#3b82f6", freq: 523.25 },
];
export function EchoPadsGame({ onOver, onScore }: GameProps) {
  const [seed] = useState(() => Date.now() % 100000);
  const [level, setLevel] = useState(0);
  const [input, setInput] = useState<number[]>([]);
  const [lit, setLit] = useState<number | null>(null);
  const [phase, setPhase] = useState<"idle" | "watch" | "play" | "over">("idle");
  const [sound, setSound] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const beep = (pad: number) => {
    if (!sound) return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.frequency.value = PADS[pad].freq; gain.gain.value = 0.12;
      osc.connect(gain).connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.25);
    } catch { /* audio unavailable */ }
  };
  const playSequence = useCallback((lvl: number) => {
    const seq = echoSequence(seed, lvl);
    setPhase("watch"); setInput([]);
    seq.forEach((pad, i) => {
      timers.current.push(setTimeout(() => { setLit(pad); beep(pad); }, 500 + i * 550));
      timers.current.push(setTimeout(() => setLit(null), 500 + i * 550 + 380));
    });
    timers.current.push(setTimeout(() => setPhase("play"), 500 + seq.length * 550));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, sound]);
  const start = () => { setLevel(1); playSequence(1); };
  const tap = (pad: number) => {
    if (phase !== "play") return;
    setLit(pad); beep(pad);
    timers.current.push(setTimeout(() => setLit(null), 220));
    const next = [...input, pad];
    setInput(next);
    const verdict = echoCheck(echoSequence(seed, level), next);
    if (verdict === "wrong") {
      setPhase("over");
      const score = echoScore(Math.max(0, level - 1));
      onScore(score); onOver(score);
    } else if (verdict === "complete") {
      const score = echoScore(level);
      onScore(score);
      const nextLevel = level + 1;
      setLevel(nextLevel);
      timers.current.push(setTimeout(() => playSequence(nextLevel), 700));
    }
  };
  return (
    <div className={shell}>
      <div className={hud}><span>Level {Math.max(1, level)}</span><span>⭐ {echoScore(Math.max(0, level - 1))}</span>
        <button className={ghost} onClick={() => setSound(!sound)}>{sound ? "🔊 Sound on" : "🔇 Sound off"}</button>
      </div>
      <p className="mb-4 text-center text-sm text-white/75">
        {phase === "idle" && "Watch the pads light up, then repeat the sequence. It grows every level."}
        {phase === "watch" && "👀 Watch…"}
        {phase === "play" && `Your turn — ${input.length}/${level}`}
        {phase === "over" && `Wrong pad at level ${level}. Final score ${echoScore(Math.max(0, level - 1))}.`}
      </p>
      <div className="grid grid-cols-2 gap-3">
        {PADS.map((p, i) => (
          <button key={i} onClick={() => tap(i)} aria-label={`Pad ${i + 1}`}
            className="grid size-32 place-items-center rounded-3xl text-5xl transition sm:size-40"
            style={{ background: p.bg, opacity: lit === i ? 1 : 0.35, transform: lit === i ? "scale(1.06)" : "scale(1)", boxShadow: lit === i ? `0 0 42px ${p.bg}` : "none" }}>
            {p.emoji}
          </button>
        ))}
      </div>
      {phase === "idle" && <button className={`${btn} mt-5`} onClick={start}>Start</button>}
    </div>
  );
}

// ── Lunar Lander ─────────────────────────────────────────────────────────────
export function LunarLanderGame({ onOver, onScore }: GameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef<LanderState>({ ...LANDER_START });
  const keys = useRef({ thrust: false, left: false, right: false });
  const [hudState, setHudState] = useState<LanderState>({ ...LANDER_START });
  const [verdict, setVerdict] = useState<"flying" | "landed" | "crashed">("flying");
  const [run, setRun] = useState(0);
  const stars = useRef(Array.from({ length: 90 }, (_, i) => ({ x: (i * 37 % 100) / 100, y: (i * 53 % 80) / 100, r: (i % 3) * 0.6 + 0.6 })));

  useEffect(() => {
    state.current = { ...LANDER_START };
    setVerdict("flying");
    let raf = 0; let last = performance.now(); let over = false;
    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (!over) {
        state.current = landerStep(state.current, keys.current, dt);
        const v = landerVerdict(state.current);
        if (v !== "flying") {
          over = true;
          setVerdict(v);
          const score = v === "landed" ? landerScore(state.current) : Math.round(state.current.fuel);
          onScore(score); onOver(score);
        }
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const w = canvas.width, h = canvas.height, s = state.current;
        ctx.fillStyle = "#050510"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#fff";
        for (const star of stars.current) { ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(star.x * w, star.y * h, star.r, 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
        // moon surface + pad
        ctx.fillStyle = "#334155"; ctx.fillRect(0, h * 0.94, w, h * 0.06);
        ctx.fillStyle = "#22c55e"; ctx.fillRect(w * (0.72 - 0.09), h * 0.935, w * 0.18, 5);
        ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif"; ctx.fillText("PAD", w * 0.72 - 12, h * 0.925);
        // lander
        const x = s.x * w, y = h * (1 - s.y) - 14;
        ctx.save(); ctx.translate(x, y); ctx.rotate(s.angle);
        if (keys.current.thrust && s.fuel > 0 && !over) {
          ctx.fillStyle = "#f97316"; ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(0, 30 + Math.random() * 10); ctx.lineTo(6, 12); ctx.fill();
        }
        ctx.fillStyle = "#e2e8f0"; ctx.fillRect(-11, -10, 22, 18);
        ctx.fillStyle = "#38bdf8"; ctx.beginPath(); ctx.arc(0, -3, 5, 0, 7); ctx.fill();
        ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-11, 8); ctx.lineTo(-17, 16); ctx.moveTo(11, 8); ctx.lineTo(17, 16); ctx.stroke();
        ctx.restore();
        if (over) {
          ctx.fillStyle = verdict === "landed" ? "#22c55e" : "#ef4444";
          ctx.font = "black 34px sans-serif"; ctx.textAlign = "center";
          ctx.fillText(verdict === "landed" ? "🛬 LANDED!" : "💥 CRASHED", w / 2, h * 0.4);
          ctx.textAlign = "left";
        }
      }
      setHudState({ ...state.current });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  useEffect(() => {
    const map: Record<string, keyof typeof keys.current> = { ArrowUp: "thrust", KeyW: "thrust", Space: "thrust", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
    const set = (v: boolean) => (e: KeyboardEvent) => { const k = map[e.code]; if (k) { e.preventDefault(); keys.current[k] = v; } };
    const down = set(true), up = set(false);
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  const hold = (k: keyof typeof keys.current) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current[k] = true; },
    onPointerUp: () => { keys.current[k] = false; },
    onPointerLeave: () => { keys.current[k] = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  return (
    <div className={shell}>
      <div className={hud}>
        <span>⛽ {Math.round(hudState.fuel)}%</span>
        <span>V-speed {(hudState.vy * 100).toFixed(0)}</span>
        <span>H-speed {(hudState.vx * 100).toFixed(0)}</span>
        <span>Angle {Math.round(hudState.angle * 57)}°</span>
        {verdict !== "flying" && <button className={btn} onClick={() => setRun(run + 1)}>Fly again</button>}
      </div>
      <canvas ref={canvasRef} width={720} height={520} className="w-full max-w-2xl rounded-2xl border border-white/15" aria-label="Lunar lander game canvas" />
      <p className="mt-2 text-center text-sm text-white/70">Land gently on the green pad: slow descent, near-level, low sideways drift. ↑/W thrust · ←/→ tilt.</p>
      <div className="mt-2 flex gap-2">
        <button className="size-16 rounded-2xl bg-white/10 text-2xl" {...hold("left")} aria-label="Tilt left">◀</button>
        <button className="h-16 w-24 rounded-2xl bg-orange-500/80 font-black" {...hold("thrust")}>THRUST</button>
        <button className="size-16 rounded-2xl bg-white/10 text-2xl" {...hold("right")} aria-label="Tilt right">▶</button>
      </div>
    </div>
  );
}
