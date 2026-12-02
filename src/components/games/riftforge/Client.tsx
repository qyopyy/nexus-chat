"use client";

// Collection layout for Riftforge. Original portraits and names. Not a copy of another game's client.

import { useState } from "react";
import { CHARACTERS, SKINS, WEAPONS, type Account } from "@/lib/riftforge/rules";

export function Portrait({ name, color }: { name: string; color: string }) {
  return (
    <div className="relative aspect-[3/4] overflow-hidden" style={{ background: `radial-gradient(circle at 50% 18%, ${color}, #061018 72%)` }}>
      <div className="absolute inset-x-[18%] top-[28%] bottom-[8%] rounded-t-[40%]" style={{ background: `linear-gradient(180deg, ${color}, #0b1220)` }} />
      <div className="absolute top-[16%] left-1/2 size-[22%] -translate-x-1/2 rounded-full bg-[#f3d2b3] ring-2 ring-black/40" />
      <div className="absolute top-[8%] left-1/2 h-[14%] w-[28%] -translate-x-1/2 rounded-t-full" style={{ background: color }} />
      <span className="sr-only">{name}</span>
    </div>
  );
}

export function ChampionCollection({
  account,
  onPlay,
  onEquip,
  onBuy,
}: {
  account: Account;
  onPlay: () => void;
  onEquip: (id: string) => void;
  onBuy: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const query = q.trim().toLowerCase();
  const list = CHARACTERS.filter((c) => {
    if (ownedOnly && !account.unlockedCharacters.includes(c.id)) return false;
    return !query || c.name.toLowerCase().includes(query);
  });
  return (
    <div className="flex min-h-[28rem] overflow-hidden rounded-xl border border-[#785a28]/70 bg-[#010a13] text-[#f0e6d2]">
      <aside className="hidden w-40 shrink-0 flex-col gap-2 border-r border-[#463714] p-3 sm:flex">
        <div className="text-[11px] font-bold tracking-[0.2em] text-[#c8aa6e]">CHAMPIONS</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="rounded border border-[#463714] bg-[#0a1428] px-2 py-1.5 text-xs" />
        <label className="flex items-center gap-2 text-xs text-[#a09b8c]"><input type="checkbox" checked={ownedOnly} onChange={(e) => setOwnedOnly(e.target.checked)} /> Owned</label>
        <div className="mt-2 text-[11px] text-[#5b5a56]">Level {account.level}</div>
        <div className="text-[11px] text-[#5b5a56]">{account.unlockedCharacters.length} owned</div>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex gap-3 text-[11px] font-bold tracking-wide text-[#c8aa6e] sm:hidden">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="min-w-0 flex-1 rounded border border-[#463714] bg-[#0a1428] px-2 py-1.5" />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
          {list.map((c) => {
            const owned = account.unlockedCharacters.includes(c.id);
            const selected = account.character === c.id;
            return (
              <button key={c.id} type="button" onClick={() => (owned ? onEquip(c.id) : onBuy(c.id))} className="overflow-hidden border text-left" style={{ borderColor: selected ? "#c8aa6e" : "#463714", background: "#0a1428" }}>
                <Portrait name={c.name} color={c.color} />
                <div className="px-2 py-1.5">
                  <div className="truncate text-xs font-bold">{c.name}</div>
                  <div className="text-[10px] text-[#c8aa6e]">{owned ? (selected ? "Selected" : "Owned") : `${c.cost} money`}</div>
                </div>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onPlay} className="mt-3 w-full rounded border border-[#c8aa6e] bg-[#1e2328] py-3 text-sm font-black md:hidden">Play</button>
      </div>
      <aside className="hidden w-52 shrink-0 flex-col gap-3 border-l border-[#463714] bg-[#0a1428] p-3 md:flex">
        <div className="text-[11px] font-bold tracking-[0.16em] text-[#c8aa6e]">FINDING A MATCH</div>
        <button type="button" onClick={onPlay} className="rounded border border-[#c8aa6e] bg-[#1e2328] py-3 text-sm font-black text-[#f0e6d2]">Play</button>
        <p className="text-[11px] leading-snug text-[#a09b8c]">Original lane. Your champion, your skins, your party. Not another studio’s roster.</p>
        <div className="text-xs text-[#c8aa6e]">{account.money.toLocaleString()} money</div>
        <div className="text-xs text-[#0ac8b9]">{account.elixir.toLocaleString()} elixir</div>
      </aside>
    </div>
  );
}

export function SkinCollection({ account, onSkin, onWeapon }: { account: Account; onSkin: (id: string) => void; onWeapon: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {SKINS.map((s) => {
        const owned = account.unlockedSkins.includes(s.id);
        return (
          <button key={s.id} type="button" disabled={!owned} onClick={() => onSkin(s.id)} className="overflow-hidden border border-[#463714] bg-[#0a1428] text-left disabled:opacity-40">
            <div className="grid aspect-[3/4] place-items-center text-3xl font-black text-black" style={{ background: s.color }}>{s.name[0]}</div>
            <div className="px-2 py-1 text-xs font-bold text-[#f0e6d2]">{s.name}{account.skin === s.id ? " · On" : ""}</div>
          </button>
        );
      })}
      {WEAPONS.slice(0, 12).map((w) => {
        const owned = account.unlockedWeapons.includes(w.id);
        return (
          <button key={w.id} type="button" disabled={!owned} onClick={() => onWeapon(w.id)} className="border border-[#463714] bg-[#0a1428] px-2 py-3 text-left text-xs font-bold text-[#f0e6d2] disabled:opacity-40">
            {w.name}
            <div className="text-[10px] text-[#c8aa6e]">{owned ? (account.weapon === w.id ? "Equipped" : "Owned") : `${w.cost} elixir`}</div>
          </button>
        );
      })}
    </div>
  );
}
