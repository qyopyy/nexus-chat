"use client";

import { useMemo } from "react";
import { create } from "zustand";
import { useAppearance } from "@/store/appearance";
import { CHRISTMAS_THEME_ID, christmasCountdown } from "@/lib/winter";
import { cn } from "@/lib/utils";

/**
 * Christmas countdown pill (extracted from ChristmasFx in 1.49.0).
 *
 * Two variants share one dismiss state:
 *  - "floating": the desktop pill, fixed under the header (unchanged look).
 *  - "inline": rendered in-flow inside the mobile shell, directly under the
 *    site banner — on phones the floating pill used to hover OVER the page
 *    headers (Chats / My Servers / You) and collide with their titles, so on
 *    mobile it now sits in the layout like everything else.
 *
 * Tapping the label fires a snow burst: ChristmasFx listens for the
 * `nexus:snow-burst` event and runs the burst + jingle (it owns the canvas).
 */
const usePillDismiss = create<{ dismissed: boolean; dismiss: () => void }>((set) => ({
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}));

export const SNOW_BURST_EVENT = "nexus:snow-burst";

export default function ChristmasCountdownPill({ variant }: { variant: "floating" | "inline" }) {
  const theme = useAppearance((s) => s.theme);
  const dismissed = usePillDismiss((s) => s.dismissed);
  const dismiss = usePillDismiss((s) => s.dismiss);
  const countdown = useMemo(() => christmasCountdown(), []);
  if (theme !== CHRISTMAS_THEME_ID || dismissed) return null;

  const chip = (
    <>
      <button type="button" title="Snow burst" className="cursor-pointer" onClick={() => window.dispatchEvent(new Event(SNOW_BURST_EVENT))}>
        {countdown.label}
      </button>
      <button type="button" aria-label="Hide Christmas countdown" className="grid size-4 cursor-pointer place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" onClick={dismiss}>
        ×
      </button>
    </>
  );
  const chipCls = "flex items-center gap-0.5 rounded-full border border-line bg-panel/85 py-0.5 pr-0.5 pl-2 text-[10px] leading-none font-semibold whitespace-nowrap text-txt shadow-md backdrop-blur";

  if (variant === "inline") {
    return (
      <div className="flex justify-center px-3 pt-2 md:hidden">
        <div className={chipCls}>{chip}</div>
      </div>
    );
  }
  return (
    <div className={cn(chipCls, "fixed left-1/2 z-30 -translate-x-1/2 max-md:hidden")} style={{ top: "calc(env(safe-area-inset-top, 0px) + 3.25rem)" }}>
      {chip}
    </div>
  );
}
