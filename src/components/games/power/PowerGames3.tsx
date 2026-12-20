"use client";

import { useEffect, useRef, useState } from "react";
import { type GameProps } from "../common";
import {
  checkersApply, checkersBotMove, checkersMoves, checkersScore, checkersStart,
  circuitLevel, circuitPress, circuitScore, type CheckerBoard,
} from "@/lib/powerGames3";

const shell = "flex size-full flex-col items-center overflow-y-auto bg-[#07070d] p-4 text-white";
const btn = "rounded-full bg-accent px-5 py-2.5 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold active:opacity-80 disabled:opacity-40";
const hud = "mb-3 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold";

// ── Checkers vs bot ─────────────────────────────────────────────────────────
export function CheckersGame({ onOver, onScore }: GameProps) {
  const [board, setBoard] = useState<CheckerBoard>(() => checkersStart());
  const [selected, setSelected] = useState<number | null>(null);
  const [captures, setCaptures] = useState(0);
  const [kings, setKings] = useState(0);
  const [msg, setMsg] = useState("You are red. Captures are forced — tap a piece, then a highlighted square.");
  const [done, setDone] = useState(false);
  const busy = useRef(false);

  const myMoves = done ? [] : checkersMoves(board, "red");
  const targets = selected === null ? [] : myMoves.filter((m) => m.from === selected);

  const finish = (b: CheckerBoard, won: boolean, caps: number, kgs: number) => {
    const score = checkersScore(b, won, caps, kgs);
    setDone(true);
    setMsg(won ? `You win! 🏆 Score ${score}` : `Bot wins this one. Score ${score} — run it back!`);
    onScore(score); onOver(score);
  };
  const tap = (i: number) => {
    if (done || busy.current) return;
    const move = targets.find((m) => m.to === i);
    if (move) {
      busy.current = true;
      const { board: after, crowned } = checkersApply(board, move);
      const caps = captures + (move.capture !== undefined ? 1 : 0);
      const kgs = kings + (crowned ? 1 : 0);
      setCaptures(caps); setKings(kgs); setSelected(null); setBoard(after);
      if (!checkersMoves(after, "black").length) { busy.current = false; finish(after, true, caps, kgs); return; }
      setMsg("Bot is thinking…");
      setTimeout(() => {
        const bot = checkersBotMove(after);
        busy.current = false;
        if (!bot) { finish(after, true, caps, kgs); return; }
        const next = checkersApply(after, bot).board;
        setBoard(next);
        if (!checkersMoves(next, "red").length) finish(next, false, caps, kgs);
        else setMsg(bot.capture !== undefined ? "Bot captured one of yours. Your move." : "Your move.");
      }, 450);
      return;
    }
    if (board[i]?.color === "red" && myMoves.some((m) => m.from === i)) setSelected(i);
  };
  const restart = () => { setBoard(checkersStart()); setSelected(null); setCaptures(0); setKings(0); setDone(false); busy.current = false; setMsg("You are red. Captures are forced."); };
  const reds = board.filter((p) => p?.color === "red").length;
  const blacks = board.filter((p) => p?.color === "black").length;

  return (
    <div className={shell}>
      <div className={hud}><span>🔴 {reds}</span><span>⚫ {blacks}</span><span>Captures {captures}</span><span>Kings {kings}</span>
        <button className={ghost} onClick={restart}>New game</button>
      </div>
      <div className="grid w-full max-w-[min(92vw,440px)] grid-cols-8 overflow-hidden rounded-xl border-2 border-white/25" role="grid" aria-label="Checkers board">
        {board.map((p, i) => {
          const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
          const isTarget = targets.some((m) => m.to === i);
          return (
            <button key={i} onClick={() => tap(i)} aria-label={`Square ${i + 1}${p ? ` ${p.color}${p.king ? " king" : ""}` : ""}`}
              className={`grid aspect-square place-items-center ${selected === i ? "bg-accent/70" : isTarget ? "bg-emerald-500/50" : dark ? "bg-[#3b2f4a]" : "bg-[#171221]"}`}>
              {p && <span className={`grid size-[78%] place-items-center rounded-full text-lg shadow-lg ring-2 ${p.color === "red" ? "bg-gradient-to-b from-rose-400 to-rose-700 ring-rose-200/60" : "bg-gradient-to-b from-zinc-600 to-zinc-900 ring-zinc-300/40"}`}>{p.king ? "👑" : ""}</span>}
              {!p && isTarget && <span className="size-3 rounded-full bg-emerald-300" />}
            </button>
          );
        })}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75">{msg}</p>
    </div>
  );
}

// ── Nexus Circuit ───────────────────────────────────────────────────────────
const LEVELS = [
  { size: 3, presses: 3, label: "Warm-up" },
  { size: 4, presses: 5, label: "Sparks" },
  { size: 5, presses: 7, label: "Live wire" },
  { size: 5, presses: 10, label: "Overload" },
  { size: 6, presses: 12, label: "Mainframe" },
];
export function CircuitGame({ onOver, onScore }: GameProps) {
  const [level, setLevel] = useState(0);
  const [grid, setGrid] = useState<boolean[]>(() => circuitLevel(7, LEVELS[0].size, LEVELS[0].presses));
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(false);
  const cfg = LEVELS[level];

  useEffect(() => { if (done) return; const t = setInterval(() => setSeconds((s) => s + 1), 1000); return () => clearInterval(t); }, [done]);
  const startLevel = (lv: number) => {
    setLevel(lv); setMoves(0); setGrid(circuitLevel(Date.now() % 100000, LEVELS[lv].size, LEVELS[lv].presses));
  };
  const press = (i: number) => {
    if (done) return;
    const next = circuitPress(grid, cfg.size, i);
    const m = moves + 1;
    setGrid(next); setMoves(m);
    if (next.every((v) => !v)) {
      const gained = circuitScore(level + 1, m, cfg.presses, seconds);
      const nextTotal = total + gained;
      setTotal(nextTotal); onScore(nextTotal);
      if (level + 1 >= LEVELS.length) { setDone(true); onOver(nextTotal); }
      else startLevel(level + 1);
    }
  };
  const restart = () => { setTotal(0); setSeconds(0); setDone(false); startLevel(0); };
  const lit = grid.filter(Boolean).length;

  return (
    <div className={shell}>
      <div className={hud}>
        <span>Level {level + 1}/{LEVELS.length} · {cfg.label}</span><span>💡 {lit} lit</span><span>Moves {moves} (par {cfg.presses})</span><span>⏱ {seconds}s</span><span>⭐ {total}</span>
        <button className={ghost} onClick={restart}>Restart</button>
      </div>
      <div className="grid w-full max-w-[min(92vw,420px)] gap-2" style={{ gridTemplateColumns: `repeat(${cfg.size},1fr)` }} role="grid" aria-label="Circuit board">
        {grid.map((on, i) => (
          <button key={i} onClick={() => press(i)} aria-label={`Node ${i + 1} ${on ? "lit" : "dark"}`} aria-pressed={on}
            className={`aspect-square rounded-2xl text-2xl transition-all ${on ? "bg-gradient-to-b from-amber-300 to-orange-500 shadow-[0_0_24px_rgba(251,191,36,.55)]" : "bg-white/[.06] ring-1 ring-white/10 active:bg-white/15"}`}>
            {on ? "⚡" : ""}
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75">
        {done ? `Mainframe dark — all ${LEVELS.length} levels cleared in ${seconds}s! Score ${total} 🎉` : "Tap a node to flip it and its neighbours. Turn every light off — fewer moves than par scores more."}
      </p>
      {done && <button className={`${btn} mt-2`} onClick={restart}>Play again</button>}
    </div>
  );
}
