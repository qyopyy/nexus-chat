"use client";

/**
 * PowerGames8 — the 1.95.0 games: Battleship, Kakuro, Archery and
 * Dominoes. Pure rules live in src/lib/mega195.ts (unit-tested); these
 * are the playable shells — complete loops, touch + keyboard where it
 * fits, local bests via the hub like every other game.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { localBest, saveLocalBest, type GameId } from "@/lib/games";
import type { GameProps } from "../common";
import {
  ARCHERY_ARROWS,
  archeryImpact,
  archeryNeedle,
  archeryRing,
  archeryWind,
  bsAiPick,
  bsAllSunk,
  bsFire,
  bsPlaceFleet,
  bsScore,
  bsShipsAfloat,
  dominoAiMove,
  dominoDeal,
  dominoOrient,
  dominoPips,
  dominoPlayable,
  kakuroGenerate,
  kakuroScore,
  type BsBoard,
  type Domino,
} from "@/lib/mega195";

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

/* ── Battleship ─────────────────────────────────────────────────────── */

export function BattleshipGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("battleship", onOver, onScore);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [phase, setPhase] = useState<"place" | "battle" | "done">("place");
  const [mine, setMine] = useState<BsBoard>(() => bsPlaceFleet(seed));
  const [enemy, setEnemy] = useState<BsBoard>(() => bsPlaceFleet(seed + 777));
  const [shots, setShots] = useState(0);
  const [msg, setMsg] = useState("Randomize your fleet, then start the battle.");
  const busyRef = useRef(false);

  const restart = (newSeed: number) => {
    reset();
    busyRef.current = false;
    setSeed(newSeed);
    setMine(bsPlaceFleet(newSeed));
    setEnemy(bsPlaceFleet(newSeed + 777));
    setShots(0);
    setPhase("place");
    setMsg("Randomize your fleet, then start the battle.");
  };

  const fire = (idx: number) => {
    if (phase !== "battle" || busyRef.current || enemy[idx]!.hit) return;
    const r = bsFire(enemy, idx);
    setEnemy(r.board);
    const myShots = shots + 1;
    setShots(myShots);
    if (bsAllSunk(r.board)) {
      const score = bsScore(myShots, bsShipsAfloat(mine));
      setPhase("done");
      setMsg(`Fleet destroyed in ${myShots} shots — you win! Score ${score}.`);
      finish(score);
      return;
    }
    setMsg(r.result === "sunk" ? "You sunk a ship!" : r.result === "hit" ? "Hit!" : "Miss.");
    busyRef.current = true;
    window.setTimeout(() => {
      const pick = bsAiPick(mine, Date.now() % 100000);
      if (pick >= 0) {
        const ar = bsFire(mine, pick);
        setMine(ar.board);
        if (bsAllSunk(ar.board)) {
          setPhase("done");
          setMsg("Your fleet is gone — the AI wins this one.");
          finish(Math.max(20, 300 - myShots * 2));
        } else if (ar.result === "sunk") {
          setMsg("The AI sunk one of your ships. Your move.");
        } else if (ar.result === "hit") {
          setMsg("The AI hit your fleet. Your move.");
        } else {
          setMsg("The AI missed. Your move.");
        }
      }
      busyRef.current = false;
    }, 550);
  };

  const cellCls = (c: { ship: number; hit: boolean }, own: boolean) => {
    if (c.hit && c.ship !== -1) return "bg-red-500";
    if (c.hit) return "bg-sky-300/40";
    if (own && c.ship !== -1) return "bg-emerald-500/70";
    return "bg-white/10";
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🚢 Battleship</span>
        <span>Shots {shots} · Enemy ships afloat {bsShipsAfloat(enemy)}</span>
      </div>
      <p className="mt-2 min-h-5 text-sm text-white/80" role="status">{msg}</p>
      <p className="mt-3 text-xs font-bold tracking-wide text-white/50">ENEMY WATERS — tap to fire</p>
      <div className="mt-1 grid grid-cols-10 gap-[3px]" role="grid" aria-label="Enemy board">
        {enemy.map((c, i) => (
          <button
            key={i}
            type="button"
            disabled={phase !== "battle" || c.hit}
            onClick={() => fire(i)}
            aria-label={`Enemy cell ${i + 1}${c.hit ? (c.ship !== -1 ? ", hit" : ", miss") : ""}`}
            className={`aspect-square rounded-[4px] ${cellCls(c, false)} ${phase === "battle" && !c.hit ? "hover:bg-white/25 active:scale-90" : ""}`}
          />
        ))}
      </div>
      <p className="mt-3 text-xs font-bold tracking-wide text-white/50">YOUR FLEET</p>
      <div className="mt-1 grid grid-cols-10 gap-[3px]" aria-label="Your board">
        {mine.map((c, i) => (
          <div key={i} className={`aspect-square rounded-[4px] ${cellCls(c, true)}`} />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {phase === "place" && (
          <>
            <button type="button" className={ghost} onClick={() => restart(Math.floor(Math.random() * 1e9))}>Randomize fleet</button>
            <button type="button" className={btn} onClick={() => { setPhase("battle"); setMsg("Your move — tap enemy waters to fire."); }}>Start battle</button>
          </>
        )}
        {phase === "done" && (
          <button type="button" className={btn} onClick={() => restart(Math.floor(Math.random() * 1e9))}>Play again</button>
        )}
        <span className="ml-auto self-center text-xs text-white/50">Best {localBest("battleship") || "—"}</span>
      </div>
    </div>
  );
}

/* ── Kakuro ─────────────────────────────────────────────────────────── */

export function KakuroGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("kakuro", onOver, onScore);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const puzzle = useMemo(() => kakuroGenerate(seed), [seed]);
  const [entries, setEntries] = useState<Record<number, number>>({});
  const [wrong, setWrong] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<number | null>(puzzle.whites[0] ?? null);
  const [mistakes, setMistakes] = useState(0);
  const [done, setDone] = useState(false);

  const restart = () => {
    reset();
    setSeed(Math.floor(Math.random() * 1e9));
    setEntries({});
    setWrong(new Set());
    setMistakes(0);
    setDone(false);
  };

  useEffect(() => {
    setSelected(puzzle.whites[0] ?? null);
  }, [puzzle]);

  const enter = (d: number) => {
    if (selected === null || done) return;
    const idx = selected;
    const isWrong = puzzle.solution[idx] !== d;
    const newMistake = isWrong && entries[idx] !== d;
    const nextEntries = { ...entries, [idx]: d };
    setEntries(nextEntries);
    setWrong((w) => {
      const nw = new Set(w);
      if (isWrong) nw.add(idx);
      else nw.delete(idx);
      return nw;
    });
    const totalMistakes = mistakes + (newMistake ? 1 : 0);
    if (newMistake) setMistakes(totalMistakes);
    const allRight = puzzle.whites.every((i) => nextEntries[i] === puzzle.solution[i]);
    if (allRight) {
      setDone(true);
      finish(kakuroScore(totalMistakes, puzzle.whites.length));
      return;
    }
    // Advance to the next empty white cell.
    const pos = puzzle.whites.indexOf(idx);
    const nextCell = puzzle.whites.slice(pos + 1).find((i) => nextEntries[i] === undefined) ?? puzzle.whites.find((i) => nextEntries[i] === undefined);
    if (nextCell !== undefined) setSelected(nextCell);
  };

  const clearCell = () => {
    if (selected === null || done) return;
    setEntries((prev) => {
      const next = { ...prev };
      delete next[selected];
      return next;
    });
    setWrong((w) => {
      const nw = new Set(w);
      nw.delete(selected);
      return nw;
    });
  };

  return (
    <div className={shell}>
      <div className={hud}>
        <span>➕ Kakuro</span>
        <span>Mistakes {mistakes} · {Object.keys(entries).length}/{puzzle.whites.length} filled</span>
      </div>
      <p className="mt-2 text-sm text-white/80">Fill each white cell with 1–9 so every run adds up to its clue — no repeats inside one run.</p>
      <div className="mx-auto mt-3 grid w-fit grid-cols-6 gap-[3px]" role="grid" aria-label="Kakuro grid">
        {puzzle.solution.map((v, i) => {
          if (v === -1) {
            const a = puzzle.across[i]!;
            const dn = puzzle.down[i]!;
            return (
              <div key={i} className="relative size-11 rounded-md bg-white/[0.07] text-[9px] font-bold text-amber-300">
                {dn > 0 && <span className="absolute left-1 top-0.5">↓{dn}</span>}
                {a > 0 && <span className="absolute bottom-0.5 right-1">→{a}</span>}
              </div>
            );
          }
          const val = entries[i];
          const isWrong = wrong.has(i);
          return (
            <button
              key={i}
              type="button"
              onClick={() => setSelected(i)}
              aria-label={`Cell ${i + 1}${val ? `, ${val}` : ", empty"}`}
              className={`size-11 rounded-md text-lg font-black transition active:scale-95 ${
                selected === i ? "bg-amber-300 text-black" : isWrong ? "bg-red-500/30 text-red-300" : "bg-white/12 text-white hover:bg-white/20"
              }`}
            >
              {val ?? ""}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Digit pad">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} type="button" className="size-10 rounded-full bg-white/10 text-base font-bold hover:bg-white/20 active:scale-90" onClick={() => enter(d)} aria-label={`Enter ${d}`}>
            {d}
          </button>
        ))}
        <button type="button" className="h-10 rounded-full bg-white/10 px-3 text-sm font-bold hover:bg-white/20 active:scale-95" onClick={clearCell}>Clear</button>
      </div>
      <div className="mt-4 flex items-center gap-2">
        {done ? <span className="text-sm font-bold text-emerald-300">Solved! 🎉</span> : <span className="text-sm text-white/60">Wrong entries glow red and count as mistakes.</span>}
        <button type="button" className={`${btn} ml-auto`} onClick={restart}>{done ? "New puzzle" : "Restart"}</button>
        <span className="text-xs text-white/50">Best {localBest("kakuro") || "—"}</span>
      </div>
    </div>
  );
}

/* ── Archery ────────────────────────────────────────────────────────── */

type ArrowHit = { x: number; y: number; ring: number; label: string };

export function ArcheryGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("archery", onOver, onScore);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [arrow, setArrow] = useState(0);
  const [hits, setHits] = useState<ArrowHit[]>([]);
  const [needle, setNeedle] = useState(0);
  const [done, setDone] = useState(false);
  const startRef = useRef<number>(Date.now());
  const rafRef = useRef(0);

  const wind = archeryWind(seed, arrow);
  const total = hits.reduce((a, h) => a + h.ring, 0);

  useEffect(() => {
    if (done) return;
    const loop = () => {
      setNeedle(archeryNeedle((Date.now() - startRef.current) / 1000));
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [done, arrow]);

  const release = useCallback(() => {
    if (done) return;
    const t = (Date.now() - startRef.current) / 1000;
    const n = archeryNeedle(t);
    const yOff = Math.cos(t * 2.3) * 1.6;
    const xOff = n * 5 + wind * 0.32;
    const dist = Math.sqrt(xOff * xOff + yOff * yOff);
    const { ring, label } = archeryRing(dist);
    const hit = { x: xOff, y: yOff, ring, label };
    const nextHits = [...hits, hit];
    setHits(nextHits);
    if (nextHits.length >= ARCHERY_ARROWS) {
      setDone(true);
      finish(nextHits.reduce((a, h) => a + h.ring, 0));
    } else {
      setArrow(arrow + 1);
      startRef.current = Date.now();
    }
  }, [done, hits, arrow, wind, finish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        release();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [release]);

  const restart = () => {
    reset();
    setSeed(Math.floor(Math.random() * 1e9));
    setArrow(0);
    setHits([]);
    setDone(false);
    startRef.current = Date.now();
  };

  const last = hits[hits.length - 1];

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🏹 Archery</span>
        <span>Arrow {Math.min(arrow + 1, ARCHERY_ARROWS)}/{ARCHERY_ARROWS} · Score {total}</span>
      </div>
      <div className="relative mx-auto mt-3 size-56 rounded-full border-4 border-white/20" aria-label="Target">
        {[10, 8.4, 6.8, 5.2, 3.6, 2].map((r, i) => (
          <div
            key={r}
            className="absolute rounded-full"
            style={{
              inset: `${(10 - r) * 5}%`,
              background: i % 2 === 0 ? "rgba(239,68,68,0.5)" : "rgba(255,255,255,0.16)",
            }}
          />
        ))}
        <div className="absolute left-1/2 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />
        {hits.map((h, i) => (
          <div
            key={i}
            className="absolute size-2 rounded-full bg-black ring-2 ring-white"
            style={{ left: `calc(50% + ${h.x * 4.6}% - 4px)`, top: `calc(50% + ${h.y * 4.6}% - 4px)` }}
            title={`Arrow ${i + 1}: ${h.ring}`}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-sm text-white/80">
        <span>Wind {wind === 0 ? "calm" : wind > 0 ? `→ ${wind}` : `← ${-wind}`}</span>
        <span role="status">{done ? `Final score ${total}` : last ? `Last: ${last.label} (+${last.ring})` : "Time your release…"}</span>
      </div>
      <div className="relative mt-2 h-4 rounded-full bg-white/10" aria-hidden>
        <div className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-amber-300" />
        <div className="absolute top-0 h-full w-2 rounded bg-white" style={{ left: `calc(${((needle + 1) / 2) * 100}% - 4px)` }} />
      </div>
      <div className="mt-4 flex gap-2">
        {!done ? (
          <button type="button" className={`${btn} flex-1`} onClick={release}>Release (Space)</button>
        ) : (
          <button type="button" className={`${btn} flex-1`} onClick={restart}>Shoot again</button>
        )}
        <span className="self-center text-xs text-white/50">Best {localBest("archery") || "—"}</span>
      </div>
    </div>
  );
}

/* ── Dominoes ───────────────────────────────────────────────────────── */

type ChainTile = { tile: Domino };

export function DominoesGame({ onOver, onScore }: GameProps) {
  const { finish, reset } = useFinish("dominoes", onOver, onScore);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [deal, setDeal] = useState(() => dominoDeal(seed));
  const [chain, setChain] = useState<ChainTile[]>([]);
  const [turn, setTurn] = useState<"player" | "ai">("player");
  const [passes, setPasses] = useState(0);
  const [msg, setMsg] = useState("Your move — play a tile on either end, or draw.");
  const [done, setDone] = useState(false);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);

  const leftVal = chain.length ? chain[0]!.tile[0] : null;
  const rightVal = chain.length ? chain[chain.length - 1]!.tile[1] : null;

  const endRound = useCallback(
    (playerHand: Domino[], aiHand: Domino[], why: string) => {
      setDone(true);
      const pPips = dominoPips(playerHand);
      const aPips = dominoPips(aiHand);
      let score: number;
      if (playerHand.length === 0 || (pPips < aPips && why === "blocked")) {
        score = aPips;
        setMsg(`Round over (${why}) — you bank the AI's ${aPips} pips! Score ${score}.`);
      } else if (aPips < pPips || aiHand.length === 0) {
        score = Math.max(5, 30 - pPips);
        setMsg(`Round over (${why}) — the AI banks your ${pPips} pips. Consolation score ${score}.`);
      } else {
        score = 15;
        setMsg(`Round over (${why}) — a draw on pips. Score ${score}.`);
      }
      finish(score);
    },
    [finish],
  );

  const restart = () => {
    reset();
    const s = Math.floor(Math.random() * 1e9);
    setSeed(s);
    setDeal(dominoDeal(s));
    setChain([]);
    setTurn("player");
    setPasses(0);
    setDone(false);
    setSelectedTile(null);
    setMsg("Your move — play a tile on either end, or draw.");
  };

  const playTile = (handIdx: number, end: "left" | "right", who: "player" | "ai") => {
    const hand = who === "player" ? deal.player : deal.ai;
    const tile = hand[handIdx]!;
    const oriented = dominoOrient(tile, end, leftVal, rightVal);
    const newChain = end === "left" ? [{ tile: oriented }, ...chain] : [...chain, { tile: oriented }];
    const newHand = hand.filter((_, i) => i !== handIdx);
    const newDeal = who === "player" ? { ...deal, player: newHand } : { ...deal, ai: newHand };
    setDeal(newDeal);
    setChain(newChain);
    setPasses(0);
    setSelectedTile(null);
    if (newHand.length === 0) {
      endRound(newDeal.player, newDeal.ai, who === "player" ? "you played your last tile" : "the AI played its last tile");
      return;
    }
    setTurn(who === "player" ? "ai" : "player");
    setMsg(who === "player" ? "AI is thinking…" : "Your move.");
  };

  const drawOrPass = (who: "player" | "ai") => {
    if (deal.boneyard.length) {
      const tile = deal.boneyard[0]!;
      setDeal((d) => ({
        ...d,
        boneyard: d.boneyard.slice(1),
        player: who === "player" ? [...d.player, tile] : d.player,
        ai: who === "ai" ? [...d.ai, tile] : d.ai,
      }));
      setMsg(who === "player" ? "You drew a tile. Play or draw again." : "The AI drew a tile.");
      return;
    }
    const np = passes + 1;
    setPasses(np);
    if (np >= 2) {
      endRound(deal.player, deal.ai, "blocked");
      return;
    }
    setTurn(who === "player" ? "ai" : "player");
    setMsg(who === "player" ? "No draw left — you pass." : "The AI passes.");
  };

  // AI turn driver.
  useEffect(() => {
    if (turn !== "ai" || done) return;
    const t = window.setTimeout(() => {
      const move = dominoAiMove(deal.ai, leftVal, rightVal);
      if (move) playTile(move.index, move.end, "ai");
      else drawOrPass("ai");
    }, 650);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, done, deal, chain]);

  const playerMoves = deal.player.map((t) => dominoPlayable(t, leftVal, rightVal));
  const canPlay = playerMoves.some((m) => m.length > 0);

  const onTileClick = (i: number) => {
    if (turn !== "player" || done) return;
    const ends = playerMoves[i]!;
    if (!ends.length) {
      setMsg("That tile doesn't match either end — draw or pick another.");
      return;
    }
    if (ends.length === 1 || chain.length === 0) playTile(i, ends[0]!, "player");
    else setSelectedTile(selectedTile === i ? null : i);
  };

  const tileFace = (t: Domino, small = false) => (
    <span className={`inline-flex items-center gap-1 rounded-md bg-white font-black text-black ${small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-1 text-sm"}`}>
      {t[0]}<span className="text-black/40">|</span>{t[1]}
    </span>
  );

  return (
    <div className={shell}>
      <div className={hud}>
        <span>🁢 Dominoes</span>
        <span>AI tiles {deal.ai.length} · Boneyard {deal.boneyard.length} · Your pips {dominoPips(deal.player)}</span>
      </div>
      <p className="mt-2 min-h-5 text-sm text-white/80" role="status">{msg}</p>
      <div className="mt-3 flex min-h-12 flex-wrap items-center gap-1 rounded-2xl bg-white/[0.04] p-2" aria-label="Chain">
        {chain.length === 0 && <span className="text-xs text-white/40">The chain is empty — any tile starts it.</span>}
        {chain.map((c, i) => (
          <span key={i}>{tileFace(c.tile, true)}</span>
        ))}
      </div>
      {chain.length > 0 && (
        <p className="mt-1 text-center text-xs text-white/50">Open ends: <b className="text-white">{leftVal}</b> · <b className="text-white">{rightVal}</b></p>
      )}
      {selectedTile !== null && !done && (
        <div className="mt-2 flex justify-center gap-2">
          <button type="button" className={ghost} onClick={() => playTile(selectedTile, "left", "player")}>Play on left ({leftVal})</button>
          <button type="button" className={ghost} onClick={() => playTile(selectedTile, "right", "player")}>Play on right ({rightVal})</button>
        </div>
      )}
      <p className="mt-3 text-xs font-bold tracking-wide text-white/50">YOUR HAND — tap a tile</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {deal.player.map((t, i) => (
          <button
            key={i}
            type="button"
            disabled={turn !== "player" || done}
            onClick={() => onTileClick(i)}
            aria-label={`Tile ${t[0]} ${t[1]}${playerMoves[i]!.length ? ", playable" : ""}`}
            className={`rounded-lg transition active:scale-95 ${selectedTile === i ? "ring-2 ring-amber-300" : playerMoves[i]!.length && turn === "player" ? "ring-1 ring-emerald-300/60" : "opacity-80"}`}
          >
            {tileFace(t)}
          </button>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        {!done && turn === "player" && !canPlay && (
          <button type="button" className={btn} onClick={() => drawOrPass("player")}>{deal.boneyard.length ? "Draw a tile" : "Pass"}</button>
        )}
        {done && <button type="button" className={btn} onClick={restart}>Play again</button>}
        {!done && <button type="button" className={ghost} onClick={restart}>Restart</button>}
        <span className="ml-auto self-center text-xs text-white/50">Best {localBest("dominoes") || "—"}</span>
      </div>
    </div>
  );
}
