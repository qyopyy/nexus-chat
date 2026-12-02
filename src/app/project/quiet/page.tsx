"use client";

import { useState } from "react";
import Link from "next/link";
import { quietCovers } from "@/lib/projectQuiet";

export default function Page() {
  const [start, setStart] = useState(22);
  const [end, setEnd] = useState(7);
  const hour = new Date().getHours();
  const on = quietCovers(hour, start, end);
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Quiet hours</h1>
        <p className="text-sm text-white/70">This hour on this device is {hour}:00. {on ? "That is inside the window." : "That is outside the window."}</p>
        <label className="text-sm">Start hour
          <input type="number" min={0} max={23} value={start} onChange={(e) => setStart(Number(e.target.value))} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" />
        </label>
        <label className="text-sm">End hour
          <input type="number" min={0} max={23} value={end} onChange={(e) => setEnd(Number(e.target.value))} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" />
        </label>
      </div>
    </main>
  );
}
