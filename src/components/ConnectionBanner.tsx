"use client";

import { useEffect, useState } from "react";
import { reconnectNow, type LinkState } from "@/lib/reconnect";

export default function ConnectionBanner() {
  const [state, setState] = useState<LinkState>("live");
  useEffect(() => {
    const on = (e: Event) => setState((e as CustomEvent<LinkState>).detail);
    window.addEventListener("nexus:link", on);
    return () => window.removeEventListener("nexus:link", on);
  }, []);
  if (state === "live") return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[80] bg-black/80 px-3 py-2 text-center text-xs font-bold text-white" style={{ paddingTop: "max(8px, env(safe-area-inset-top))" }}>
      {state === "offline" ? "You are offline. Nexus will reconnect when the network is back." : "Connection dropped. Reconnecting…"}
      <button type="button" onClick={() => reconnectNow()} className="ml-3 rounded-full bg-white px-3 py-1 text-[11px] font-black text-black">Reconnect</button>
    </div>
  );
}
