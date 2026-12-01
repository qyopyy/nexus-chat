"use client";

import { useEffect, useState } from "react";
import { addTripNote, overLimit, type TripNote } from "@/lib/mapNotebook";

const KEY = "nx.map.notes";

export default function TripNotes({ from, to, actualMin }: { from: string; to: string; actualMin: number | null }) {
  const [rows, setRows] = useState<TripNote[]>([]);
  const [note, setNote] = useState("");
  const [limit, setLimit] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
      if (Array.isArray(raw)) setRows(raw.filter((row): row is TripNote => !!row && typeof row.from === "string" && typeof row.to === "string"));
    } catch { /* ignore */ }
  }, []);
  return (
    <div className="space-y-2 rounded-xl bg-[var(--m-card)] px-3 py-2 text-xs">
      <div className="font-semibold">Trip notes</div>
      <p className="text-[var(--m-sub)]">A note stays with the two names. A limit is compared only when this journey already has a time.</p>
      <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" className="w-full rounded-lg bg-black/20 px-2 py-1" />
      <input value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="Minute limit (optional)" className="w-full rounded-lg bg-black/20 px-2 py-1" />
      <button type="button" className="font-semibold text-[var(--m-accent)]" onClick={() => {
        const parsed = limit.trim() ? Number(limit) : null;
        const result = addTripNote(rows, { from, to, note, limitMin: parsed, actualMin }, Date.now());
        setError(result.error);
        if (!result.error) {
          setRows(result.list);
          try { localStorage.setItem(KEY, JSON.stringify(result.list)); } catch { /* private mode */ }
          setNote("");
        }
      }}>Save note</button>
      {error && <p className="text-red-300">{error}</p>}
      <ul className="space-y-1 text-[var(--m-sub)]">
        {rows.slice(0, 4).map((row) => {
          const over = overLimit(row);
          return <li key={row.id}>{row.from} → {row.to}{row.note ? ` · ${row.note}` : ""}{over == null ? "" : over > 0 ? ` · ${over} min over` : " · inside the limit"}</li>;
        })}
      </ul>
    </div>
  );
}
