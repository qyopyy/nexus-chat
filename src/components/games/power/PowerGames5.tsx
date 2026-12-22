"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type GameProps } from "../common";
import {
  FLOOD_COLORS, FLOOD_MOVES, FLOOD_SIZE, dailyWord, floodBoard, floodScore, floodStep, floodWon,
  letterStates, markGuess, picrossComplete, picrossPuzzle, picrossScore, typePassage, typeRushScore,
  typeStats, validWordGuess, wordGridScore, type Mark,
} from "@/lib/powerGames5";

const shell = "flex size-full flex-col items-center overflow-y-auto bg-[#07070d] p-4 text-white";
const btn = "rounded-full bg-accent px-5 py-2.5 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold active:opacity-80 disabled:opacity-40";
const hud = "mb-3 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold";

// ── Word Grid ─────────────────────────────────────────────────────────────
const KB = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const MARK_BG: Record<Mark, string> = { hit: "bg-[#23a55a]", near: "bg-[#b45309]", miss: "bg-white/15" };

export function WordGridGame({ onOver, onScore }: GameProps) {
  const daily = useMemo(() => dailyWord(), []);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [current, setCurrent] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState(0);
  const won = guesses.includes(daily.word);
  const over = done || won || guesses.length >= 6;

  useEffect(() => {
    if (over) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [over]);

  const states = useMemo(() => letterStates(daily.word, guesses), [daily.word, guesses]);

  const submit = useCallback(() => {
    if (over) return;
    if (!validWordGuess(current)) {
      setShake((s) => s + 1);
      return;
    }
    const next = [...guesses, current];
    setGuesses(next);
    setCurrent("");
    if (current === daily.word || next.length >= 6) {
      const score = wordGridScore(current === daily.word, next.length, seconds);
      setDone(true);
      if (current === daily.word) onScore(score);
      onOver(score);
    }
  }, [current, guesses, daily.word, over, seconds, onOver, onScore]);

  const press = (k: string) => {
    if (over) return;
    if (k === "⌫") setCurrent((c) => c.slice(0, -1));
    else if (k === "⏎") submit();
    else if (current.length < 5) setCurrent((c) => c + k);
  };

  const rows = [...guesses, ...(over ? [] : [current]), ...Array(6).fill("")].slice(0, 6);
  return (
    <div className={shell}>
      <div className={hud}>
        <span>📅 Today's word</span><span>⏱ {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        <span>{guesses.length}/6 guesses</span>
      </div>
      <div className="grid gap-1.5" role="grid" aria-label="Word Grid board">
        {rows.map((row, y) => {
          const marks = y < guesses.length ? markGuess(daily.word, row) : null;
          return (
            <div key={`${y}-${y === guesses.length ? shake : 0}`} className={`flex gap-1.5 ${y === guesses.length && shake ? "animate-[shake_.3s]" : ""}`}>
              {Array.from({ length: 5 }, (_, x) => {
                const ch = row[x] ?? "";
                const m = marks?.[x];
                return (
                  <div key={x} className={`grid size-11 place-items-center rounded-lg text-lg font-black uppercase sm:size-12 ${m ? `${MARK_BG[m]} text-white` : ch ? "bg-white/20" : "bg-white/8 ring-1 ring-white/15"}`}>
                    {ch}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {over && (
        <p className="mt-4 text-center font-bold">
          {won ? "🎉 You got it!" : `The word was ${daily.word.toUpperCase()}`} — same word for everyone today.
        </p>
      )}
      <div className="mt-4 grid gap-1.5" aria-label="Keyboard">
        {KB.map((row) => (
          <div key={row} className="flex justify-center gap-1.5">
            {row === "zxcvbnm" && <button className="h-12 rounded-lg bg-white/15 px-3 font-black" onClick={() => press("⏎")} aria-label="Enter">⏎</button>}
            {row.split("").map((ch) => (
              <button
                key={ch}
                onClick={() => press(ch)}
                className={`h-12 w-8 rounded-lg font-black uppercase sm:w-9 ${states[ch] ? `${MARK_BG[states[ch]]} text-white` : "bg-white/12"}`}
              >
                {ch}
              </button>
            ))}
            {row === "zxcvbnm" && <button className="h-12 rounded-lg bg-white/15 px-3 font-black" onClick={() => press("⌫")} aria-label="Delete">⌫</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Pixel Logic ───────────────────────────────────────────────────────────
export function PicrossGame({ onOver, onScore }: GameProps) {
  const [index, setIndex] = useState(0);
  const puzzle = useMemo(() => picrossPuzzle(index), [index]);
  const [marks, setMarks] = useState<boolean[][]>(() => puzzle.solution.map((r) => r.map(() => false)));
  const [crossMode, setCrossMode] = useState(false);
  const [crosses, setCrosses] = useState<boolean[][]>(() => puzzle.solution.map((r) => r.map(() => false)));
  const [mistakes, setMistakes] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState(false);

  const start = (i: number) => {
    const p = picrossPuzzle(i);
    setIndex(i);
    setMarks(p.solution.map((r) => r.map(() => false)));
    setCrosses(p.solution.map((r) => r.map(() => false)));
    setMistakes(0); setSeconds(0); setDone(false);
  };
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [done]);

  const tap = (x: number, y: number) => {
    if (done) return;
    if (crossMode) {
      if (marks[y]![x]) return;
      const next = crosses.map((r) => [...r]);
      next[y]![x] = !next[y]![x];
      setCrosses(next);
      return;
    }
    if (marks[y]![x]) return;
    if (!puzzle.solution[y]![x]) {
      const m = mistakes + 1;
      setMistakes(m);
      const next = crosses.map((r) => [...r]);
      next[y]![x] = true;
      setCrosses(next);
      if (m >= 3) { setDone(true); onOver(picrossScore(puzzle.size, seconds, m)); }
      return;
    }
    const next = marks.map((r) => [...r]);
    next[y]![x] = true;
    setMarks(next);
    if (picrossComplete(puzzle.solution, next)) {
      const score = picrossScore(puzzle.size, seconds, mistakes);
      setDone(true); onScore(score); onOver(score);
    }
  };

  const maxRow = Math.max(...puzzle.rowClues.map((c) => c.length));
  const maxCol = Math.max(...puzzle.colClues.map((c) => c.length));
  const cell = puzzle.size > 6 ? "size-7 text-[10px]" : "size-9 text-xs";
  return (
    <div className={shell}>
      <div className={hud}>
        <span>🖼️ {puzzle.name}</span><span>❌ {mistakes}/3</span><span>⏱ {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        <button className={crossMode ? btn : ghost} onClick={() => setCrossMode((v) => !v)}>{crossMode ? "✕ Marking" : "✏️ Fill"}</button>
        <button className={ghost} onClick={() => start((index + 1) % 5)}>Next picture</button>
      </div>
      <div className="overflow-auto rounded-xl bg-white/5 p-3">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${maxRow}, 1.75rem) repeat(${puzzle.size}, 1fr)` }}>
          {Array.from({ length: maxCol }, (_, r) => (
            <div key={`ch-${r}`} className="contents">
              <div style={{ gridColumn: `span ${maxRow}` }} />
              {puzzle.colClues.map((clue, x) => (
                <div key={x} className={`${cell} grid place-items-center font-bold text-white/70`}>
                  {clue[clue.length - maxCol + r] ?? ""}
                </div>
              ))}
            </div>
          ))}
          {puzzle.solution.map((row, y) => (
            <div key={y} className="contents">
              {Array.from({ length: maxRow }, (_, i) => (
                <div key={i} className="grid w-7 place-items-center text-xs font-bold text-white/70">
                  {puzzle.rowClues[y]![i - (maxRow - puzzle.rowClues[y]!.length)] ?? ""}
                </div>
              ))}
              {row.map((_, x) => (
                <button
                  key={x}
                  onClick={() => tap(x, y)}
                  aria-label={`Cell ${x + 1},${y + 1}`}
                  className={`${cell} border border-white/15 ${marks[y]![x] ? "bg-accent" : crosses[y]![x] ? "bg-white/8 text-white/50" : "bg-white/12 hover:bg-white/20"}`}
                >
                  {crosses[y]![x] && !marks[y]![x] ? "✕" : ""}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      {done && <p className="mt-3 font-bold">{picrossComplete(puzzle.solution, marks) ? `🎉 ${puzzle.name} revealed!` : "Three mistakes — picture locked. Try Next picture."}</p>}
      <p className="mt-2 max-w-sm text-center text-xs text-white/60">Numbers say how many filled cells run together in that row or column. Fill every picture cell — wrong fills cost a mistake.</p>
    </div>
  );
}

// ── Color Flood ───────────────────────────────────────────────────────────
const FLOOD_BG = ["bg-[#ef4444]", "bg-[#22c55e]", "bg-[#3b82f6]", "bg-[#eab308]", "bg-[#a855f7]"];
const FLOOD_NAME = ["Red", "Green", "Blue", "Yellow", "Purple"];

export function ColorFloodGame({ onOver, onScore }: GameProps) {
  const [seed, setSeed] = useState(() => Date.now() % 100000);
  const [board, setBoard] = useState(() => floodBoard(seed));
  const [moves, setMoves] = useState(0);
  const [done, setDone] = useState(false);

  const start = () => {
    const s = Date.now() % 100000;
    setSeed(s); setBoard(floodBoard(s)); setMoves(0); setDone(false);
  };
  const pick = (color: number) => {
    if (done || board[0] === color) return;
    const next = floodStep(board, FLOOD_SIZE, color);
    const used = moves + 1;
    setBoard(next); setMoves(used);
    if (floodWon(next) || used >= FLOOD_MOVES) {
      const score = floodScore(floodWon(next), used);
      setDone(true);
      if (floodWon(next)) onScore(score);
      onOver(score);
    }
  };
  return (
    <div className={shell}>
      <div className={hud}>
        <span>🌊 Moves {moves}/{FLOOD_MOVES}</span>
        <button className={ghost} onClick={start}>New board</button>
      </div>
      <div className="grid w-full max-w-[min(92vw,400px)] grid-cols-10 overflow-hidden rounded-xl ring-1 ring-white/20" role="grid" aria-label="Color Flood board">
        {board.map((c, i) => <div key={i} className={`aspect-square ${FLOOD_BG[c]}`} />)}
      </div>
      <div className="mt-4 flex gap-2">
        {Array.from({ length: FLOOD_COLORS }, (_, c) => (
          <button key={c} onClick={() => pick(c)} aria-label={`Flood ${FLOOD_NAME[c]}`} className={`size-12 rounded-full ring-2 ${FLOOD_BG[c]} ${board[0] === c ? "ring-white" : "ring-transparent"}`} />
        ))}
      </div>
      {done && <p className="mt-3 font-bold">{floodWon(board) ? `🎉 Flooded in ${moves} moves!` : "Out of moves — the board wins this time."}</p>}
      <p className="mt-2 max-w-sm text-center text-xs text-white/60">Start from the top-left corner: each tap floods the connected region with that colour. Fill the whole board in {FLOOD_MOVES} moves. (seed {seed})</p>
    </div>
  );
}

// ── Type Rush ─────────────────────────────────────────────────────────────
export function TypeRushGame({ onOver, onScore }: GameProps) {
  const [seed, setSeed] = useState(() => Date.now() % 100000);
  const passage = useMemo(() => typePassage(seed), [seed]);
  const [typed, setTyped] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const stats = typeStats(passage, typed, seconds);

  useEffect(() => {
    if (!startedAt || done) return;
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => clearInterval(t);
  }, [startedAt, done]);

  const start = () => {
    setSeed(Date.now() % 100000); setTyped(""); setStartedAt(null); setSeconds(0); setDone(false);
    setTimeout(() => inputRef.current?.focus(), 30);
  };
  const onType = (v: string) => {
    if (done) return;
    if (!startedAt) setStartedAt(Date.now());
    const next = v.slice(0, passage.length);
    setTyped(next);
    const s = typeStats(passage, next, startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0);
    if (s.done) {
      const score = typeRushScore(s);
      setDone(true); onScore(score); onOver(score);
    }
  };
  return (
    <div className={shell} onClick={() => inputRef.current?.focus()}>
      <div className={hud}>
        <span>⌨️ {stats.wpm} WPM</span><span>🎯 {stats.accuracy}%</span><span>⏱ {seconds}s</span>
        <button className={ghost} onClick={(e) => { e.stopPropagation(); start(); }}>New passage</button>
      </div>
      <p className="max-w-lg text-center font-mono text-xl leading-relaxed sm:text-2xl" aria-label="Passage to type">
        {passage.split("").map((ch, i) => (
          <span key={i} className={i < typed.length ? (typed[i] === ch ? "text-[#23a55a]" : "bg-[#ef4444]/40 text-white") : i === typed.length ? "bg-white/25" : "text-white/45"}>
            {ch}
          </span>
        ))}
      </p>
      <input
        ref={inputRef}
        value={typed}
        onChange={(e) => onType(e.target.value)}
        className="mt-5 w-full max-w-lg rounded-xl bg-white/10 px-4 py-3 font-mono text-white outline-none ring-1 ring-white/20 placeholder:text-white/40"
        placeholder="Tap here and start typing…"
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        aria-label="Type the passage"
      />
      {done && <p className="mt-4 font-bold">🏁 {stats.wpm} WPM at {stats.accuracy}% accuracy!</p>}
    </div>
  );
}
