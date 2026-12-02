"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { START_STEPS, startProgress, toggleStep } from "@/lib/projectStart";

const KEY = "nx.project.start";

export default function Page() {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    try { setDone(JSON.parse(localStorage.getItem(KEY) || "[]") as string[]); } catch { setDone([]); }
  }, []);
  const progress = startProgress(done);
  const flip = (id: string) => {
    const next = toggleStep(done, id);
    setDone(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Setup list</h1>
        <p className="text-sm text-white/60">{progress.known} of {progress.total} done on this device.</p>
        <ul className="flex flex-col gap-2">
          {START_STEPS.map((step) => (
            <li key={step.id}>
              <label className="flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3">
                {step.label}
                <input type="checkbox" checked={done.includes(step.id)} onChange={() => flip(step.id)} />
              </label>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
