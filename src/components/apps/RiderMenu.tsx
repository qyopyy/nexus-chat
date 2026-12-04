"use client";

import { ClipboardList, Flag, Home, Layers, ShoppingCart } from "lucide-react";
import { VerifiedCheck } from "@/components/ui/NameTag";

export type RiderDesk = "shop" | "cards" | "arcade" | "quests" | "motors";

/** Portrait arcade home, laid out like the neon rider menu. */
export default function RiderMenu({
  name,
  verified,
  level,
  coins,
  multiplier,
  elixirs,
  best,
  runs,
  bikeColor,
  onPlay,
  onPlus,
  onTune,
  onGift,
}: {
  name: string;
  verified: boolean;
  level: number;
  coins: number;
  multiplier: number;
  elixirs: number;
  best: number;
  runs: number;
  bikeColor: string;
  onPlay: () => void;
  onPlus: () => void;
  onTune: () => void;
  onGift: () => void;
}) {
  const starter = Math.min(2, runs);
  const leagues = runs >= 4;
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-[#071433] text-white">
      <div className="flex items-start justify-between gap-2 px-3 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="grid size-11 place-items-center rounded-full border border-[#d6ff4a] bg-[#10200a] text-xs font-black text-[#d6ff4a]">x{multiplier}</div>
          <div className="min-w-0 rounded-xl border border-cyan-300/40 bg-[#071820] px-3 py-1">
            <div className="flex items-center gap-1 truncate text-sm font-black" data-i18n-skip>
              {name}
              {verified && <VerifiedCheck size={14} />}
            </div>
            <div className="text-center text-lg font-black text-[#ffe14a]">Lv {level}</div>
            <div className="text-center text-[10px] text-white/60">{coins.toLocaleString()} coins</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onTune} className="grid size-11 place-items-center rounded-xl border border-white/15 bg-[#121826] text-lg" aria-label="Settings">⚙</button>
          <button type="button" onClick={onGift} className="grid size-11 place-items-center rounded-xl border border-white/15 bg-[#121826] text-lg" aria-label="Rewards">🎁</button>
        </div>
      </div>
      <div className="mt-3 flex justify-end px-3">
        <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#101826] px-3 py-1">
          <span className="text-cyan-200">◆</span>
          <span className="font-black">{elixirs}</span>
          <button type="button" onClick={onPlus} className="grid size-6 place-items-center rounded-md bg-[#16324a] text-sm font-black" aria-label="Elixir quests">+</button>
        </div>
      </div>
      {best > 0 && (
        <div className="mx-auto mt-4 w-fit rounded-md bg-[#ffe14a] px-4 py-1 text-sm font-black text-black">new best!</div>
      )}
      <div className="mx-8 mt-4 rounded-2xl border border-white/10 bg-[#101820]/80 px-4 py-3 text-center text-sm text-white/80">
        {leagues ? "Leagues are open for this rider." : "Leagues unlock after starter mission round 4"}
      </div>
      <div className="relative mx-auto mt-10 h-36 w-full">
        <div className="absolute right-10 bottom-8 left-10 h-[5px] rounded-full bg-white shadow-[0_0_16px_4px_#ff4df0]" />
        <svg viewBox="0 0 120 48" className="absolute bottom-10 left-1/2 w-28 -translate-x-1/2" aria-hidden>
          <circle cx="28" cy="36" r="8" fill="none" stroke="#fff" strokeWidth="3" />
          <circle cx="92" cy="36" r="8" fill="none" stroke="#fff" strokeWidth="3" />
          <path d="M22 34 Q60 4 100 30 Q70 42 22 34" fill={bikeColor} stroke="#fff" strokeWidth="2" />
        </svg>
      </div>
      <div className="mt-6 px-8 text-center">
        <div className="text-lg font-black tracking-wide">starter missions</div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-cyan-300" style={{ width: `${(starter / 2) * 100}%` }} />
        </div>
        <div className="mt-1 text-sm text-white/70">{starter}/2</div>
        <div className="text-sm text-white/60">play 2 runs</div>
      </div>
      <button type="button" onClick={onPlay} className="mx-auto mt-6 flex items-center gap-3 rounded-2xl bg-[#7CFF3A] px-10 py-3 text-3xl font-black text-black shadow-[0_0_24px_#39e07a]">
        <span aria-hidden>▶</span> play
      </button>
    </div>
  );
}

export function RiderNav({ tab, onTab }: { tab: RiderDesk; onTab: (tab: RiderDesk) => void }) {
  const items: { id: RiderDesk; label: string; icon: typeof Home }[] = [
    { id: "shop", label: "shop", icon: ShoppingCart },
    { id: "cards", label: "skins", icon: Layers },
    { id: "arcade", label: "arcade", icon: Home },
    { id: "quests", label: "quests", icon: ClipboardList },
    { id: "motors", label: "motors", icon: Flag },
  ];
  return (
    <nav className="grid grid-cols-5 border-t border-white/10 bg-black pb-[max(6px,env(safe-area-inset-bottom))] text-[10px] font-bold text-white/55">
      {items.map((item) => {
        const Icon = item.icon;
        const on = tab === item.id;
        return (
          <button key={item.id} type="button" onClick={() => onTab(item.id)} className={`grid place-items-center gap-0.5 py-2 ${on ? "text-cyan-200" : ""}`}>
            <Icon className="size-5" />
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
