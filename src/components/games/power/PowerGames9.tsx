"use client";

/**
 * PowerGames9 — the 1.98.0 games: Blackjack, Word Ladder, Word Search
 * and Mini Crossword. Pure rules live in src/lib/mega198.ts
 * (unit-tested); these are the playable shells — complete loops,
 * touch + keyboard where it fits, local bests via the hub like every
 * other game.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { localBest, saveLocalBest, type GameId } from "@/lib/games";
import type { GameProps } from "../common";
import {
  CW_PUZZLES,
  bjCardLabel,
  bjDealerPlay,
  bjDeck,
  bjIsNatural,
  bjPayout,
  bjSettle,
  bjValue,
  cwCorrectCount,
  cwEntries,
  cwScore,
  ladderIsWord,
  ladderOneStep,
  ladderPuzzle,
  ladderScore,
  wsGenerate,
  wsLineCells,
  wsScore,
  wsSelectionWord,
  type BjCard,
  type LadderPuzzle,
} from "@/lib/mega198";

const shell = "mx-auto w-full max-w-md rounded-3xl border border-white/10 bg-black/30 p-4 text-white";
const btn = "rounded-full bg-white px-4 py-2 text-sm font-bold text-black active:scale-95";
const ghost = "rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white active:scale-95";
const hud = "flex items-center justify-between gap-2 text-sm text-white/70";

function useFinish(id: GameId, onOver: GameProps["onOver"], onScore: GameProps["onScore"]) {
  const doneRef = useRef(false);
  const finish = useCallback(
    (score: number) => {
      if (doneRef.current) return;
      doneRef.current = true;
      saveLocalBest(id, score);
      onScore(score);
      onOver(score);
    },
    [id, onOver, onScore],
  );
  const reset = useCallback(() => {
    doneRef.current = false;
  }, []);
  return { finish, reset };
}

/* ── Blackjack ──────────────────────────────────────────────────────── */

type BjPhase = "bet" | "play" | "dealer" | "done";

export function BlackjackGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("blackjack", onOver, onScore);
  const [bank, setBank] = useState(100);
  const [bet, setBet] = useState(10);
  const [stake, setStake] = useState(0);
  const [deck, setDeck] = useState<BjCard[]>([]);
  const [next, setNext] = useState(0);
  const [player, setPlayer] = useState<BjCard[]>([]);
  const [dealer, setDealer] = useState<BjCard[]>([]);
  const [phase, setPhase] = useState<BjPhase>("bet");
  const [msg, setMsg] = useState("Place your bet and deal.");
  const [peak, setPeak] = useState(100);
  const seedRef = useRef(1);

  const settle = useCallback(
    (p: BjCard[], d: BjCard[], stake: number, b: number) => {
      const result = bjSettle(p, d);
      const back = bjPayout(result, stake);
      const nb = b + back;
      const newPeak = Math.max(peak, nb);
      setBank(nb);
      setPeak(newPeak);
      setMsg(
        result === "blackjack"
          ? `Blackjack! +${back - stake} chips.`
          : result === "win"
            ? `You win +${back - stake} chips.`
            : result === "push"
              ? "Push — bet returned."
              : `Dealer wins. −${stake} chips.`,
      );
      setPhase("done");
      if (nb <= 0) {
        setMsg("Out of chips — run over. Your peak bankroll is your score.");
        finish(newPeak);
      }
    },
    [finish, peak],
  );

  const deal = () => {
    if (phase === "play" || phase === "dealer") return;
    const stakeNow = Math.min(bet, bank);
    if (stakeNow <= 0) return;
    const d = bjDeck((seedRef.current += 7919));
    const p = [d[0]!, d[2]!];
    const dl = [d[1]!, d[3]!];
    setStake(stakeNow);
    setBank((b) => b - stakeNow);
    setDeck(d);
    setNext(4);
    setPlayer(p);
    setDealer(dl);
    if (bjIsNatural(p) || bjIsNatural(dl)) {
      settle(p, dl, stakeNow, bank - stakeNow);
    } else {
      setPhase("play");
      setMsg("Hit or stand?");
    }
  };

  const hit = () => {
    if (phase !== "play") return;
    const p = [...player, deck[next]!];
    setPlayer(p);
    setNext(next + 1);
    if (bjValue(p).total > 21) {
      setMsg(`Bust with ${bjValue(p).total}.`);
      setPhase("done");
      if (bank <= 0) finish(peak);
    } else if (bjValue(p).total === 21) {
      stand(p);
    }
  };

  const stand = (p: BjCard[] = player) => {
    if (phase !== "play" && phase !== "dealer") return;
    setPhase("dealer");
    const res = bjDealerPlay(dealer, deck, next);
    setDealer(res.hand);
    setNext(res.next);
    settle(p, res.hand, stake, bank);
  };

  const cashOut = () => finish(Math.max(peak, bank));

  const newRun = () => {
    reset();
    setBank(100);
    setPeak(100);
    setBet(10);
    setPlayer([]);
    setDealer([]);
    setPhase("bet");
    setMsg("Place your bet and deal.");
  };

  const pv = player.length ? bjValue(player) : null;
  const dv = dealer.length ? bjValue(dealer) : null;
  const showDealer = phase === "dealer" || phase === "done";

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🃏 Blackjack</span>
        <span>Bank {bank} · Best {localBest("blackjack") ?? 0}</span>
      </div>
      <div className="mt-3 rounded-2xl bg-emerald-950/60 p-3 ring-1 ring-emerald-400/20">
        <div className="text-xs font-bold tracking-wide text-emerald-200/70 uppercase">Dealer {showDealer && dv ? `· ${dv.total}` : ""}</div>
        <div className="mt-1 flex min-h-9 flex-wrap gap-1.5">
          {dealer.map((c, i) => (
            <span key={i} className="rounded-lg bg-white px-2 py-1 text-sm font-black text-black">
              {showDealer || i === 0 ? bjCardLabel(c) : "🂠"}
            </span>
          ))}
          {!dealer.length && <span className="text-sm text-white/40">—</span>}
        </div>
        <div className="mt-3 text-xs font-bold tracking-wide text-emerald-200/70 uppercase">You {pv ? `· ${pv.total}${pv.soft && pv.total !== 21 ? " soft" : ""}` : ""}</div>
        <div className="mt-1 flex min-h-9 flex-wrap gap-1.5">
          {player.map((c, i) => (
            <span key={i} className="rounded-lg bg-white px-2 py-1 text-sm font-black text-black">
              {bjCardLabel(c)}
            </span>
          ))}
          {!player.length && <span className="text-sm text-white/40">—</span>}
        </div>
      </div>
      <p className="mt-3 min-h-5 text-sm text-white/85" aria-live="polite">{msg}</p>
      {phase === "bet" || phase === "done" ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="flex gap-1.5" role="group" aria-label="Bet size">
            {[10, 25, 50].map((v) => (
              <button key={v} onClick={() => setBet(v)} className={bet === v ? btn : ghost} disabled={bank < v && phase !== "done"}>
                {v}
              </button>
            ))}
          </div>
          <button className={btn} onClick={deal} disabled={bank <= 0}>
            Deal
          </button>
          {phase === "done" && bank > 0 && (
            <button className={ghost} onClick={cashOut}>
              Cash out ({Math.max(peak, bank)})
            </button>
          )}
          {bank <= 0 && (
            <button className={btn} onClick={newRun}>
              New run
            </button>
          )}
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <button className={btn} onClick={hit} disabled={phase !== "play"}>
            Hit
          </button>
          <button className={ghost} onClick={() => stand()} disabled={phase !== "play"}>
            Stand
          </button>
        </div>
      )}
      <p className="mt-3 text-xs text-white/45">Blackjack pays 3:2 · dealer stands on all 17s · your score is your peak bankroll when you cash out or bust out.</p>
    </div>
  );
}

/* ── Word Ladder ────────────────────────────────────────────────────── */

export function WordLadderGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("wordladder", onOver, onScore);
  const seedRef = useRef(11);
  const [puzzle, setPuzzle] = useState<LadderPuzzle>(() => ladderPuzzle(11, 4));
  const [rungs, setRungs] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [score, setScore] = useState(0);
  const [solved, setSolved] = useState(0);
  const [err, setErr] = useState("");

  const current = rungs.length ? rungs[rungs.length - 1]! : puzzle.start;
  const steps = rungs.length;

  const submit = () => {
    const w = draft.trim().toLowerCase();
    setDraft("");
    if (w.length !== 4) return setErr("Four letters, one rung at a time.");
    if (!ladderIsWord(w)) return setErr(`“${w}” isn't in the word list.`);
    if (!ladderOneStep(current, w)) return setErr("Change exactly one letter from the rung above.");
    setErr("");
    const next = [...rungs, w];
    setRungs(next);
    if (w === puzzle.end) {
      const pts = ladderScore(puzzle.par, next.length);
      setScore((s) => s + pts);
      setSolved((n) => n + 1);
      setErr(`Solved in ${next.length} (par ${puzzle.par}) — +${pts}. Next ladder loading…`);
      setTimeout(() => {
        seedRef.current += 104729;
        setPuzzle(ladderPuzzle(seedRef.current, 4));
        setRungs([]);
        setErr("");
      }, 1200);
    }
  };

  const undo = () => {
    setRungs((r) => r.slice(0, -1));
    setErr("");
  };

  const newRun = () => {
    reset();
    setScore(0);
    setSolved(0);
    setRungs([]);
    seedRef.current += 31;
    setPuzzle(ladderPuzzle(seedRef.current, 4));
    setErr("");
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🪜 Word Ladder</span>
        <span>Score {score} · Best {localBest("wordladder") ?? 0}</span>
      </div>
      <p className="mt-2 text-sm text-white/70">
        Turn <b className="text-white">{puzzle.start.toUpperCase()}</b> into <b className="text-white">{puzzle.end.toUpperCase()}</b>, one letter at a time. Par is {puzzle.par}.
      </p>
      <div className="mt-3 flex flex-col items-center gap-1" aria-label="Ladder">
        {[puzzle.start, ...rungs].map((w, i) => (
          <div key={i} className={`rounded-lg px-3 py-1 font-mono text-lg font-black tracking-[0.3em] ${w === puzzle.end ? "bg-emerald-400 text-black" : "bg-white/10"}`}>
            {w.toUpperCase()}
          </div>
        ))}
        <div className="rounded-lg border border-dashed border-white/25 px-3 py-1 font-mono text-lg font-black tracking-[0.3em] text-white/40">{puzzle.end.toUpperCase()}</div>
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^a-z]/gi, "").slice(0, 4))}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Next word"
          aria-label="Next word"
          className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 font-mono text-base font-bold tracking-[0.2em] uppercase outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:normal-case"
        />
        <button className={btn} onClick={submit}>
          Add rung
        </button>
        <button className={ghost} onClick={undo} disabled={!rungs.length}>
          Undo
        </button>
      </div>
      {err && <p className="mt-2 text-sm text-amber-300" aria-live="polite">{err}</p>}
      <div className="mt-3 flex gap-2">
        <button className={ghost} onClick={() => finish(score)} disabled={score <= 0}>
          Finish &amp; submit ({score})
        </button>
        <button className={ghost} onClick={newRun}>
          Restart
        </button>
      </div>
      <p className="mt-2 text-xs text-white/45">Solved {solved} ladder{solved === 1 ? "" : "s"} this run. Every rung must be a real word; fewer steps than par is impossible — the ladder is BFS-checked.</p>
    </div>
  );
}

/* ── Word Search ────────────────────────────────────────────────────── */

export function WordSearchGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("wordsearch", onOver, onScore);
  const seedRef = useRef(5);
  const [puzzle, setPuzzle] = useState(() => wsGenerate(5));
  const [found, setFound] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const done = found.length >= puzzle.placements.length && puzzle.placements.length > 0;

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [done]);

  useEffect(() => {
    if (done) finish(wsScore(found.length, puzzle.placements.length, seconds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const line = anchor !== null && hover !== null ? wsLineCells(anchor, hover) : anchor !== null ? [anchor] : [];
  const lineSet = useMemo(() => new Set(line), [line]);
  const foundCells = useMemo(() => {
    const s = new Set<number>();
    for (const p of puzzle.placements) if (found.includes(p.word)) for (const c of p.cells) s.add(c);
    return s;
  }, [puzzle, found]);

  const tap = (idx: number) => {
    if (done) return;
    if (anchor === null) {
      setAnchor(idx);
      setHover(idx);
      return;
    }
    const cells = wsLineCells(anchor, idx);
    setAnchor(null);
    setHover(null);
    if (!cells) return;
    const word = wsSelectionWord(puzzle, cells);
    if (word && !found.includes(word)) setFound((f) => [...f, word]);
  };

  const newGame = () => {
    reset();
    seedRef.current += 15485863;
    setPuzzle(wsGenerate(seedRef.current));
    setFound([]);
    setAnchor(null);
    setHover(null);
    setSeconds(0);
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🔍 Word Search</span>
        <span>
          {found.length}/{puzzle.placements.length} · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} · Best {localBest("wordsearch") ?? 0}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-10 gap-0.5" role="grid" aria-label="Word search grid">
        {puzzle.grid.map((ch, i) => (
          <button
            key={i}
            onClick={() => tap(i)}
            onMouseEnter={() => anchor !== null && setHover(i)}
            className={`aspect-square rounded-md font-mono text-sm font-black uppercase transition-colors ${
              foundCells.has(i) ? "bg-emerald-400 text-black" : lineSet.has(i) ? "bg-amber-300 text-black" : "bg-white/10 text-white hover:bg-white/20"
            }`}
            aria-label={`Letter ${ch}`}
          >
            {ch}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {puzzle.placements.map((p) => (
          <span key={p.word} className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${found.includes(p.word) ? "bg-emerald-400/20 text-emerald-300 line-through" : "bg-white/10 text-white/75"}`}>
            {p.word}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/45">Tap the first letter, then the last letter — words run right, down or diagonally. {done ? "All found — score submitted!" : "Find them all for the time bonus."}</p>
      <button className={ghost} onClick={newGame}>
        New grid
      </button>
    </div>
  );
}

/* ── Mini Crossword ─────────────────────────────────────────────────── */

export function MiniCrosswordGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("crossword", onOver, onScore);
  const [which, setWhich] = useState(0);
  const puzzle = CW_PUZZLES[which]!;
  const w = puzzle.rows[0]!.length;
  const cells = puzzle.rows.length * w;
  const [guess, setGuess] = useState<string[]>(() => Array.from({ length: cells }, () => ""));
  const [sel, setSel] = useState(0);
  const [dir, setDir] = useState<"a" | "d">("a");
  const [checks, setChecks] = useState(0);
  const [note, setNote] = useState("");
  const entries = useMemo(() => cwEntries(puzzle), [puzzle]);
  const active = entries.find((e) => e.dir === dir && e.cells.includes(sel)) ?? entries.find((e) => e.cells.includes(sel));
  const activeCells = useMemo(() => new Set(active?.cells ?? []), [active]);

  const load = (i: number) => {
    reset();
    setWhich(i);
    const p = CW_PUZZLES[i]!;
    setGuess(Array.from({ length: p.rows.length * p.rows[0]!.length }, () => ""));
    setSel(0);
    setDir("a");
    setChecks(0);
    setNote("");
  };

  const type = useCallback(
    (ch: string) => {
      setGuess((g) => {
        const next = [...g];
        next[sel] = ch.toUpperCase();
        return next;
      });
      const step = dir === "a" ? 1 : w;
      const nextSel = sel + step;
      if (nextSel < cells && puzzle.rows[Math.floor(nextSel / w)]![nextSel % w] !== "#") setSel(nextSel);
    },
    [sel, dir, w, cells, puzzle],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key);
      else if (e.key === "Backspace") {
        setGuess((g) => {
          const next = [...g];
          next[sel] = "";
          return next;
        });
      } else if (e.key === "Tab") {
        e.preventDefault();
        setDir((d) => (d === "a" ? "d" : "a"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [type, sel]);

  const check = () => {
    const { correct, total } = cwCorrectCount(puzzle, guess);
    setChecks((c) => c + 1);
    if (correct === total) {
      const s = cwScore(correct, total, checks);
      setNote(`Complete! Score ${s} submitted.`);
      finish(s);
    } else {
      setNote(`${correct} of ${total} letters right. Each check costs points — keep solving.`);
    }
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>✏️ Mini Crossword</span>
        <span>Best {localBest("crossword") ?? 0}</span>
      </div>
      <div className="mt-2 flex gap-1.5">
        {CW_PUZZLES.map((p, i) => (
          <button key={p.name} onClick={() => load(i)} className={i === which ? btn : ghost}>
            {p.name}
          </button>
        ))}
      </div>
      <div className="mx-auto mt-3 grid w-fit gap-0.5" style={{ gridTemplateColumns: `repeat(${w}, minmax(0,1fr))` }} role="grid" aria-label="Crossword grid">
        {Array.from({ length: cells }, (_, i) => {
          const r = Math.floor(i / w);
          const c = i % w;
          if (puzzle.rows[r]![c] === "#") return <div key={i} className="size-11 rounded-md bg-white/5" aria-hidden="true" />;
          return (
            <button
              key={i}
              onClick={() => {
                if (sel === i) setDir((d) => (d === "a" ? "d" : "a"));
                setSel(i);
              }}
              className={`size-11 rounded-md font-mono text-lg font-black uppercase ${i === sel ? "bg-amber-300 text-black" : activeCells.has(i) ? "bg-white/25 text-white" : "bg-white/10 text-white"}`}
              aria-label={`Cell row ${r + 1} column ${c + 1}`}
            >
              {guess[i] ?? ""}
            </button>
          );
        })}
      </div>
      <div className="mt-3 space-y-1 text-sm">
        {entries.map((e) => (
          <p key={`${e.dir}${e.row}-${e.col}`} className={active === e ? "text-white" : "text-white/55"}>
            <b>{e.dir === "a" ? "Across" : "Down"} · {e.row + 1},{e.col + 1}:</b> {puzzle.clues[`${e.dir}${e.row}-${e.col}`]}
          </p>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1" aria-label="On-screen keyboard">
        {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) => (
          <button key={ch} onClick={() => type(ch)} className="size-8 rounded-md bg-white/10 text-sm font-bold hover:bg-white/20">
            {ch}
          </button>
        ))}
        <button
          onClick={() =>
            setGuess((g) => {
              const next = [...g];
              next[sel] = "";
              return next;
            })
          }
          className="h-8 rounded-md bg-white/10 px-2 text-sm font-bold hover:bg-white/20"
        >
          ⌫
        </button>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button className={btn} onClick={check}>
          Check
        </button>
        <span className="text-xs text-white/50">Checks used: {checks} (−15 each)</span>
      </div>
      {note && <p className="mt-2 text-sm text-amber-300" aria-live="polite">{note}</p>}
    </div>
  );
}
