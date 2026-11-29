"use client";

import { Compass, Crosshair, Map as MapIcon, Volume2, VolumeX, X } from "lucide-react";
import type { Upcoming } from "@/lib/navCore";
import { cn } from "@/lib/utils";
import ManeuverIcon from "./ManeuverIcon";

export type NavHudProps = {
  next: Upcoming;
  then: Upcoming | null;
  distText: (m: number) => string;
  eta: string;
  minutes: string;
  left: string;
  speed: { value: number; unit: string };
  voice: boolean;
  following: boolean;
  rerouting: boolean;
  demo: number | null;
  headingUp: boolean;
  mapHeading: number;
  onEnd: () => void;
  onVoice: () => void;
  onFollow: () => void;
  onCompass: () => void;
  onDemoSpeed: () => void;
};

const glass = "bg-[var(--m-ctrl)] text-[var(--m-txt)] shadow-xl ring-1 ring-white/10 backdrop-blur-xl";

/** Apple-Maps-style driving screen chrome: instruction card on top, trip bar at the bottom. */
export default function NavHud(p: NavHudProps) {
  const big = p.next.arrive ? "Arrive" : p.distText(p.next.distance);
  return (
    <>
      {/* instruction */}
      <div className="pointer-events-none absolute inset-x-3 z-[620]" style={{ top: "calc(env(safe-area-inset-top) + 10px)" }}>
        <div
          className="pointer-events-auto overflow-hidden rounded-[26px] text-white shadow-2xl ring-1 ring-white/15"
          style={{ background: "linear-gradient(135deg, var(--m-accent2), color-mix(in srgb, var(--m-accent2) 45%, #020617))", "--m-banner": "var(--m-accent2)" } as React.CSSProperties}
        >
          <div className="flex items-center gap-3 px-4 py-3">
            <ManeuverIcon kind={p.next.kind} size={58} className="shrink-0 text-white" />
            <div className="min-w-0 flex-1">
              <div className="text-[34px] leading-none font-bold tracking-tight tabular-nums">{big}</div>
              <div className="mt-1 line-clamp-2 text-[17px] leading-tight font-semibold text-white/95">{p.rerouting ? "Rerouting…" : p.next.text}</div>
            </div>
          </div>
          {p.then && !p.rerouting && (
            <div className="flex items-center gap-2 border-t border-white/15 bg-black/20 px-4 py-1.5 text-sm font-semibold text-white/90">
              Then <ManeuverIcon kind={p.then.kind} size={22} className="text-white" />
              <span className="min-w-0 flex-1 truncate font-medium text-white/80">{p.then.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* right controls */}
      <div className="absolute right-3 z-[620] flex flex-col gap-2" style={{ top: "calc(env(safe-area-inset-top) + 10px + 9.2rem)" }}>
        <button type="button" onClick={p.onCompass} aria-label={p.headingUp ? "Switch to north up" : "Switch to heading up"} className={cn("grid size-11 place-items-center rounded-full active:scale-95", glass)}>
          <Compass className="size-5 text-[var(--m-accent)] transition-transform" style={{ transform: `rotate(${p.headingUp ? -p.mapHeading + 45 : 45}deg)` }} />
        </button>
        <button type="button" onClick={p.onVoice} aria-label={p.voice ? "Mute voice" : "Unmute voice"} className={cn("grid size-11 place-items-center rounded-full active:scale-95", glass)}>
          {p.voice ? <Volume2 className="size-5" /> : <VolumeX className="size-5 text-[var(--m-faint)]" />}
        </button>
        <button type="button" onClick={p.onFollow} aria-label={p.following ? "Route overview" : "Resume following"} className={cn("grid size-11 place-items-center rounded-full active:scale-95", glass)}>
          {p.following ? <MapIcon className="size-5" /> : <Crosshair className="size-5 text-[var(--m-accent)]" />}
        </button>
      </div>

      {/* speed */}
      <div className={cn("absolute left-3 z-[620] grid size-[68px] place-items-center rounded-full text-center", glass)} style={{ bottom: "calc(env(safe-area-inset-bottom) + 106px)" }}>
        <div>
          <div className="text-2xl leading-none font-bold tabular-nums">{p.speed.value}</div>
          <div className="mt-0.5 text-[10px] font-semibold tracking-wide text-[var(--m-sub)] uppercase">{p.speed.unit}</div>
        </div>
      </div>

      {p.demo !== null && (
        <button type="button" onClick={p.onDemoSpeed} className="absolute left-1/2 z-[620] -translate-x-1/2 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-black shadow-lg active:scale-95" style={{ bottom: "calc(env(safe-area-inset-bottom) + 112px)" }}>
          Demo ×{p.demo} · tap for faster
        </button>
      )}

      {/* trip bar */}
      <div className="absolute inset-x-3 z-[620]" style={{ bottom: "calc(env(safe-area-inset-bottom) + 10px)" }}>
        <div className={cn("flex items-center gap-2 rounded-[26px] px-5 py-3", glass)}>
          <div className="grid min-w-0 flex-1 grid-cols-3 text-center">
            <Stat value={p.eta} label="arrival" />
            <Stat value={p.minutes} label="time" />
            <Stat value={p.left} label="left" />
          </div>
          <button type="button" onClick={p.onEnd} className="flex h-12 items-center gap-1.5 rounded-full bg-[#ff453a] px-5 text-base font-bold text-white shadow-lg active:scale-95">
            <X className="size-4" /> End
          </button>
        </div>
      </div>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[22px] leading-tight font-bold tabular-nums text-[#34d399]">{value}</div>
      <div className="text-[11px] font-medium tracking-wide text-[var(--m-sub)] uppercase">{label}</div>
    </div>
  );
}
