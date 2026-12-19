"use client";

import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";

export default function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-[60] flex w-[min(92vw,24rem)] -translate-x-1/2 flex-col items-center gap-2 sm:bottom-24">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "animate-pop w-full rounded-2xl px-4 py-2.5 text-center text-sm font-medium shadow-xl ring-1 ring-white/10",
            t.kind === "error" ? "bg-dnd text-white" : t.kind === "success" ? "bg-ok text-white" : "bg-panel text-txt",
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
