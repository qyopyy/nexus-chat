"use client";

import { useState } from "react";
import Link from "next/link";
import { matchShortcut } from "@/lib/projectShortcuts";

export default function Page() {
  const [query, setQuery] = useState("");
  const rows = matchShortcut(query);
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Shortcuts</h1>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter" className="rounded-xl bg-black/40 px-3 py-2" />
        <ul className="flex flex-col gap-2">
          {rows.map((item) => (
            <li key={item.keys} className="flex items-center justify-between gap-3 rounded-2xl bg-white/5 px-4 py-3">
              <span>{item.does}</span>
              <kbd className="shrink-0 rounded-lg bg-white px-2 py-1 text-xs font-bold text-black">{item.keys}</kbd>
            </li>
          ))}
          {rows.length === 0 && <li className="text-sm text-white/50">No shortcut matches that.</li>}
        </ul>
      </div>
    </main>
  );
}
