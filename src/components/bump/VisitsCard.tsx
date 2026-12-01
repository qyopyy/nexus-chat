"use client";

import { useEffect, useState } from "react";
import { addVisit, type Visit } from "@/lib/wumpVisits";

const KEY = "nx.wump.visits";

export default function VisitsCard({ here }: { here: { lat: number; lng: number } | null }) {
  const [rows, setRows] = useState<Visit[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
      if (Array.isArray(raw)) setRows(raw.filter((row): row is Visit => !!row && typeof row.name === "string" && typeof row.day === "string"));
    } catch { /* ignore */ }
  }, []);
  const day = new Date().toISOString().slice(0, 10);
  return (
    <section className="rounded-2xl bg-side px-4 py-3 ring-1 ring-white/5">
      <h3 className="text-sm font-bold">Places you write down</h3>
      <p className="mt-1 text-[11px] text-sub">This is your own note. It does not follow a friend and it is not Find My.</p>
      <div className="mt-2 flex gap-2">
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Place" className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-1 text-sm" />
        <button type="button" className="text-xs font-semibold" onClick={() => {
          const result = addVisit(rows, { name, note, day, lat: here?.lat ?? null, lng: here?.lng ?? null }, Date.now());
          setError(result.error);
          if (!result.error) {
            setRows(result.list);
            try { localStorage.setItem(KEY, JSON.stringify(result.list)); } catch { /* private mode */ }
            setName("");
            setNote("");
          }
        }}>Save</button>
      </div>
      <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" className="mt-2 w-full rounded-lg bg-black/30 px-2 py-1 text-sm" />
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
      <ul className="mt-2 space-y-1 text-xs text-sub">
        {rows.slice(0, 5).map((row) => <li key={row.id}>{row.day} · {row.name}{row.note ? ` — ${row.note}` : ""}{row.lat == null ? "" : " · spot saved"}</li>)}
      </ul>
    </section>
  );
}
