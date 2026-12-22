"use client";

import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { pendingUpdateBuild, reloadToUpdate } from "@/lib/liveUpdate";

/**
 * "Update available — refresh when ready" (1.42.0 gentle updates).
 * Appears seconds after a deploy (Supabase Realtime / version poll) and
 * NEVER applies anything by itself: the update lands only when the user
 * taps Refresh — and even that tap defers politely during a call, screen
 * share, recording, upload or unsent queue.
 */
export default function UpdateReadyPill() {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (pendingUpdateBuild()) setReady(true);
    const on = () => {
      setReady(true);
      setHidden(false);
      setNote(null);
    };
    const onDeferred = (e: Event) => {
      setReady(true);
      setHidden(false);
      setNote((e as CustomEvent<{ message?: string }>).detail?.message ?? "Update saved for later — refresh when ready.");
    };
    window.addEventListener("nexus:update-ready", on);
    window.addEventListener("nexus:update-deferred", onDeferred);
    return () => {
      window.removeEventListener("nexus:update-ready", on);
      window.removeEventListener("nexus:update-deferred", onDeferred);
    };
  }, []);
  if (!ready || hidden) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(.75rem,env(safe-area-inset-top))] z-[120] flex justify-center px-3">
      <div className="pointer-events-auto flex animate-pop items-center gap-2 rounded-full bg-accent py-1.5 pr-1.5 pl-4 text-sm font-semibold text-white shadow-2xl ring-1 ring-white/20">
        ✨ {note ?? "Update available — refresh when ready"}
        <button
          onClick={() => {
            if (!reloadToUpdate()) setNote("Still busy — the update stays saved until you're free.");
          }}
          className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black active:scale-95"
        >
          <RefreshCw className="size-3.5" /> Refresh
        </button>
        <button onClick={() => setHidden(true)} className="grid size-7 place-items-center rounded-full hover:bg-white/15" aria-label="Later">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
