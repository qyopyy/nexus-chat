"use client";

import { useState } from "react";
import type { TeslaVehicle } from "@/lib/teslaFleet";
import { batteryBand, carMotion, carStatusLine, comfortLine, lowBatteryMessage, motionLabel } from "@/lib/wumpTesla";

/** Compact Tesla reading on the Wump map. The same lines appear on the car screen. */
export default function WumpTeslaCard({ car, large, onShow }: { car: TeslaVehicle; large: boolean; onShow?: () => void }) {
  const [copied, setCopied] = useState(false);
  const motion = motionLabel(carMotion(car));
  const comfort = comfortLine(car);
  const low = lowBatteryMessage(car);
  const band = batteryBand(car);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(carStatusLine(car));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className={
        large
          ? "pointer-events-auto max-w-xl rounded-3xl bg-black/92 px-4 py-3 text-white shadow-xl ring-1 ring-white/40"
          : "pointer-events-auto max-w-[16rem] rounded-2xl bg-white/95 px-3 py-2 text-slate-800 shadow-lg ring-1 ring-black/10"
      }
    >
      <div className="flex items-start gap-2">
        <div className={`grid shrink-0 place-items-center rounded-full bg-[#e11d2e] font-black text-white ${large ? "size-12 text-xl" : "size-8 text-sm"}`}>T</div>
        <div className="min-w-0 flex-1">
          <div className={large ? "truncate text-xl font-black" : "truncate text-sm font-black"}>{car.name}</div>
          <div className={large ? "text-lg font-semibold text-white/80" : "text-[11px] font-semibold text-slate-500"}>
            {car.battery != null ? `${car.battery}%` : motion}
            {car.rangeKm != null ? ` · ${car.rangeKm} km` : ""}
            {` · ${motion}`}
          </div>
        </div>
      </div>
      {comfort ? <p className={large ? "mt-2 text-base font-semibold" : "mt-1 text-[11px] font-semibold text-slate-600"}>{comfort}</p> : null}
      {low ? (
        <p className={large ? "mt-2 text-base font-bold text-[#f0b232]" : "mt-1 text-[11px] font-bold text-amber-700"}>{low}</p>
      ) : band === "high" ? (
        <p className={large ? "mt-2 text-base font-semibold text-[#3ddc84]" : "mt-1 text-[11px] font-semibold text-emerald-700"}>Battery is high.</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {onShow && car.lat != null && car.lng != null ? (
          <button type="button" onClick={onShow} className={large ? "min-h-14 rounded-full bg-white px-5 text-base font-bold text-black" : "rounded-full bg-slate-900 px-3 py-1 text-[11px] font-bold text-white"}>
            Show car
          </button>
        ) : null}
        <a href="/tesla" className={large ? "grid min-h-14 place-items-center rounded-full bg-white/15 px-5 text-base font-bold" : "rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700"}>
          Car screen
        </a>
        <button type="button" onClick={() => void copy()} className={large ? "min-h-14 rounded-full bg-white/15 px-5 text-base font-bold" : "rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700"}>
          {copied ? "Copied" : "Copy status"}
        </button>
      </div>
    </div>
  );
}
