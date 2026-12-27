"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { newYearState, newYearTickMs, type NewYearState } from "@/lib/newYear";
import { playFireworkSound } from "@/lib/newYearSound";
import { prefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";

/**
 * New Year countdown pill (1.107.0). Took the place of the Christmas
 * countdown pill, and unlike it shows on every theme while the season runs
 * (26 December to 2 January): days and hours to midnight, then minutes and
 * seconds, then "Happy New Year".
 *
 * Two variants share one dismiss state:
 *  - "floating": the desktop pill, fixed under the header.
 *  - "inline": in flow inside the mobile shell, under the site banner, so it
 *    never sits on top of a page title.
 *
 * Tapping the words sends up fireworks: NewYearFx listens for the
 * `nexus:fireworks` event (it owns the canvas).
 */
const FX_KEY = "nexus.newyear.fx";

export const useNewYear = create<{ fx: boolean; dismissed: boolean; setFx: (on: boolean) => void; dismiss: () => void }>((set) => ({
  // The countdown and the fireworks are on unless switched off in Settings → Appearance; kept on this device.
  fx: (() => {
    try {
      return typeof window === "undefined" || window.localStorage.getItem(FX_KEY) !== "off";
    } catch {
      return true;
    }
  })(),
  dismissed: false,
  setFx: (on) => {
    try {
      window.localStorage.setItem(FX_KEY, on ? "on" : "off");
    } catch {
      /* storage is off: the choice holds for this visit */
    }
    set({ fx: on });
  },
  dismiss: () => set({ dismissed: true }),
}));

export const FIREWORKS_EVENT = "nexus:fireworks";

/** Where the countdown stands, refreshed when its words are due to change. Null until the page is in the browser. */
export function useNewYearClock(): NewYearState | null {
  const [state, setState] = useState<NewYearState | null>(null);
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const now = new Date();
      const next = newYearState(now);
      setState(next);
      timer = window.setTimeout(tick, newYearTickMs(next, now));
    };
    tick();
    // a phone woken from sleep is late for its timer: catch up at once
    const wake = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      tick();
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  return state;
}

export default function NewYearCountdownPill({ variant }: { variant: "floating" | "inline" }) {
  const fx = useNewYear((s) => s.fx);
  const dismissed = useNewYear((s) => s.dismissed);
  const dismiss = useNewYear((s) => s.dismiss);
  const state = useNewYearClock();
  if (!state || state.phase === "off" || !fx || dismissed) return null;

  // a tap sends up fireworks, and is heard: the sound follows the app's "UI sounds" setting and volume
  const launch = () => {
    window.dispatchEvent(new Event(FIREWORKS_EVENT));
    const p = prefs();
    if (p.uiSounds) playFireworkSound(p.uiVolume);
  };

  const chip = (
    <>
      <button type="button" title="Send up fireworks" className="cursor-pointer tabular-nums" onClick={launch}>
        {state.label}
      </button>
      <button type="button" aria-label="Hide the New Year countdown" className="grid size-4 cursor-pointer place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" onClick={dismiss}>
        ×
      </button>
    </>
  );
  const chipCls = "flex items-center gap-0.5 rounded-full border border-line bg-panel/85 py-0.5 pr-0.5 pl-2 text-[10px] leading-none font-semibold whitespace-nowrap text-txt shadow-md backdrop-blur";

  if (variant === "inline") {
    return (
      <div className="flex justify-center px-3 pt-2 md:hidden" data-newyear-pill="inline">
        <div className={chipCls}>{chip}</div>
      </div>
    );
  }
  return (
    <div className={cn(chipCls, "fixed left-1/2 z-30 -translate-x-1/2 max-md:hidden")} style={{ top: "calc(env(safe-area-inset-top, 0px) + 3.25rem)" }} data-newyear-pill="floating">
      {chip}
    </div>
  );
}
