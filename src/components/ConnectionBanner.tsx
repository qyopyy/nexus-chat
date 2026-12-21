"use client";

import { useEffect, useState } from "react";
import { reconnectNow, type LinkState } from "@/lib/reconnect";
import { useOutbox } from "@/lib/outbox";

export default function ConnectionBanner() {
  const [state, setState] = useState<LinkState>("live");
  const queued = useOutbox((s) => s.entries.length);
  useEffect(() => {
    const on = (e: Event) => setState((e as CustomEvent<LinkState>).detail);
    window.addEventListener("nexus:link", on);
    return () => window.removeEventListener("nexus:link", on);
  }, []);
  if (state === "live") return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[80] border-b border-white/10 bg-black/85 px-3 py-2 text-center text-xs font-bold text-white backdrop-blur-md" style={{ paddingTop: "max(8px, env(safe-area-inset-top))" }}>
      {state === "offline" ? "You are offline. Nexus will reconnect when the network is back." : "Connection dropped. Reconnecting…"}
      {queued > 0 && <span className="ml-2 font-semibold text-white/70">{queued} queued message{queued === 1 ? "" : "s"} will send automatically.</span>}
      <button type="button" onClick={() => reconnectNow()} className="ml-3 rounded-full bg-white px-3 py-1.5 text-[11px] font-black text-black active:scale-95">Reconnect</button>
    </div>
  );
}
