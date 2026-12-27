"use client";

import { useEffect, useState } from "react";
import { reconnectNow, type LinkState } from "@/lib/reconnect";
import { useOutbox } from "@/lib/outbox";
import { useNetStatus } from "@/lib/netStatus";
import { connectionQuality, qualityLabel } from "@/lib/netCore";

export default function ConnectionBanner() {
  const [state, setState] = useState<LinkState>("live");
  const queued = useOutbox((s) => s.entries.length);
  const net = useNetStatus();
  const [slowDismissed, setSlowDismissed] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setState((e as CustomEvent<LinkState>).detail);
    window.addEventListener("nexus:link", on);
    return () => window.removeEventListener("nexus:link", on);
  }, []);
  if (state === "live") {
    // Slow-connection pill (1.104.0): the link is up but poor — say so
    // once, quietly, and note that anything sent now queues in the
    // outbox and goes out on its own when the link improves.
    const quality = connectionQuality(net);
    if (quality !== "slow" || slowDismissed) return null;
    return (
      <div role="status" className="fixed inset-x-0 bottom-3 z-[80] flex justify-center px-3" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center gap-2 rounded-full bg-black/85 py-1.5 pr-1.5 pl-3.5 text-xs font-semibold text-white shadow-xl ring-1 ring-white/15 backdrop-blur-md">
          <span aria-hidden="true">🐢</span>
          <span>
            {qualityLabel(quality)} connection{queued > 0 ? ` — ${queued} message${queued === 1 ? "" : "s"} queued, sending when it improves` : " — messages will queue and send on their own"}
          </span>
          <button type="button" onClick={() => setSlowDismissed(true)} className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold active:scale-95" aria-label="Dismiss slow connection notice">
            OK
          </button>
        </div>
      </div>
    );
  }
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[80] border-b border-white/10 bg-black/85 px-3 py-2 text-center text-xs font-bold text-white backdrop-blur-md" style={{ paddingTop: "max(8px, env(safe-area-inset-top))" }}>
      {state === "offline" ? "You are offline. Nexus will reconnect when the network is back." : "Connection dropped. Reconnecting…"}
      {queued > 0 && <span className="ml-2 font-semibold text-white/70">{queued} queued message{queued === 1 ? "" : "s"} will send automatically.</span>}
      <button type="button" onClick={() => reconnectNow()} className="ml-3 rounded-full bg-white px-3 py-1.5 text-[11px] font-black text-black active:scale-95">Reconnect</button>
    </div>
  );
}
