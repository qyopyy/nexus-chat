"use client";

import { useEffect, useMemo, useState } from "react";
import { type GameProps } from "../common";
import {
  SOKOBAN_LEVELS, parseSokoban, sokobanMove, sokobanWon, sokobanDeadlocked, type SokobanDir, type SokobanState,
  slideIsSolved, slideMove, slideShuffle,
  CODE_COLORS, CODE_DIFFICULTIES, codeSecret, codeScore, codeWon, type CodeDifficulty,
  hanoiStart, hanoiPar, hanoiMove, hanoiWon,
} from "@/lib/nightly25Games";

const shell = "flex size-full flex-col items-center overflow-y-auto bg-[#07070d] p-4 text-white";
const btn = "rounded-full bg-accent px-5 py-2.5 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold active:opacity-80 disabled:opacity-40";
const hud = "mb-3 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold";

/* ── Nexus Sokoban ──────────────────────────────────────────────────── */

export function SokobanGame({ onOver, onScore }: GameProps) {
  const [level, setLevel] = useState(0);
  const [state, setState] = useState<SokobanState>(() => parseSokoban(SOKOBAN_LEVELS[0]!));
  const [history, setHistory] = useState<SokobanState[]>([]);
  const [moves, setMoves] = useState(0);
  const [pushes, setPushes] = useState(0);
  const [total, setTotal] = useState(0);
  const cfg = SOKOBAN_LEVELS[level]!;
  const won = sokobanWon(state);
  const stuck = !won && sokobanDeadlocked(state);

  const start = (lv: number) => {
    setLevel(lv);
    setState(parseSokoban(SOKOBAN_LEVELS[lv]!));
    setHistory([]);
    setMoves(0);
    setPushes(0);
  };

  const move = (dir: SokobanDir) => {
    if (won) return;
    const next = sokobanMove(state, dir);
    if (!next) return;
    setHistory((h) => [...h.slice(-99), state]);
    setState(next.state);
    setMoves((m) => m + 1);
    if (next.pushed) setPushes((p) => p + 1);
    if (sokobanWon(next.state)) {
      const score = Math.max(50, cfg.par * 20 - (moves + 1) * 5 - pushes * 2);
      const newTotal = total + score;
      setTotal(newTotal);
      onScore(newTotal);
      if (level === SOKOBAN_LEVELS.length - 1) onOver(newTotal);
    }
  };

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setState(prev);
    setMoves((m) => Math.max(0, m - 1));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, SokobanDir> = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
      const dir = map[e.code];
      if (dir) {
        e.preventDefault();
        move(dir);
      }
      if (e.code === "KeyZ" && (e.ctrlKey || e.metaKey)) undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const cells: string[] = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const k = `${x},${y}`;
      cells.push(state.walls.has(k) ? "#" : state.player === k ? "@" : state.boxes.has(k) ? (state.goals.has(k) ? "*" : "$") : state.goals.has(k) ? "." : " ");
    }
  }

  return (
    <div className={shell}>
      <div className={hud}>
        <span>Level {level + 1}/{SOKOBAN_LEVELS.length} · {cfg.name}</span><span>Moves {moves} (par {cfg.par})</span><span>Pushes {pushes}</span><span>⭐ {total}</span>
        <button className={ghost} onClick={undo} disabled={!history.length}>Undo</button>
        <button className={ghost} onClick={() => start(level)}>Restart</button>
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${state.width}, minmax(0, 44px))` }} role="grid" aria-label="Sokoban warehouse">
        {cells.map((c, i) => (
          <div key={i} className={`grid aspect-square place-items-center rounded-lg text-xl ${c === "#" ? "bg-white/15" : "bg-white/[.04]"}`}>
            {c === "@" ? "🧑" : c === "$" ? "📦" : c === "*" ? "✅" : c === "." ? "🎯" : ""}
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2" aria-label="Move pad">
        <span /><button className={ghost} onClick={() => move("up")} aria-label="Move up">▲</button><span />
        <button className={ghost} onClick={() => move("left")} aria-label="Move left">◀</button>
        <button className={ghost} onClick={() => move("down")} aria-label="Move down">▼</button>
        <button className={ghost} onClick={() => move("right")} aria-label="Move right">▶</button>
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75">
        {won
          ? level === SOKOBAN_LEVELS.length - 1
            ? `Warehouse cleared! Final score ${total} 🎉`
            : `Level done in ${moves} moves! ${moves <= cfg.par ? "Under par ⭐" : ""}`
          : stuck
            ? "A crate is wedged in a corner — Undo or Restart."
            : "Push every crate onto a target. Arrow keys / WASD work too, Ctrl+Z undoes."}
      </p>
      {won && level < SOKOBAN_LEVELS.length - 1 && <button className={`${btn} mt-2`} onClick={() => start(level + 1)}>Next level</button>}
      {won && level === SOKOBAN_LEVELS.length - 1 && <button className={`${btn} mt-2`} onClick={() => { setTotal(0); start(0); }}>Play again</button>}
    </div>
  );
}

/* ── Slide Puzzle ───────────────────────────────────────────────────── */

export function SlidePuzzleGame({ onOver, onScore }: GameProps) {
  const [seed, setSeed] = useState(() => Date.now() % 100000);
  const [tiles, setTiles] = useState<number[]>(() => slideShuffle(Date.now() % 100000));
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const won = slideIsSolved(tiles);

  useEffect(() => {
    if (won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won]);

  const restart = () => {
    const s = Date.now() % 100000;
    setSeed(s);
    setTiles(slideShuffle(s));
    setMoves(0);
    setSeconds(0);
  };

  const tap = (i: number) => {
    if (won) return;
    const next = slideMove(tiles, i);
    if (!next) return;
    setTiles(next);
    setMoves((m) => m + 1);
    if (slideIsSolved(next)) {
      const score = Math.max(100, 1500 - (moves + 1) * 4 - seconds * 3);
      onScore(score);
      onOver(score);
    }
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>Moves {moves}</span><span>⏱ {seconds}s</span><span>Board #{seed}</span>
        <button className={ghost} onClick={restart}>Shuffle</button>
      </div>
      <div className="grid w-full max-w-[min(92vw,400px)] grid-cols-4 gap-2" role="grid" aria-label="Slide puzzle board">
        {tiles.map((t, i) => (
          <button key={i} onClick={() => tap(i)} disabled={t === 0} aria-label={t === 0 ? "Blank" : `Tile ${t}`}
            className={`aspect-square rounded-2xl text-2xl font-black transition-all ${t === 0 ? "bg-transparent" : "bg-gradient-to-b from-sky-400 to-indigo-600 shadow-lg active:scale-95"}`}>
            {t === 0 ? "" : t}
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75">
        {won ? `Solved in ${moves} moves and ${seconds}s! 🎉` : "Tap a tile next to the empty square to slide it. Put 1–15 back in order."}
      </p>
      {won && <button className={`${btn} mt-2`} onClick={restart}>Play again</button>}
    </div>
  );
}

/* ── Code Breaker ───────────────────────────────────────────────────── */

const PEG_BG: Record<string, string> = { red: "#ef4444", orange: "#f97316", green: "#22c55e", blue: "#3b82f6", purple: "#a855f7", pink: "#ec4899" };

export function CodeBreakerGame({ onOver, onScore }: GameProps) {
  const [difficulty, setDifficulty] = useState<CodeDifficulty>(CODE_DIFFICULTIES[0]!);
  const [secret, setSecret] = useState<string[]>(() => codeSecret(Date.now() % 100000, CODE_DIFFICULTIES[0]!));
  const [guesses, setGuesses] = useState<{ pegs: string[]; exact: number; partial: number }[]>([]);
  const [current, setCurrent] = useState<string[]>([]);
  const won = guesses.length > 0 && codeWon(secret, guesses[guesses.length - 1]!.pegs);
  const lost = !won && guesses.length >= difficulty.tries;

  const start = (d: CodeDifficulty) => {
    setDifficulty(d);
    setSecret(codeSecret(Date.now() % 100000, d));
    setGuesses([]);
    setCurrent([]);
  };

  const pick = (color: string) => {
    if (won || lost || current.length >= difficulty.length) return;
    setCurrent((c) => [...c, color]);
  };

  const submit = () => {
    if (current.length !== difficulty.length) return;
    const { exact, partial } = codeScore(secret, current);
    const next = [...guesses, { pegs: current, exact, partial }];
    setGuesses(next);
    setCurrent([]);
    if (codeWon(secret, current)) {
      const score = Math.max(100, difficulty.tries * 120 - (next.length - 1) * 110 + difficulty.length * 40);
      onScore(score);
      onOver(score);
    } else if (next.length >= difficulty.tries) {
      onOver(Math.max(10, guesses.reduce((a, g) => a + g.exact * 10, 0)));
    }
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>Guess {Math.min(guesses.length + 1, difficulty.tries)}/{difficulty.tries}</span>
        <select value={difficulty.id} onChange={(e) => start(CODE_DIFFICULTIES.find((d) => d.id === e.target.value) ?? CODE_DIFFICULTIES[0]!)} className="rounded-full bg-white/10 px-3 py-2 text-sm font-semibold" aria-label="Difficulty">
          {CODE_DIFFICULTIES.map((d) => <option key={d.id} value={d.id} className="text-black">{d.label}</option>)}
        </select>
        <button className={ghost} onClick={() => start(difficulty)}>New code</button>
      </div>
      <div className="w-full max-w-[min(92vw,420px)] space-y-2">
        {guesses.map((g, gi) => (
          <div key={gi} className="flex items-center gap-2 rounded-2xl bg-white/[.05] px-3 py-2">
            <div className="flex flex-1 gap-1.5">
              {g.pegs.map((p, i) => <span key={i} className="size-7 rounded-full ring-2 ring-white/25" style={{ background: PEG_BG[p] }} />)}
            </div>
            <span className="text-sm font-bold" title="Exact / partial">● {g.exact} · ◐ {g.partial}</span>
          </div>
        ))}
        {!won && !lost && (
          <div className="flex items-center gap-2 rounded-2xl bg-white/[.08] px-3 py-2 ring-1 ring-white/15">
            <div className="flex flex-1 gap-1.5">
              {Array.from({ length: difficulty.length }, (_, i) =>
                current[i]
                  ? <span key={i} className="size-7 rounded-full ring-2 ring-white/40" style={{ background: PEG_BG[current[i]!] }} />
                  : <span key={i} className="size-7 rounded-full bg-white/10 ring-2 ring-dashed ring-white/20" />,
              )}
            </div>
            <button className={ghost} onClick={() => setCurrent((c) => c.slice(0, -1))} disabled={!current.length}>⌫</button>
            <button className={btn} onClick={submit} disabled={current.length !== difficulty.length}>Guess</button>
          </div>
        )}
      </div>
      {!won && !lost && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {CODE_COLORS.map((c) => (
            <button key={c} onClick={() => pick(c)} aria-label={`Pick ${c}`} className="size-10 rounded-full ring-2 ring-white/25 transition active:scale-90" style={{ background: PEG_BG[c] }} />
          ))}
        </div>
      )}
      <p className="mt-3 max-w-md text-center text-sm text-white/75">
        {won ? `Cracked in ${guesses.length} guesses! 🎉` : lost ? `Out of tries — the code was ${secret.join(", ")}. ` : "● = right colour, right slot. ◐ = right colour, wrong slot."}
      </p>
      {(won || lost) && <button className={`${btn} mt-2`} onClick={() => start(difficulty)}>Play again</button>}
    </div>
  );
}

/* ── Tower of Hanoi ─────────────────────────────────────────────────── */

export function HanoiGame({ onOver, onScore }: GameProps) {
  const [disks, setDisks] = useState(4);
  const [state, setState] = useState<number[][]>(() => hanoiStart(4));
  const [selected, setSelected] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);
  const won = hanoiWon(state, disks);
  const par = hanoiPar(disks);

  const start = (n: number) => {
    setDisks(n);
    setState(hanoiStart(n));
    setSelected(null);
    setMoves(0);
  };

  const tapPeg = (peg: number) => {
    if (won) return;
    if (selected === null) {
      if (state[peg]!.length) setSelected(peg);
      return;
    }
    if (selected === peg) {
      setSelected(null);
      return;
    }
    const next = hanoiMove(state, selected, peg);
    setSelected(null);
    if (!next) return;
    setState(next);
    setMoves((m) => m + 1);
    if (hanoiWon(next, disks)) {
      const score = Math.max(100, par * 30 - Math.max(0, moves + 1 - par) * 15);
      onScore(score);
      onOver(score);
    }
  };

  const colors = useMemo(() => ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7"], []);

  return (
    <div className={shell}>
      <div className={hud}>
        <span>Moves {moves} (par {par})</span>
        {[3, 4, 5].map((n) => (
          <button key={n} className={n === disks ? btn : ghost} onClick={() => start(n)}>{n} disks</button>
        ))}
        <button className={ghost} onClick={() => start(disks)}>Restart</button>
      </div>
      <div className="flex w-full max-w-[min(92vw,520px)] items-end justify-center gap-3" role="group" aria-label="Hanoi pegs">
        {state.map((peg, pi) => (
          <button key={pi} onClick={() => tapPeg(pi)} aria-label={`Peg ${pi + 1}${selected === pi ? " (selected)" : ""}`}
            className={`flex h-56 flex-1 flex-col-reverse items-center gap-1 rounded-2xl px-2 pb-3 pt-2 ring-1 ${selected === pi ? "bg-white/[.12] ring-amber-300" : "bg-white/[.05] ring-white/10"}`}>
            {peg.map((disk) => (
              <span key={disk} className="grid h-7 place-items-center rounded-full text-xs font-black text-black/70" style={{ width: `${28 + disk * 13}%`, background: colors[disk - 1] ?? "#fff" }}>{disk}</span>
            ))}
            <span className="mt-auto text-xs font-semibold text-white/60">Peg {pi + 1}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75">
        {won ? `Solved in ${moves} moves${moves === par ? " — a perfect run! ⭐" : ""} 🎉` : "Tap a peg to lift its top disk, tap another peg to drop it. Never stack a bigger disk on a smaller one — move the whole tower to peg 3."}
      </p>
      {won && <button className={`${btn} mt-2`} onClick={() => start(disks)}>Play again</button>}
    </div>
  );
}
