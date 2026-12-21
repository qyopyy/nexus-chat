"use client";

import { useEffect, useRef, useState } from "react";
import { type GameProps } from "../common";
import {
  FLOW_LEVELS, HANGMAN_HINT_COST, HANGMAN_MAX_WRONG,
  flowBegin, flowCellColor, flowConnected, flowCovered, flowEndpointColor,
  flowExtend, flowIsWin, flowScore, flowStart, type FlowPaths,
  hangmanGuess, hangmanMask, hangmanPick, hangmanRevealHint, hangmanRoundScore,
  hangmanStart, type HangmanState,
  reversiApply, reversiBotMove, reversiCounts, reversiMoves, reversiOver,
  reversiScore, reversiStart, type ReversiBoard,
  stackerDrop, stackerGrow, stackerScore, stackerSpeed,
  STACKER_FIELD, STACKER_START_WIDTH, type StackBlock,
} from "@/lib/powerGames4";

const shell = "flex size-full flex-col items-center overflow-y-auto bg-[#07070d] p-4 text-white";
const btn = "rounded-full bg-accent px-5 py-2.5 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold active:opacity-80 disabled:opacity-40";
const hud = "mb-3 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold";

// ── Reversi vs bot ──────────────────────────────────────────────────────────
export function ReversiGame({ onOver, onScore }: GameProps) {
  const [board, setBoard] = useState<ReversiBoard>(() => reversiStart());
  const [last, setLast] = useState<number | null>(null);
  const [thinking, setThinking] = useState(false);
  const [done, setDone] = useState(false);
  const [msg, setMsg] = useState("You are black. Tap a highlighted square to flank and flip the bot's discs.");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overRef = useRef(false);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const legal = done || thinking ? [] : reversiMoves(board, "black");
  const counts = reversiCounts(board);

  const finish = (b: ReversiBoard) => {
    const score = reversiScore(b);
    const { black, white } = reversiCounts(b);
    setDone(true); setThinking(false);
    setMsg(black > white ? `You win ${black}–${white}! 🏆 Score ${score}`
      : black === white ? `Dead heat ${black}–${white}. Score ${score}`
      : `Bot takes it ${white}–${black}. Score ${score} — run it back!`);
    onScore(score);
    if (!overRef.current) { overRef.current = true; onOver(score); }
  };

  const botTurn = (b: ReversiBoard) => {
    if (!reversiMoves(b, "white").length) {
      if (!reversiMoves(b, "black").length) { finish(b); return; }
      setThinking(false);
      setMsg("Bot has no legal move — pass! Your turn again.");
      return;
    }
    timer.current = setTimeout(() => {
      const at = reversiBotMove(b);
      if (at === null) { finish(b); return; }
      const next = reversiApply(b, at, "white")!;
      setBoard(next); setLast(at); onScore(reversiScore(next));
      if (reversiOver(next)) { finish(next); return; }
      if (reversiMoves(next, "black").length) {
        setThinking(false);
        setMsg("Your move — corners are gold.");
      } else {
        setMsg("No legal move for you — pass. Bot goes again.");
        botTurn(next);
      }
    }, 500);
  };

  const tap = (i: number) => {
    if (done || thinking || !legal.some((m) => m.at === i)) return;
    const next = reversiApply(board, i, "black")!;
    setBoard(next); setLast(i); onScore(reversiScore(next));
    if (reversiOver(next)) { finish(next); return; }
    setThinking(true);
    setMsg("Bot is thinking…");
    botTurn(next);
  };

  const restart = () => {
    if (timer.current) clearTimeout(timer.current);
    overRef.current = false;
    setBoard(reversiStart()); setLast(null); setDone(false); setThinking(false);
    setMsg("You are black. Tap a highlighted square to flank and flip the bot's discs.");
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>⚫ You {counts.black}</span><span>⚪ Bot {counts.white}</span>
        <span>⭐ {reversiScore(board)}</span>
        <button className={ghost} onClick={restart}>New game</button>
      </div>
      <div className="grid w-full max-w-[min(92vw,440px)] grid-cols-8 overflow-hidden rounded-xl border-2 border-emerald-200/30 bg-emerald-950" role="grid" aria-label="Reversi board">
        {board.map((d, i) => {
          const isLegal = legal.some((m) => m.at === i);
          return (
            <button key={i} onClick={() => tap(i)} disabled={!isLegal}
              aria-label={`Row ${Math.floor(i / 8) + 1} column ${(i % 8) + 1}${d ? ` ${d} disc` : isLegal ? " legal move" : " empty"}`}
              className={`grid aspect-square place-items-center border border-emerald-100/10 ${isLegal ? "bg-emerald-400/25 active:bg-emerald-400/40" : ""} ${last === i ? "ring-2 ring-inset ring-amber-300" : ""}`}>
              {d && <span className={`size-[80%] rounded-full shadow-lg ${d === "black" ? "bg-gradient-to-b from-zinc-600 to-zinc-950 ring-1 ring-zinc-300/40" : "bg-gradient-to-b from-white to-zinc-300 ring-1 ring-zinc-500/40"}`} />}
              {!d && isLegal && <span className="size-2.5 rounded-full bg-emerald-200/80" />}
            </button>
          );
        })}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75" aria-live="polite">{msg}</p>
      {done && <button className={`${btn} mt-2`} onClick={restart}>Play again</button>}
    </div>
  );
}

// ── Word Vault (hangman) ────────────────────────────────────────────────────
const HANGMAN_STRIKES = 3;
export function HangmanGame({ onOver, onScore }: GameProps) {
  const [round, setRound] = useState<HangmanState>(() => hangmanStart(hangmanPick()));
  const [total, setTotal] = useState(0);
  const [streak, setStreak] = useState(0);
  const [strikes, setStrikes] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [msg, setMsg] = useState("Guess the word before the vault seals — six wrong letters end the round.");
  const usedWords = useRef<Set<string>>(new Set());
  const overRef = useRef(false);

  const settle = (next: HangmanState) => {
    setRound(next);
    if (next.status === "won") {
      const gain = hangmanRoundScore(next, streak);
      const newTotal = total + gain;
      setTotal(newTotal); setStreak(streak + 1); onScore(newTotal);
      setMsg(`Cracked it — ${next.word}! +${gain} points 🎉`);
    } else if (next.status === "lost") {
      const gain = hangmanRoundScore(next, 0);
      const newTotal = total + gain;
      const newStrikes = strikes + 1;
      setTotal(newTotal); setStreak(0); setStrikes(newStrikes); onScore(newTotal);
      if (newStrikes >= HANGMAN_STRIKES) {
        setSessionDone(true);
        setMsg(`The vault seals shut. It was ${next.word}. Final score ${newTotal}.`);
        if (!overRef.current) { overRef.current = true; onOver(newTotal); }
      } else {
        setMsg(`Out of guesses — it was ${next.word}. ${HANGMAN_STRIKES - newStrikes} ${HANGMAN_STRIKES - newStrikes === 1 ? "life" : "lives"} left.`);
      }
    }
  };
  const guess = (letter: string) => {
    if (sessionDone || round.status !== "playing") return;
    const next = hangmanGuess(round, letter);
    if (next !== round) settle(next);
  };
  const guessRef = useRef(guess);
  guessRef.current = guess;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/^[a-zA-Z]$/.test(e.key) && !(e.target as HTMLElement)?.closest?.("input,textarea"))
        guessRef.current(e.key);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const hint = () => {
    if (sessionDone || round.status !== "playing") return;
    const next = hangmanRevealHint(round);
    if (next !== round) settle(next);
  };
  const nextWord = () => {
    usedWords.current.add(round.word);
    let entry = hangmanPick();
    for (let tries = 0; tries < 20 && usedWords.current.has(entry.word); tries++) entry = hangmanPick();
    setRound(hangmanStart(entry));
    setMsg("New word in the vault. Six wrong letters end the round.");
  };
  const endSession = () => {
    if (sessionDone) return;
    setSessionDone(true);
    setMsg(`Session banked. Final score ${total}.`);
    if (!overRef.current) { overRef.current = true; onOver(total); }
  };
  const restart = () => {
    overRef.current = false;
    usedWords.current.clear();
    setTotal(0); setStreak(0); setStrikes(0); setSessionDone(false);
    setRound(hangmanStart(hangmanPick()));
    setMsg("Guess the word before the vault seals — six wrong letters end the round.");
  };

  const mask = hangmanMask(round);
  const wrong = round.wrong;
  return (
    <div className={shell}>
      <div className={hud}>
        <span>⭐ {total}</span><span>🔥 Streak {streak}</span>
        <span aria-label={`${HANGMAN_STRIKES - strikes} lives left`}>{"❤️".repeat(HANGMAN_STRIKES - strikes)}{"🖤".repeat(strikes)}</span>
        <span>{round.category}</span>
        {!sessionDone && <button className={ghost} onClick={endSession}>Bank score</button>}
        <button className={ghost} onClick={restart}>Restart</button>
      </div>
      <svg viewBox="0 0 120 130" className="h-32 w-28 text-white/85" role="img" aria-label={`${wrong} of ${HANGMAN_MAX_WRONG} wrong guesses`}>
        <g stroke="currentColor" strokeWidth="4" strokeLinecap="round" fill="none">
          <path d="M10 125 H70 M25 125 V10 H85 V28" />
          {wrong > 0 && <circle cx="85" cy="40" r="12" />}
          {wrong > 1 && <path d="M85 52 V88" />}
          {wrong > 2 && <path d="M85 62 L66 76" />}
          {wrong > 3 && <path d="M85 62 L104 76" />}
          {wrong > 4 && <path d="M85 88 L70 110" />}
          {wrong > 5 && <path d="M85 88 L100 110" />}
        </g>
      </svg>
      <div className="mt-1 flex flex-wrap justify-center gap-1.5" aria-label={`Word: ${mask.join(" ")}`}>
        {mask.map((ch, i) => (
          <span key={i} className={`grid size-9 place-items-center border-b-4 font-mono text-xl font-black sm:size-10 ${
            ch === "_" ? "border-white/25 text-transparent" : round.status === "lost" && !round.guessed.includes(ch) ? "border-rose-400 text-rose-300" : "border-accent text-white"}`}>
            {ch === "_" ? "·" : ch}
          </span>
        ))}
      </div>
      <p className="mt-2 text-center text-sm text-white/60">💡 {round.hint}</p>
      <div className="mt-3 grid w-full max-w-md grid-cols-7 gap-1.5">
        {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((letter) => {
          const guessed = round.guessed.includes(letter);
          const hit = guessed && round.word.includes(letter);
          return (
            <button key={letter} onClick={() => guess(letter)}
              disabled={guessed || round.status !== "playing" || sessionDone}
              aria-label={`Guess ${letter}${guessed ? (hit ? ", correct" : ", wrong") : ""}`}
              className={`rounded-lg py-2.5 text-sm font-black active:opacity-80 disabled:opacity-100 ${
                hit ? "bg-emerald-500/80 text-white" : guessed ? "bg-rose-500/30 text-rose-200/50 line-through" : "bg-white/10 text-white"}`}>
              {letter}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {round.status === "playing" && !sessionDone && (
          <button className={ghost} onClick={hint}>Reveal a letter (−{HANGMAN_HINT_COST} pts)</button>
        )}
        {round.status !== "playing" && !sessionDone && (
          <button className={btn} onClick={nextWord}>Next word</button>
        )}
        {sessionDone && <button className={btn} onClick={restart}>Play again</button>}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75" aria-live="polite">{msg}</p>
    </div>
  );
}

// ── Stack Tower ─────────────────────────────────────────────────────────────
const BLOCK_H = 26;
const VIEW_H = BLOCK_H * 14;
type StackerState = {
  stack: StackBlock[];
  moving: { x: number; width: number; dir: 1 | -1 };
  perfects: number;
  over: boolean;
};
const stackerFresh = (): StackerState => ({
  stack: [{ x: (STACKER_FIELD - STACKER_START_WIDTH) / 2, width: STACKER_START_WIDTH }],
  moving: { x: 0, width: STACKER_START_WIDTH, dir: 1 },
  perfects: 0,
  over: false,
});

export function StackerGame({ onOver, onScore }: GameProps) {
  const state = useRef<StackerState>(stackerFresh());
  const movingEl = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  const overRef = useRef(false);
  const [, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState("Tap the tower (or press Space) to drop the sliding block. Overhang gets trimmed!");
  const s = state.current;
  const height = s.stack.length - 1;
  const score = stackerScore(height, s.perfects);

  const setPausedBoth = (v: boolean) => { pausedRef.current = v; setPaused(v); };

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speedFactor = reduced ? 0.55 : 1;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(50, now - last) / 1000;
      last = now;
      const st = state.current;
      if (!pausedRef.current && !st.over && !document.hidden) {
        const m = st.moving;
        m.x += m.dir * stackerSpeed(st.stack.length - 1) * speedFactor * dt;
        if (m.x <= 0) { m.x = 0; m.dir = 1; }
        if (m.x >= STACKER_FIELD - m.width) { m.x = STACKER_FIELD - m.width; m.dir = -1; }
        if (movingEl.current) movingEl.current.style.left = `${m.x}%`;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const onVis = () => { if (document.hidden && !state.current.over) setPausedBoth(true); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  const drop = () => {
    const st = state.current;
    if (st.over || pausedRef.current) return;
    const prev = st.stack[st.stack.length - 1];
    const res = stackerDrop(prev, st.moving);
    if (!res.placed) {
      st.over = true;
      const final = stackerScore(st.stack.length - 1, st.perfects);
      setMsg(`Missed the tower! Height ${st.stack.length - 1}, ${st.perfects} perfects. Score ${final}.`);
      onScore(final);
      if (!overRef.current) { overRef.current = true; onOver(final); }
      setTick((t) => t + 1);
      return;
    }
    st.stack.push(res.placed);
    if (res.perfect) st.perfects += 1;
    const nextWidth = res.perfect ? stackerGrow(res.placed.width) : res.placed.width;
    const fromLeft = st.stack.length % 2 === 0;
    st.moving = { x: fromLeft ? 0 : STACKER_FIELD - nextWidth, width: nextWidth, dir: fromLeft ? 1 : -1 };
    if (movingEl.current) movingEl.current.style.left = `${st.moving.x}%`;
    const now = stackerScore(st.stack.length - 1, st.perfects);
    onScore(now);
    setMsg(res.perfect ? "Perfect drop! +25 and the block regrows a little ✨"
      : res.trimmed > 0 ? `Trimmed ${res.trimmed.toFixed(0)} units of overhang. Keep stacking!`
      : "Clean landing. Keep stacking!");
    setTick((t) => t + 1);
  };
  const dropRef = useRef(drop);
  dropRef.current = drop;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement)?.closest?.("button,input,textarea")) return;
      if (e.code === "Space" || e.code === "ArrowDown" || e.code === "Enter") {
        e.preventDefault();
        dropRef.current();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const restart = () => {
    state.current = stackerFresh();
    overRef.current = false;
    setPausedBoth(false);
    if (movingEl.current) movingEl.current.style.left = "0%";
    setMsg("Tap the tower (or press Space) to drop the sliding block. Overhang gets trimmed!");
    setTick((t) => t + 1);
  };

  const offset = Math.max(0, (s.stack.length + 1) * BLOCK_H - VIEW_H);
  const blockStyle = (b: StackBlock, level: number): React.CSSProperties => ({
    left: `${b.x}%`,
    width: `${b.width}%`,
    bottom: level * BLOCK_H - offset,
    height: BLOCK_H - 2,
    background: level === 0
      ? "linear-gradient(180deg,#52525b,#27272a)"
      : `linear-gradient(180deg,hsl(${(210 + level * 14) % 360} 85% 62%),hsl(${(210 + level * 14) % 360} 85% 42%))`,
  });

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🏗️ Height {height}</span><span>✨ Perfects {s.perfects}</span><span>⭐ {score}</span>
        {!s.over && (
          <button className={ghost} onClick={() => setPausedBoth(!paused)}>{paused ? "Resume" : "Pause"}</button>
        )}
        <button className={ghost} onClick={restart}>Restart</button>
      </div>
      <div
        className="relative w-full max-w-[420px] touch-none select-none overflow-hidden rounded-2xl bg-gradient-to-b from-indigo-950 via-[#0b0b1e] to-black ring-1 ring-white/15"
        style={{ height: VIEW_H }}
        onPointerDown={(e) => { e.preventDefault(); drop(); }}
        role="button" aria-label="Drop the sliding block" tabIndex={0}
      >
        {s.stack.map((b, i) => (
          <div key={i} className="absolute rounded-md shadow-lg motion-safe:transition-[bottom] motion-safe:duration-300" style={blockStyle(b, i)} />
        ))}
        {!s.over && (
          <div ref={movingEl} className="absolute rounded-md shadow-[0_0_18px_rgba(255,255,255,.35)] ring-2 ring-white/70 motion-safe:transition-[bottom] motion-safe:duration-300"
            style={{ ...blockStyle(s.moving, s.stack.length), left: `${s.moving.x}%` }} />
        )}
        {paused && !s.over && (
          <div className="absolute inset-0 grid place-items-center bg-black/60 text-lg font-black">⏸ Paused</div>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        {!s.over
          ? <button className={btn} onClick={drop} disabled={paused}>Drop block</button>
          : <button className={btn} onClick={restart}>Play again</button>}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75" aria-live="polite">{msg}</p>
    </div>
  );
}

// ── Flow Connect ────────────────────────────────────────────────────────────
const FLOW_COLORS = [
  { name: "red", hex: "#f43f5e" }, { name: "blue", hex: "#38bdf8" },
  { name: "green", hex: "#34d399" }, { name: "amber", hex: "#fbbf24" },
  { name: "violet", hex: "#a78bfa" }, { name: "pink", hex: "#f472b6" },
  { name: "teal", hex: "#2dd4bf" },
];

export function FlowLinkGame({ onOver, onScore }: GameProps) {
  const [levelIdx, setLevelIdx] = useState(0);
  const [paths, setPaths] = useState<FlowPaths>(() => flowStart(FLOW_LEVELS[0]));
  const [history, setHistory] = useState<FlowPaths[]>([]);
  const [moves, setMoves] = useState(0);
  const [total, setTotal] = useState(0);
  const [cleared, setCleared] = useState(false);
  const [done, setDone] = useState(false);
  const [msg, setMsg] = useState("Drag from a dot to its twin. Fill every cell to clear the level.");
  const active = useRef<number | null>(null);
  const dragging = useRef(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const overRef = useRef(false);
  const level = FLOW_LEVELS[levelIdx];

  const loadLevel = (idx: number) => {
    setLevelIdx(idx);
    setPaths(flowStart(FLOW_LEVELS[idx]));
    setHistory([]); setMoves(0); setCleared(false);
    active.current = null; dragging.current = false;
    setMsg("Drag from a dot to its twin. Fill every cell to clear the level.");
  };
  const restartAll = () => {
    overRef.current = false;
    setTotal(0); setDone(false);
    loadLevel(0);
  };

  const checkWin = (next: FlowPaths, strokeCount: number) => {
    if (!flowIsWin(level, next)) return;
    const gained = flowScore(level, strokeCount);
    const newTotal = total + gained;
    setTotal(newTotal); setCleared(true); onScore(newTotal);
    active.current = null; dragging.current = false;
    if (levelIdx + 1 >= FLOW_LEVELS.length) {
      setDone(true);
      setMsg(`All ${FLOW_LEVELS.length} levels connected! +${gained}. Final score ${newTotal} 🎉`);
      if (!overRef.current) { overRef.current = true; onOver(newTotal); }
    } else {
      setMsg(`Level cleared! +${gained} points.`);
    }
  };

  const beginAt = (cell: number) => {
    if (cleared || done || cell < 0) return;
    let color = flowEndpointColor(level, cell);
    if (color < 0) color = flowCellColor(paths, cell);
    if (color < 0) return;
    const next = flowBegin(level, paths, color, cell);
    if (!next) return;
    setHistory((h) => [...h, paths]);
    setPaths(next);
    active.current = color;
    setMoves((m) => m + 1);
  };

  const extendTo = (cell: number, current: FlowPaths): FlowPaths => {
    // Walk cell-by-cell toward the target so fast drags don't skip squares.
    let cur = current;
    for (let guard = 0; guard < level.size * 2; guard++) {
      const color = active.current;
      if (color === null) break;
      const path = cur[color];
      if (!path.length) break;
      const head = path[path.length - 1];
      if (head === cell) break;
      const hr = Math.floor(head / level.size), hc = head % level.size;
      const tr = Math.floor(cell / level.size), tc = cell % level.size;
      const step = Math.abs(tr - hr) >= Math.abs(tc - hc) && tr !== hr
        ? head + Math.sign(tr - hr) * level.size
        : head + Math.sign(tc - hc);
      const next = flowExtend(level, cur, color, step);
      if (!next) break;
      cur = next;
    }
    return cur;
  };

  const cellFromEvent = (e: React.PointerEvent): number => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return -1;
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * level.size);
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * level.size);
    if (row < 0 || row >= level.size || col < 0 || col >= level.size) return -1;
    return row * level.size + col;
  };

  const tapCell = (cell: number) => {
    // Keyboard path: Enter on a dot starts it, Enter on a neighbour extends.
    if (cleared || done) return;
    if (active.current !== null) {
      const next = extendTo(cell, paths);
      if (next !== paths) { setPaths(next); checkWin(next, moves); return; }
    }
    beginAt(cell);
  };

  const undo = () => {
    if (!history.length || cleared) return;
    setPaths(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    active.current = null;
  };
  const clear = () => {
    if (cleared) return;
    setHistory((h) => [...h, paths]);
    setPaths(flowStart(level));
    active.current = null;
  };

  const covered = flowCovered(paths);
  const connected = level.pairs.filter((_, i) => flowConnected(level, paths, i)).length;

  return (
    <div className={shell}>
      <div className={hud}>
        <span>Level {levelIdx + 1}/{FLOW_LEVELS.length} · {level.name} ({level.size}×{level.size})</span>
        <span>🔗 {connected}/{level.pairs.length}</span>
        <span>Cells {covered}/{level.size * level.size}</span>
        <span>Moves {moves}</span><span>⭐ {total}</span>
      </div>
      <div className="mb-3 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Choose level">
        {FLOW_LEVELS.map((l, i) => (
          <button key={l.name} disabled={done} onClick={() => loadLevel(i)}
            aria-pressed={i === levelIdx}
            className={`rounded-full px-3 py-1 text-xs font-bold active:opacity-80 disabled:opacity-40 ${i === levelIdx ? "bg-accent text-white" : "bg-white/10 text-white/75"}`}>
            {i + 1} · {l.size}×{l.size}
          </button>
        ))}
      </div>
      <div ref={gridRef}
        className="grid w-full max-w-[min(92vw,420px)] touch-none select-none gap-1 rounded-2xl bg-white/[.04] p-1.5 ring-1 ring-white/10"
        style={{ gridTemplateColumns: `repeat(${level.size},1fr)` }}
        role="grid" aria-label={`Flow Connect level ${levelIdx + 1}`}
        onPointerDown={(e) => { e.preventDefault(); dragging.current = true; beginAt(cellFromEvent(e)); }}
        onPointerMove={(e) => {
          if (!dragging.current || active.current === null || cleared) return;
          const cell = cellFromEvent(e);
          if (cell < 0) return;
          const next = extendTo(cell, paths);
          if (next !== paths) { setPaths(next); checkWin(next, moves); }
        }}
        onPointerUp={() => { dragging.current = false; active.current = null; }}
        onPointerCancel={() => { dragging.current = false; active.current = null; }}
      >
        {Array.from({ length: level.size * level.size }, (_, cell) => {
          const endpoint = flowEndpointColor(level, cell);
          const owner = flowCellColor(paths, cell);
          const color = endpoint >= 0 ? endpoint : owner;
          const hex = color >= 0 ? FLOW_COLORS[color % FLOW_COLORS.length].hex : null;
          const isHead = owner >= 0 && paths[owner][paths[owner].length - 1] === cell;
          return (
            <button key={cell} onClick={(e) => { if (e.detail === 0) tapCell(cell); }}
              aria-label={`Row ${Math.floor(cell / level.size) + 1} column ${(cell % level.size) + 1}${
                endpoint >= 0 ? ` ${FLOW_COLORS[endpoint].name} dot` : owner >= 0 ? ` ${FLOW_COLORS[owner].name} path` : " empty"}`}
              className="grid aspect-square place-items-center rounded-lg"
              style={{ background: hex && owner >= 0 ? `${hex}55` : "rgba(255,255,255,.05)", boxShadow: isHead && !cleared ? `inset 0 0 0 2px ${hex}` : undefined }}>
              {endpoint >= 0 && (
                <span className="size-[62%] rounded-full shadow-lg" style={{ background: hex!, boxShadow: `0 0 14px ${hex}88` }} />
              )}
              {endpoint < 0 && owner >= 0 && (
                <span className="size-[38%] rounded-full" style={{ background: hex! }} />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button className={ghost} onClick={undo} disabled={!history.length || cleared}>Undo</button>
        <button className={ghost} onClick={clear} disabled={cleared}>Clear</button>
        {cleared && !done && <button className={btn} onClick={() => loadLevel(levelIdx + 1)}>Next level</button>}
        {done && <button className={btn} onClick={restartAll}>Play again</button>}
      </div>
      <p className="mt-3 max-w-md text-center text-sm text-white/75" aria-live="polite">{msg}</p>
    </div>
  );
}
