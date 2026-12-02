"use client";

import { useState } from "react";
import Link from "next/link";
import { saveAudit } from "@/lib/projectAudit";

export default function Page() {
  const [action, setAction] = useState("prefs");
  const [detail, setDetail] = useState("");
  const [note, setNote] = useState("");
  const save = async () => {
    const result = await saveAudit({ action, detail });
    setNote(result.error || "Saved.");
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Your log</h1>
        <p className="text-sm text-white/60">A row only you can read. Use it when you change a Project setting.</p>
        <label className="text-sm">Action<select value={action} onChange={(e) => setAction(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2"><option>prefs</option><option>bookmark</option><option>status</option><option>reply</option><option>label</option><option>later</option><option>mute</option><option>report</option></select></label>
        <label className="text-sm">Detail<input value={detail} onChange={(e) => setDetail(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <button type="button" onClick={() => void save()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Save</button>
        {note && <p className="text-sm text-amber-200">{note}</p>}
      </div>
    </main>
  );
}
