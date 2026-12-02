"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

const LINKS = [
  ["Release notes", "/project/notes"],
  ["Shortcuts", "/project/shortcuts"],
  ["Setup list", "/project/start"],
  ["Quiet hours", "/project/quiet"],
  ["Link check", "/project/safety"],
  ["This device", "/project/devices"],
  ["Accent", "/project/themes"],
  ["Export", "/project/export"],
  ["Digest", "/project/digest"],
  ["Account prefs", "/project/prefs"],
  ["Bookmarks", "/project/bookmarks"],
  ["Status", "/project/status"],
  ["Saved replies", "/project/replies"],
  ["Chat labels", "/project/labels"],
  ["Read later", "/project/later"],
  ["Mutes", "/project/mutes"],
  ["Link reports", "/project/reports"],
  ["Your log", "/project/audit"],
  ["What is stored", "/project/privacy"],
] as const;

export default function Page() {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => LINKS.filter(([title]) => title.toLowerCase().includes(query.trim().toLowerCase())), [query]);
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Find a tool</h1>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Quiet, status, mute" className="rounded-xl bg-black/40 px-3 py-2" />
        <ul className="flex flex-col gap-2">
          {rows.map(([title, href]) => <li key={href}><Link href={href} className="block rounded-2xl bg-white/5 px-4 py-3 font-bold">{title}</Link></li>)}
        </ul>
      </div>
    </main>
  );
}
