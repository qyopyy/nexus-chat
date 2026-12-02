"use client";

import { useState } from "react";
import Link from "next/link";
import { ACCENTS, accentById } from "@/lib/projectThemes";

export default function Page() {
  const [id, setId] = useState("teal");
  const accent = accentById(id);
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Accent</h1>
        <div className="h-16 rounded-2xl" style={{ background: accent.hex }} />
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map((item) => (
            <button key={item.id} type="button" onClick={() => setId(item.id)} className="rounded-full px-3 py-1.5 text-xs font-bold" style={{ background: item.id === id ? item.hex : "rgba(255,255,255,.08)", color: item.id === id ? "#000" : "#fff" }}>{item.id}</button>
          ))}
        </div>
      </div>
    </main>
  );
}
