"use client";

import { useEffect, useRef, useState } from "react";
import { PetStage } from "./PetStage";
import { useT } from "@/lib/i18n/store";
import type { AccId } from "@/lib/pet/petArt";
import type { PetLook } from "@/lib/pet/petLook";

type Toy = { id: number; x: number; y: number; e: string; born: number; life: number };
const TOYS = { cat: ["🐟", "🧶", "🐭", "🪶"], dog: ["🎾", "🦴", "🥏", "🧦"] };
const DURATION = 20_000;

/** 20 seconds of catching toys. Faster the longer you last. onDone gets the number caught. */
export function PetGame({ look, accs, name, onDone, onClose }: { look: PetLook; accs: AccId[]; name: string; onDone: (score: number) => void; onClose: () => void }) {
  const t = useT();
  const [phase, setPhase] = useState<"ready" | "play" | "over">("ready");
  const [toys, setToys] = useState<Toy[]>([]);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(DURATION);
  const [pops, setPops] = useState<{ id: number; x: number; y: number }[]>([]);
  const id = useRef(1);
  const t0 = useRef(0);
  const scoreRef = useRef(0);
  const sent = useRef(false);

  useEffect(() => {
    if (phase !== "play") return;
    t0.current = Date.now();
    scoreRef.current = 0;
    const tick = setInterval(() => {
      const el = Date.now() - t0.current;
      setLeft(Math.max(0, DURATION - el));
      setToys((t) => t.filter((z) => Date.now() - z.born < z.life));
      if (el >= DURATION) {
        clearInterval(tick);
        clearInterval(spawn);
        setToys([]);
        setPhase("over");
      }
    }, 100);
    const spawn = setInterval(() => {
      const el = Date.now() - t0.current;
      const life = Math.max(900, 1700 - el / 18);
      const list = TOYS[look.species];
      setToys((t) => [...t.slice(-4), { id: id.current++, x: 8 + Math.random() * 76, y: 10 + Math.random() * 52, e: list[Math.floor(Math.random() * list.length)], born: Date.now(), life }]);
    }, 650);
    return () => {
      clearInterval(tick);
      clearInterval(spawn);
    };
  }, [phase, look.species]);

  useEffect(() => {
    if (phase === "over" && !sent.current) {
      sent.current = true;
      onDone(scoreRef.current);
    }
  }, [phase, onDone]);

  const catchIt = (z: Toy) => {
    setToys((t) => t.filter((x) => x.id !== z.id));
    scoreRef.current += 1;
    setScore(scoreRef.current);
    const p = { id: id.current++, x: z.x, y: z.y };
    setPops((a) => [...a.slice(-5), p]);
    setTimeout(() => setPops((a) => a.filter((x) => x.id !== p.id)), 800);
  };

  return (
    <div className="nxp fixed inset-0 z-[80] flex flex-col bg-gradient-to-b from-[#26204a] to-[#0e1226] text-white">
      <div className="flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={onClose} className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-bold">✕ Close</button>
        <div className="text-lg font-extrabold">🎯 {score}</div>
      </div>
      {phase === "play" && (
        <div className="mx-4 mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-gradient-to-r from-pink-500 to-orange-400" style={{ width: `${(left / DURATION) * 100}%`, transition: "width .1s linear" }} />
        </div>
      )}
      <div className="relative flex-1 touch-none overflow-hidden">
        {toys.map((z) => (
          <button key={z.id} onPointerDown={() => catchIt(z)} className="absolute grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center text-5xl active:scale-90" style={{ left: `${z.x}%`, top: `${z.y}%`, animation: "nxp-pulse 0.9s ease-in-out infinite" }} aria-label="Catch">
            {z.e}
          </button>
        ))}
        {pops.map((p) => (
          <span key={p.id} className="pop text-xl text-yellow-300" style={{ left: `${p.x}%`, top: `${p.y}%` }}>+1</span>
        ))}
        <div className="absolute inset-x-0 bottom-4 mx-auto h-44 w-44">
          <PetStage look={look} mood={phase === "over" ? (score >= 10 ? "excited" : "happy") : "excited"} accs={accs} />
        </div>
        {phase === "ready" && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 p-6 text-center">
            <div>
              <div className="text-2xl font-extrabold">{t("Play with {name}!", { name })}</div>
              <p className="mx-auto mt-2 max-w-xs text-sm text-white/70">{t("Tap the toys before they disappear. More catches means more XP and coins.")}</p>
              <button onClick={() => { sent.current = false; setScore(0); setPhase("play"); }} className="mt-5 rounded-2xl bg-gradient-to-r from-pink-500 to-orange-400 px-8 py-3 text-lg font-extrabold">{t("Start")}</button>
            </div>
          </div>
        )}
        {phase === "over" && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 p-6 text-center">
            <div>
              <div className="text-3xl font-extrabold">{score >= 20 ? t("Amazing! 🏆") : score >= 10 ? t("Great job! 🎉") : t("Nice try!")}</div>
              <div className="mt-1 text-white/80">{t("{n} caught · +{xp} XP", { n: score, xp: 4 + Math.min(60, score) })}</div>
              <div className="mt-5 flex justify-center gap-2">
                <button onClick={() => { sent.current = false; setScore(0); setPhase("ready"); }} className="rounded-2xl bg-white/15 px-5 py-3 font-bold">{t("Again")}</button>
                <button onClick={onClose} className="rounded-2xl bg-gradient-to-r from-pink-500 to-orange-400 px-6 py-3 font-extrabold">{t("Done")}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
