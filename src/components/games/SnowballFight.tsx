"use client";

import { useEffect, useRef, useState } from "react";
import { type GameProps } from "./common";
import { SNOWBALL_DURATION_MS, createSnowballGame, snowballScore, throwSnowball, type SnowballState } from "@/lib/nightlyChristmas";

/** Snowball Fight — 45 seconds: tap snowmen to hit them, chain combos, don't tap empty snow (a miss breaks the combo). */
export default function SnowballFight({ onOver, onScore }: GameProps) {
  const [state, setState] = useState<SnowballState>(() => createSnowballGame(Math.floor(Math.random() * 1_000_000_000)));
  const [left, setLeft] = useState(SNOWBALL_DURATION_MS / 1000);
  const [flash, setFlash] = useState<number | null>(null);
  const startRef = useRef(Date.now());
  const overRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const tick = setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const remain = Math.max(0, SNOWBALL_DURATION_MS - elapsed);
      setLeft(Math.ceil(remain / 1000));
      if (remain <= 0 && !overRef.current) {
        overRef.current = true;
        clearInterval(tick);
        onOver(snowballScore(stateRef.current));
      }
    }, 200);
    return () => clearInterval(tick);
  }, [onOver]);

  const throwAt = (idx: number) => {
    if (overRef.current) return;
    const elapsed = Date.now() - startRef.current;
    const r = throwSnowball(stateRef.current, idx, elapsed);
    setState(r.state);
    onScore(snowballScore(r.state));
    if (r.hit) {
      setFlash(r.state.targets[idx]?.id ?? null);
      setTimeout(() => setFlash(null), 150);
    }
  };

  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-[#0b2a5c] to-[#123a6e] p-4 text-white select-none">
      <div className="flex flex-wrap justify-center gap-5 text-sm font-bold">
        <span>Score {snowballScore(state)}</span>
        <span>⏱ {left}s</span>
        <span>🔥 Combo ×{Math.max(1, state.combo)}</span>
        <span>🎯 {state.hits}/{state.throws}</span>
      </div>
      <div className="relative h-72 w-full max-w-md overflow-hidden rounded-3xl bg-white/10 ring-2 ring-white/15 sm:h-80" onClick={() => throwAt(-1)} role="presentation">
        <div className="absolute inset-x-0 bottom-0 h-10 bg-white/25" />
        {state.targets.map((t, i) => (
          <button
            key={t.id}
            aria-label={`Snowman ${i + 1}`}
            onClick={(e) => { e.stopPropagation(); throwAt(i); }}
            className="absolute grid place-items-center rounded-full transition active:scale-90"
            style={{ left: `${t.x}%`, top: `${t.y}%`, width: t.size, height: t.size, transform: "translate(-50%,-50%)", background: flash === t.id ? "#facc15" : "rgba(255,255,255,.92)", boxShadow: "0 4px 14px rgba(0,0,0,.35)" }}
          >
            <span style={{ fontSize: t.size * 0.55 }}>⛄</span>
          </button>
        ))}
      </div>
      <p className="max-w-md text-center text-xs text-white/70">Tap a snowman to throw. Hits build your combo multiplier — tapping empty snow counts as a miss and resets it. Faster hits earn a speed bonus.</p>
    </div>
  );
}
