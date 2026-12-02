"use client";

import { useState } from "react";
import Link from "next/link";
import { saveStatus } from "@/lib/projectStatusText";

export default function Page() {
  const [emoji, setEmoji] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const save = async () => {
    const result = await saveStatus({ emoji, text });
    setNote(result.error || "Saved.");
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Status</h1>
        <p className="text-sm text-white/60">Signed-in people can read this line. Only you can change it.</p>
        <label className="text-sm">Emoji<input value={emoji} onChange={(e) => setEmoji(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <label className="text-sm">Status<input value={text} onChange={(e) => setText(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <button type="button" onClick={() => void save()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Save</button>
        {note && <p className="text-sm text-amber-200">{note}</p>}
      </div>
    </main>
  );
}
