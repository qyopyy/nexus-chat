"use client";

import { needsCallback } from "@/lib/callBack";

export default function CallbackCard({ recents }: { recents: { who: string; name: string; at: number; dir: "in" | "out" }[] }) {
  const waiting = needsCallback(recents);
  if (!waiting.length) return null;
  return (
    <section className="px-4 pb-2 text-xs text-white/70">
      <div className="font-semibold text-white/90">Call back</div>
      <ul className="mt-1 space-y-1">
        {waiting.slice(0, 5).map((row) => <li key={row.who}>{row.name} called, and there is no later outgoing call to them on this device.</li>)}
      </ul>
    </section>
  );
}
