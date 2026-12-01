"use client";

import { useEffect, useState } from "react";
import { clipQuote, searchClips, type ResearchClip } from "@/lib/browserResearch";

const KEY = "nx.browser.research";

export default function ResearchCard({ source }: { source: { url: string; title: string; paragraphs: string[] } | null }) {
  const [rows, setRows] = useState<ResearchClip[]>([]);
  const [quote, setQuote] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
      if (Array.isArray(raw)) setRows(raw.filter((row): row is ResearchClip => !!row && typeof row.quote === "string" && typeof row.url === "string"));
    } catch { /* ignore */ }
  }, []);
  const save = (next: ResearchClip[]) => {
    setRows(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  return (
    <section className="mt-8 w-full text-left">
      <h2 className="mb-2 text-xs font-bold tracking-wide text-white/45 uppercase">Research clips</h2>
      <p className="text-sm text-white/40">A clip is saved only when the words are in the article you have open.</p>
      {source && (
        <div className="mt-2 space-y-2">
          <textarea value={quote} onChange={(event) => setQuote(event.target.value)} placeholder="Paste a sentence from this article" className="w-full rounded-xl bg-white/5 px-3 py-2 text-sm" rows={2} />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Your note" className="w-full rounded-xl bg-white/5 px-3 py-2 text-sm" />
          <button type="button" className="text-xs text-[#7ee0c6]" onClick={() => {
            const result = clipQuote(rows, source, quote, note, Date.now());
            setError(result.error);
            if (!result.error) { save(result.list); setQuote(""); setNote(""); }
          }}>Save clip</button>
          {error && <p className="text-xs text-red-300">{error}</p>}
        </div>
      )}
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search clips" className="mt-3 w-full rounded-xl bg-white/5 px-3 py-2 text-sm" />
      <ul className="mt-2 space-y-2">
        {searchClips(rows, query).slice(0, 6).map((row) => (
          <li key={row.id} className="text-sm">
            <div className="text-white/80">“{row.quote}”</div>
            <div className="text-xs text-white/40">{row.title}{row.note ? ` · ${row.note}` : ""}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
