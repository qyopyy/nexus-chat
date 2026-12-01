"use client";

import { useEffect, useState } from "react";
import { addRoll, assignShot, rollProgress, type FilmRoll } from "@/lib/snapRolls";

type Shot = { id: string; title: string; done: boolean };
const ROLL_KEY = "nx.snap.rolls";
const SHOT_KEY = "nx.snap.shots";

function readShots(): Shot[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SHOT_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((row): row is Shot => !!row && typeof row.id === "string" && typeof row.title === "string");
  } catch {
    return [];
  }
}

export default function RollsCard() {
  const [rolls, setRolls] = useState<FilmRoll[]>([]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [name, setName] = useState("");
  useEffect(() => {
    setShots(readShots());
    try {
      const raw = JSON.parse(localStorage.getItem(ROLL_KEY) ?? "[]") as unknown;
      if (Array.isArray(raw)) setRolls(raw.filter((row): row is FilmRoll => !!row && typeof row.name === "string" && Array.isArray(row.shotIds)));
    } catch { /* ignore */ }
  }, []);
  const save = (next: FilmRoll[]) => {
    setRolls(next);
    try { localStorage.setItem(ROLL_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  return (
    <section className="rounded-2xl bg-white/5 p-3">
      <h2 className="text-xs font-bold tracking-wide text-white/60">FILM ROLLS</h2>
      <p className="mt-1 text-xs text-white/50">Group shots from the shot list. A shot stays on one roll.</p>
      <div className="mt-2 flex gap-2">
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Roll name" className="min-w-0 flex-1 rounded-lg bg-black/40 px-2 py-1" />
        <button type="button" className="text-xs font-semibold text-[#7ee0c6]" onClick={() => { const next = addRoll(rolls, name, Date.now()); if (next !== rolls) { save(next); setName(""); } }}>Add</button>
      </div>
      <ul className="mt-2 space-y-2 text-xs">
        {rolls.map((roll) => {
          const progress = rollProgress(roll, shots);
          return (
            <li key={roll.id}>
              <div className="font-semibold">{roll.name} · {progress.done}/{progress.planned} done{progress.share == null ? "" : ` · ${Math.round(progress.share * 100)}%`}</div>
              <select className="mt-1 w-full rounded-lg bg-black/40 px-2 py-1" defaultValue="" aria-label={`Add a shot to ${roll.name}`} onChange={(event) => { if (event.target.value) save(assignShot(rolls, roll.id, event.target.value)); }}>
                <option value="">Add a shot</option>
                {shots.map((shot) => <option key={shot.id} value={shot.id}>{shot.title}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
