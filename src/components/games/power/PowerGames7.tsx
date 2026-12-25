"use client";

/**
 * PowerGames7 — the 1.93.0 deep-pass games: Lights Out, Peg Solitaire,
 * Color Lines and Dice Poker. Pure rules live in src/lib/mega193.ts
 * (unit-tested); these are the playable shells — complete loops,
 * keyboard + touch, local bests via the hub like every other game.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { localBest, saveLocalBest, type GameId } from "@/lib/games";
import type { GameProps } from "../common";
import {
  lightsOutNew, lightsOutPress, lightsOutWon, lightsOutScore,
  pegStart, pegMoves, pegApply, pegCount, pegScore, type PegMove, type PegCell,
  linesNewGame, linesPath, linesClears, linesSpawn, linesClearScore,
  DICE_CATEGORIES, diceCategoryScore, diceTotal, diceRollAll,
} from "@/lib/mega193";

const shell = "mx-auto w-full max-w-md rounded-3xl border border-white/10 bg-black/30 p-4 text-white";
const btn = "rounded-full bg-white px-4 py-2 text-sm font-bold text-black active:scale-95";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white active:scale-95";
const hud = "flex items-center justify-between gap-2 text-sm text-white/70";

function useFinish(id: GameId, onOver: GameProps["onOver"], onScore: GameProps["onScore"]) {
  const doneRef = useRef(false);
  const finish = useCallback(
    (score: number, won: boolean) => {
      if (doneRef.current) return;
      doneRef.current = true;
      saveLocalBest(id, score);
      onScore(score);
      onOver(score);
      void won;
    },
    [id, onOver, onScore],
  );
  // 1.94.0 bug fix: the in-place Restart / New game buttons reset the
  // board but never re-armed this guard, so a second game in the same
  // mount could never be scored. Restart handlers call reset() too.
  const reset = useCallback(() => {
    doneRef.current = false;
  }, []);
  return { finish, reset };
}

/* ── Lights Out ─────────────────────────────────────────────────────── */

export function LightsOutGame({ onOver, onScore }: GameProps) {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [board, setBoard] = useState<boolean[]>(() => lightsOutNew(seed, 5));
  const [moves, setMoves] = useState(0);
  const { finish, reset } = useFinish("lightsout", onOver, onScore);
  const best = localBest("lightsout");

  const press = (i: number) => {
    if (lightsOutWon(board)) return;
    const next = lightsOutPress(board, i, 5);
    const m = moves + 1;
    setBoard(next);
    setMoves(m);
    if (lightsOutWon(next)) finish(lightsOutScore(m, 5), true);
  };
  const restart = () => {
    const s = Math.floor(Math.random() * 1e9);
    setSeed(s);
    setBoard(lightsOutNew(s, 5));
    setMoves(0);
    reset();
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>💡 Lights Out</span>
        <span>Moves {moves}</span>
        <span>Best {best || "—"}</span>
      </div>
      <p className="mt-1 text-xs text-white/50">Tap a light — it flips itself and its neighbours. Turn them all off.</p>
      <div className="mx-auto mt-3 grid w-fit grid-cols-5 gap-1.5" role="grid" aria-label="Lights Out board">
        {board.map((on, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Light ${i + 1} ${on ? "on" : "off"}`}
            onClick={() => press(i)}
            className={`h-12 w-12 rounded-xl text-xl transition active:scale-90 ${on ? "bg-amber-300 shadow-[0_0_18px_rgba(252,211,77,.55)]" : "bg-white/10"}`}
          >
            {on ? "💡" : "·"}
          </button>
        ))}
      </div>
      {lightsOutWon(board) && <p className="mt-3 text-center font-bold text-emerald-300">All dark in {moves} moves! 🎉</p>}
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className={ghost} onClick={restart}>New board</button>
      </div>
    </div>
  );
}

/* ── Peg Solitaire ──────────────────────────────────────────────────── */

export function PegSolitaireGame({ onOver, onScore }: GameProps) {
  const [board, setBoard] = useState<PegCell[]>(() => pegStart());
  const [history, setHistory] = useState<PegCell[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const { finish, reset } = useFinish("pegsolo", onOver, onScore);
  const best = localBest("pegsolo");
  const moves = useMemo(() => pegMoves(board), [board]);
  const targets = useMemo(() => (selected == null ? [] : moves.filter((m) => m.from === selected)), [moves, selected]);
  const over = moves.length === 0;
  const pegs = pegCount(board);

  const tap = (i: number) => {
    if (over) return;
    const jump = targets.find((m) => m.to === i);
    if (jump) {
      setHistory((h) => [...h, board]);
      setBoard(pegApply(board, jump));
      setSelected(null);
      return;
    }
    if (board[i] === 1) setSelected(i);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setBoard(prev);
    setSelected(null);
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🪵 Peg Solitaire</span>
        <span>Pegs {pegs}</span>
        <span>Best {best || "—"}</span>
      </div>
      <p className="mt-1 text-xs text-white/50">Jump a peg over its neighbour into an empty hole. Finish with as few pegs as possible — one in the centre is perfect.</p>
      <div className="mx-auto mt-3 grid w-fit grid-cols-7 gap-1" role="grid" aria-label="Peg solitaire board">
        {board.map((cell, i) => {
          if (cell === -1) return <span key={i} className="h-10 w-10" />;
          const isTarget = targets.some((m: PegMove) => m.to === i);
          return (
            <button
              key={i}
              type="button"
              aria-label={cell === 1 ? "Peg" : isTarget ? "Jump here" : "Empty hole"}
              onClick={() => tap(i)}
              className={`h-10 w-10 rounded-full text-lg transition active:scale-90 ${
                cell === 1
                  ? selected === i
                    ? "bg-amber-300 ring-2 ring-white"
                    : "bg-amber-500/80"
                  : isTarget
                    ? "bg-emerald-400/70 ring-2 ring-emerald-200"
                    : "bg-white/10"
              }`}
            >
              {cell === 1 ? "🟤" : isTarget ? "＋" : "·"}
            </button>
          );
        })}
      </div>
      {over && (
        <div className="mt-3 text-center">
          <p className="font-bold text-emerald-300">{pegs === 1 ? "Perfect — one peg left! 🏆" : `No moves left — ${pegs} pegs remain.`}</p>
          <button type="button" className={`${btn} mt-2`} onClick={() => finish(pegScore(board), pegs <= 2)}>Score it</button>
        </div>
      )}
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className={ghost} onClick={undo} disabled={!history.length}>Undo</button>
        <button type="button" className={ghost} onClick={() => { setBoard(pegStart()); setHistory([]); setSelected(null); reset(); }}>Restart</button>
      </div>
    </div>
  );
}

/* ── Color Lines ────────────────────────────────────────────────────── */

const LINE_COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#38bdf8", "#a78bfa", "#f472b6"];

export function ColorLinesGame({ onOver, onScore }: GameProps) {
  const [game, setGame] = useState(() => linesNewGame(Math.floor(Math.random() * 1e9)));
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const { finish, reset } = useFinish("colorlines", onOver, onScore);
  const best = localBest("colorlines");
  const board = game.board;
  const full = board.every((c) => c != null);

  const tap = (i: number) => {
    if (full) return;
    if (board[i] != null) {
      setSelected(i);
      return;
    }
    if (selected == null) return;
    if (!linesPath(board, selected, i)) return; // no route — keep the selection
    let next = board.slice();
    next[i] = next[selected]!;
    next[selected] = null;
    setSelected(null);
    let gained = 0;
    const clears = linesClears(next);
    if (clears.length) {
      gained = linesClearScore(clears.length);
      for (const c of clears) next[c] = null;
    } else {
      const spawned = linesSpawn(next, Math.random, game.next.length, game.next);
      next = spawned.board;
      const after = linesClears(next);
      if (after.length) {
        gained = linesClearScore(after.length);
        for (const c of after) next[c] = null;
      }
      setGame({ board: next, next: spawned.next });
      setScore((s) => s + gained);
      return;
    }
    setGame({ board: next, next: game.next });
    setScore((s) => s + gained);
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🔴 Color Lines</span>
        <span>Score {score}</span>
        <span>Best {best || "—"}</span>
      </div>
      <div className="mt-1 flex items-center justify-between text-xs text-white/50">
        <span>Line up 5+ of a colour to clear them. Next:</span>
        <span className="flex gap-1">
          {game.next.map((c, i) => (
            <span key={i} className="inline-block h-3.5 w-3.5 rounded-full" style={{ background: LINE_COLORS[c] }} />
          ))}
        </span>
      </div>
      <div className="mx-auto mt-3 grid w-fit grid-cols-9 gap-1" role="grid" aria-label="Color Lines board">
        {board.map((c, i) => (
          <button
            key={i}
            type="button"
            aria-label={c != null ? "Ball" : "Empty cell"}
            onClick={() => tap(i)}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition active:scale-90 ${selected === i ? "bg-white/25 ring-2 ring-white" : "bg-white/8"}`}
          >
            {c != null && <span className="inline-block h-5 w-5 rounded-full shadow" style={{ background: LINE_COLORS[c] }} />}
          </button>
        ))}
      </div>
      {full && (
        <div className="mt-3 text-center">
          <p className="font-bold text-emerald-300">Board full — final score {score}.</p>
          <button type="button" className={`${btn} mt-2`} onClick={() => finish(score, score >= 200)}>Score it</button>
        </div>
      )}
      <div className="mt-3 flex justify-center">
        <button type="button" className={ghost} onClick={() => { setGame(linesNewGame(Math.floor(Math.random() * 1e9))); setSelected(null); setScore(0); reset(); }}>New game</button>
      </div>
    </div>
  );
}

/* ── Dice Poker ─────────────────────────────────────────────────────── */

const PIPS: Record<number, string> = { 1: "⚀", 2: "⚁", 3: "⚂", 4: "⚃", 5: "⚄", 6: "⚅" };

export function DicePokerGame({ onOver, onScore }: GameProps) {
  const [dice, setDice] = useState<number[]>(() => diceRollAll(Math.random));
  const [held, setHeld] = useState<boolean[]>([false, false, false, false, false]);
  const [rollsLeft, setRollsLeft] = useState(2);
  const [card, setCard] = useState<Record<string, number | null>>({});
  const [started, setStarted] = useState(false);
  const { finish } = useFinish("dicey", onOver, onScore);
  const best = localBest("dicey");
  const totals = diceTotal(card);
  const roundsDone = Object.keys(card).length;
  const done = roundsDone >= DICE_CATEGORIES.length;

  const roll = () => {
    if (done) return;
    if (!started) {
      setStarted(true);
      setDice(diceRollAll(Math.random));
      setRollsLeft(2);
      return;
    }
    if (rollsLeft <= 0) return;
    setDice((d) => d.map((v, i) => (held[i] ? v : 1 + Math.floor(Math.random() * 6))));
    setRollsLeft((r) => r - 1);
  };
  const scoreIn = (id: string) => {
    if (!started || done || card[id] !== undefined) return;
    setCard((c) => ({ ...c, [id]: diceCategoryScore(id, dice) }));
    setHeld([false, false, false, false, false]);
    setRollsLeft(2);
    setStarted(false);
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🎲 Dice Poker</span>
        <span>Round {Math.min(roundsDone + 1, 13)}/13</span>
        <span>Best {best || "—"}</span>
      </div>
      <div className="mt-3 flex justify-center gap-2">
        {dice.map((v, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Die ${v}${held[i] ? ", held" : ""}`}
            disabled={!started || rollsLeft <= 0}
            onClick={() => setHeld((h) => h.map((x, j) => (j === i ? !x : x)))}
            className={`text-5xl leading-none transition active:scale-90 ${held[i] ? "rounded-xl bg-amber-300/30 ring-2 ring-amber-200" : "opacity-90"}`}
          >
            {PIPS[v]}
          </button>
        ))}
      </div>
      <p className="mt-1 text-center text-xs text-white/50">{started ? "Tap dice to hold them, then re-roll or score." : "Roll to start the round."}</p>
      <div className="mt-2 flex justify-center">
        <button type="button" className={btn} onClick={roll} disabled={done || (started && rollsLeft <= 0)}>
          {!started ? "🎲 Roll" : `🎲 Re-roll (${rollsLeft} left)`}
        </button>
      </div>
      <div className="mt-3 space-y-1">
        {DICE_CATEGORIES.map((cat) => {
          const scored = card[cat.id];
          const preview = started && scored === undefined ? diceCategoryScore(cat.id, dice) : null;
          return (
            <button
              key={cat.id}
              type="button"
              disabled={scored !== undefined || !started || done}
              onClick={() => scoreIn(cat.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-sm transition ${scored !== undefined ? "bg-white/5 text-white/40" : "bg-white/10 hover:bg-white/15 active:scale-[.99]"}`}
            >
              <span>{cat.name} <span className="text-white/40">· {cat.hint}</span></span>
              <span className="font-bold">{scored !== undefined ? scored : preview != null ? <span className="text-white/50">+{preview}</span> : "—"}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2 text-sm">
        <span>Upper {totals.upper}{totals.bonus ? ` (+${totals.bonus} bonus)` : " · bonus at 63"}</span>
        <span className="font-bold">Total {totals.total}</span>
      </div>
      {done && (
        <div className="mt-3 text-center">
          <p className="font-bold text-emerald-300">Final score {totals.total}! 🎉</p>
          <button type="button" className={`${btn} mt-2`} onClick={() => finish(totals.total, totals.total >= 200)}>Score it</button>
        </div>
      )}
    </div>
  );
}
