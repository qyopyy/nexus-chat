"use client";

import { useEffect, useState } from "react";
import { keepDraft, removeDraft, searchDrafts, togglePinned, type KeptDraft } from "@/lib/draftVault";

const KEY = "nx.chat.keptDrafts";

function read(): KeptDraft[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((row): row is KeptDraft => !!row && typeof row.text === "string" && typeof row.chatId === "string");
  } catch {
    return [];
  }
}

export default function DraftVaultCard() {
  const [rows, setRows] = useState<KeptDraft[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  useEffect(() => setRows(read()), []);
  const save = (next: KeptDraft[]) => {
    setRows(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const shown = searchDrafts(rows, query).slice(0, 8);
  return (
    <section className="mx-3 mb-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
      <button type="button" className="flex w-full items-center justify-between font-semibold" onClick={() => setOpen((value) => !value)}>
        Kept drafts
        <span className="text-xs text-sub">{rows.length}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-sub">Saves a copy you can find later. The line in the box is unchanged until you send it.</p>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Chat name" className="w-full rounded-lg bg-black/30 px-2 py-1 text-sm" />
          <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Draft to keep" className="w-full rounded-lg bg-black/30 px-2 py-1 text-sm" rows={2} />
          <button
            type="button"
            className="text-xs underline"
            onClick={() => {
              const next = keepDraft(rows, { chatId: title.trim().toLowerCase() || "notes", chatTitle: title || "Notes", text }, Date.now());
              if (next !== rows) { save(next); setText(""); }
            }}
          >
            Keep this draft
          </button>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search kept drafts" className="w-full rounded-lg bg-black/30 px-2 py-1 text-sm" />
          <ul className="space-y-1">
            {shown.map((row) => (
              <li key={row.id} className="text-xs">
                <button type="button" className="font-semibold" onClick={() => save(togglePinned(rows, row.id))}>{row.pinned ? "Pinned" : "Pin"}</button>
                <span> · {row.chatTitle}: {row.text.slice(0, 80)}</span>
                <button type="button" className="ml-2 underline" onClick={() => save(removeDraft(rows, row.id))}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
