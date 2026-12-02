"use client";

import { useState } from "react";
import Link from "next/link";
import { saveProjectPrefs } from "@/lib/projectPrefs";

export default function Page() {
  const [accent, setAccent] = useState("teal");
  const [quietStart, setQuietStart] = useState("22");
  const [quietEnd, setQuietEnd] = useState("7");
  const [note, setNote] = useState("");
  const save = async () => {
    const result = await saveProjectPrefs({ accent, quietStart: Number(quietStart), quietEnd: Number(quietEnd) });
    setNote(result.error || "Saved.");
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Account prefs</h1>
        <p className="text-sm text-white/60">Saved on your account. Quiet hours use 0 to 23.</p>
        <label className="text-sm">Accent
          <select value={accent} onChange={(e) => setAccent(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2">
            <option value="teal">teal</option><option value="gold">gold</option><option value="violet">violet</option><option value="rose">rose</option>
          </select>
        </label>
        <label className="text-sm">Quiet start<input value={quietStart} onChange={(e) => setQuietStart(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <label className="text-sm">Quiet end<input value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <button type="button" onClick={() => void save()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Save</button>
        {note && <p className="text-sm text-amber-200">{note}</p>}
      </div>
    </main>
  );
}
