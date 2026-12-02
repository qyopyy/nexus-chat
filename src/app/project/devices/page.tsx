"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cleanDeviceName } from "@/lib/projectDevices";

const KEY = "nx.project.device";

export default function Page() {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState("");
  useEffect(() => { try { setSaved(localStorage.getItem(KEY) || ""); } catch { setSaved(""); } }, []);
  const save = () => {
    const next = cleanDeviceName(name);
    if (!next) return;
    setSaved(next);
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">This device</h1>
        <p className="text-sm text-white/60">{saved ? `Saved on this browser as ${saved}.` : "No name saved on this browser yet."}</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kitchen iPad" className="rounded-xl bg-black/40 px-3 py-2" />
        <button type="button" onClick={save} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Save on this device</button>
      </div>
    </main>
  );
}
