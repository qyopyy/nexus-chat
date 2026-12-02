"use client";

import { useState } from "react";
import Link from "next/link";
import { saveLabel } from "@/lib/projectLabels";

export default function Page() {
  const [conversationId, setConversationId] = useState("");
  const [label, setLabel] = useState("");
  const [color, setColor] = useState("teal");
  const [note, setNote] = useState("");
  const save = async () => {
    const result = await saveLabel({ conversationId, label, color });
    setNote(result.error || "Saved.");
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Chat labels</h1>
        <p className="text-sm text-white/60">The label is saved only if you are in that conversation.</p>
        <label className="text-sm">Conversation id<input value={conversationId} onChange={(e) => setConversationId(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <label className="text-sm">Label<input value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <label className="text-sm">Color<select value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2"><option>slate</option><option>teal</option><option>gold</option><option>rose</option><option>violet</option></select></label>
        <button type="button" onClick={() => void save()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Save</button>
        {note && <p className="text-sm text-amber-200">{note}</p>}
      </div>
    </main>
  );
}
