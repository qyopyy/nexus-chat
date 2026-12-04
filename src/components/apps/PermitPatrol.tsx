"use client";
import { useState } from "react";
import { act, cases, legalMove, openCase, type Move } from "@/lib/permitPatrol";
import { useApp } from "@/store/app";

export default function PermitPatrol({ onBack }: { onBack: () => void }) {
  const account = useApp(s => s.userId) || "guest";
  return <Campaign key={account} storageKey={`nx.permit-patrol.${account}`} onBack={onBack} />;
}

function Campaign({ storageKey, onBack }: { storageKey: string; onBack: () => void }) {
  const [clears, setClears] = useState(() => {
    try {
      const n = Number(localStorage.getItem(storageKey));
      return Number.isInteger(n) ? Math.min(cases.length, Math.max(0, n)) : 0;
    } catch { return 0; }
  });
  const [battle, setBattle] = useState(() => openCase(Math.min(clears, cases.length - 1)));
  const file = cases[battle.chapter];
  const won = battle.enemyHp === 0;
  const lost = battle.hp === 0;
  const play = (move: Move) => {
    const next = act(battle, move);
    setBattle(next);
    if (next.enemyHp === 0 && next.chapter + 1 > clears) {
      setClears(next.chapter + 1);
      try { localStorage.setItem(storageKey, String(next.chapter + 1)); } catch { /* Session progress remains available. */ }
    }
  };
  return <main className="h-full overflow-auto bg-[#17282d] p-4 text-[#ffefb5]">
    <div className="mx-auto max-w-lg space-y-3">
      <button onClick={onBack} className="text-sm underline">← Nexus Apps</button>
      <h1 className="text-3xl font-black">Permit Patrol</h1>
      <label className="block text-xs">Case file <select className="ml-2 rounded bg-[#34494c] p-1" value={battle.chapter} onChange={e => setBattle(openCase(Number(e.target.value)))}>
        {cases.map((c,i) => <option key={c.title} disabled={i > clears} value={i}>{i+1}. {c.title}{i > clears ? " · locked" : ""}</option>)}
      </select></label>
      <h2 className="text-xl font-bold">{file.place}</h2>
      <div className="flex justify-between text-sm"><span>🚲 Courier · {battle.hp} HP</span><span>{file.icon} {file.foe} · {battle.enemyHp} HP</span></div>
      <div className="grid grid-cols-5 gap-1">
        {Array.from({ length: 25 }, (_,i) => {
          const wall = (file.cover as readonly number[]).includes(i);
          const token = i === battle.hero ? "🚲" : i === battle.enemy ? file.icon : wall ? "🗄️" : "";
          return <button key={i} disabled={!legalMove(battle,i)} onClick={() => play(i)}
            aria-label={`Row ${Math.floor(i / 5)+1}, column ${i%5+1} ${token || "open"}`}
            className="aspect-square rounded border border-[#bad894] bg-[#435f55] text-2xl enabled:hover:bg-[#6e8f62] disabled:border-transparent disabled:bg-[#293f42]">{token}</button>;
        })}
      </div>
      <p className="text-sm" role="status">{won ? (battle.chapter === cases.length-1 ? "Case closed. The town finally balances its books." : "Case closed. The next file is ready.") : lost ? "Your appeal was denied. Take another run at the case." : battle.note}</p>
      {won || lost ? <button className="rounded bg-[#f7d367] px-4 py-2 font-bold text-black" onClick={() => setBattle(openCase(won ? (battle.chapter+1)%cases.length : battle.chapter))}>{lost ? "Retry case" : battle.chapter < cases.length-1 ? "Next case" : "Replay campaign"}</button> : <>
        <p className="text-xs">Turn {battle.turn} · {battle.ap} actions · Appeal charge {battle.charge}/2. Tap a highlighted square to move.</p>
        <div className="grid grid-cols-2 gap-2">{([["stamp","Stamp · 3 damage, adjacent"],["appeal","Appeal · 5 damage, range 3"],["guard","Shield · block 3 damage"],["end","End turn"]] as const).map(([id,label]) => <button key={id} disabled={!legalMove(battle,id)} onClick={() => play(id)} className="rounded bg-[#f7d367] p-2 text-sm font-bold text-black disabled:opacity-40">{label}</button>)}</div>
      </>}
    </div>
  </main>;
}
