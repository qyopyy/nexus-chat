"use client";

import { useEffect } from "react";

type Sentinel = { release: () => Promise<void> };

/** Keeps the screen on while `active` (a live stream you're hosting or watching). Re-asks when the tab comes back. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let lock: Sentinel | null = null;
    let gone = false;
    const grab = () => {
      if (gone || document.hidden) return;
      nav.wakeLock!.request("screen").then(
        (l) => {
          if (gone) void l.release().catch(() => {});
          else lock = l;
        },
        () => {},
      );
    };
    grab();
    document.addEventListener("visibilitychange", grab);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", grab);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
