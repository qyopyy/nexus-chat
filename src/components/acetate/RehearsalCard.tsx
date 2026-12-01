"use client";

import { rehearsalPlan, rehearsalText } from "@/lib/acetateRehearsal";
import { useAcetatePlayer } from "@/lib/acetatePlayer";

export default function RehearsalCard() {
  const queue = useAcetatePlayer((state) => state.queue);
  if (!queue.length) return null;
  const plan = rehearsalPlan(queue.map((item) => ({ title: item.title, durationSec: item.duration })));
  const text = rehearsalText(plan);
  return (
    <section className="mb-4 rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--ac-card, #17140f)" }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Rehearsal</h2>
        <button type="button" className="text-xs underline" onClick={() => void navigator.clipboard?.writeText(text)}>Copy</button>
      </div>
      <pre className="mt-2 whitespace-pre-wrap font-sans">{text}</pre>
    </section>
  );
}
