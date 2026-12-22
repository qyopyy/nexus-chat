"use client";

import { useState, type ReactNode } from "react";
import { Package, ChevronRight, MapPin, Smartphone, Zap } from "lucide-react";
import { useDeviceBar } from "./useDeviceBar";
import DeviceSheet from "./DeviceSheet";
import { clampPct, ringTone, tempText, weatherText, type RingTone } from "@/lib/deviceBar";
import { cn } from "@/lib/utils";

const COLOR: Record<RingTone, string> = { none: "transparent", green: "#63d36a", orange: "#ffb340", red: "#ff453a" };

/** One battery ring: arc = percent, bolt on top while charging, grey when there is no reading. */
export function Ring({ pct, charging, children, className }: { pct: number | null; charging?: boolean; children: ReactNode; className?: string }) {
  const v = clampPct(pct);
  const C = 2 * Math.PI * 42;
  return (
    <div className={cn("relative grid size-[3.6rem] place-items-center", className)}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="9" />
        {v != null && <circle cx="50" cy="50" r="42" fill="none" stroke={COLOR[ringTone(v)]} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(C * v) / 100} ${C}`} />}
      </svg>
      {charging && v != null && (
        <span className="absolute -top-0.5 left-1/2 grid size-[1.1rem] -translate-x-1/2 place-items-center rounded-full bg-black text-white">
          <Zap className="size-3 fill-current" />
        </span>
      )}
      <span className="relative text-txt">{children}</span>
    </div>
  );
}

function Slot({ pct, charging, icon, label, stale }: { pct: number | null; charging?: boolean; icon: ReactNode; label: string; stale?: boolean }) {
  const v = clampPct(pct);
  return (
    <div className="flex min-w-0 flex-col items-center gap-1" aria-label={`${label} ${v == null ? "unavailable" : v + " percent"}${stale ? " (stale reading)" : ""}`}>
      <Ring pct={v} charging={charging}>
        {icon}
      </Ring>
      <span className={cn("text-sm font-semibold tabular-nums", stale && "text-[#ffb340]")}>{v == null ? "—" : `${v}%`}</span>
      {stale && v != null && <span className="text-[0.6rem] font-bold tracking-wide text-[#ffb340] uppercase">stale</span>}
    </div>
  );
}

const Bud = ({ side }: { side: "L" | "R" }) => (
  <span className="flex flex-col items-center leading-none">
    <svg viewBox="0 0 24 24" className="size-[1.35rem]" fill="currentColor" aria-hidden>
      <path d="M12 2.5c-3 0-5.2 2.2-5.2 5 0 2 1.1 3.5 2.6 4.3v7.2a2.6 2.6 0 0 0 5.2 0v-7.2c1.5-.8 2.6-2.3 2.6-4.3 0-2.8-2.2-5-5.2-5Z" opacity={side === "L" ? 1 : 0.95} transform={side === "R" ? "translate(24 0) scale(-1 1)" : undefined} />
    </svg>
    <span className="text-[0.6rem] font-bold">{side}</span>
  </span>
);

/** Home: phone + AirPods (left, right, case) batteries, where the phone is and the weather there. Tap for details. */
export default function DeviceBar() {
  const d = useDeviceBar();
  const [open, setOpen] = useState(false);
  if (!d.userId) return null;
  const phone = d.phone;
  const wx = d.weather ? weatherText(d.weather.code, d.weather.isDay) : null;
  const fresh = !!phone && d.now - Date.parse(phone.last_seen) < 3 * 60_000;
  const a = d.airpods;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mx-3 mt-1 mb-2 block w-[calc(100%-1.5rem)] rounded-2xl bg-rail px-3 py-2.5 text-left transition active:scale-[.99]" aria-label="Open device details">
        <div className="flex items-center gap-2 text-xs text-sub">
          <MapPin className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{d.place || (phone ? (phone.lat != null ? "Locating…" : "Location off") : "No phone linked yet")}</span>
          {d.weather && wx && (
            <span className="shrink-0 font-semibold text-txt" title={wx.text}>
              {wx.icon} {tempText(d.weather.tempC, d.prefs.fahrenheit)}
            </span>
          )}
          <span className={cn("size-1.5 shrink-0 rounded-full", fresh ? "bg-[#63d36a]" : "bg-sub/50")} title={fresh ? "Online" : "Offline"} />
          <ChevronRight className="size-3.5 shrink-0" />
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1">
          <Slot pct={d.batteryReading?.pct ?? null} charging={phone?.charging} stale={d.batteryState === "stale"} icon={<Smartphone className="size-[1.4rem]" strokeWidth={2.2} />} label="Phone" />
          <Slot pct={a?.battery_l ?? null} icon={<Bud side="L" />} label="Left AirPod" />
          <Slot pct={a?.battery_r ?? null} icon={<Bud side="R" />} label="Right AirPod" />
          <Slot pct={a?.battery_c ?? null} icon={<Package className="size-[1.4rem]" strokeWidth={2.2} />} label="AirPods case" />
        </div>
      </button>
      {open && <DeviceSheet d={d} onClose={() => setOpen(false)} />}
    </>
  );
}
