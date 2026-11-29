"use client";

import { POWERTRAINS, ROUTE_BIASES, type EvPrefs, type Powertrain, type RouteBias } from "@/lib/energy";
import { cn } from "@/lib/utils";

const BATTERIES = [30, 40, 60, 77, 100];

/** What you drive, battery size (electric) and how routes are chosen. Shared by the first-route prompt and Settings. */
export default function CarFields({
  powertrain,
  ev,
  bias,
  onPowertrain,
  onEv,
  onBias,
}: {
  powertrain: Powertrain | null;
  ev: EvPrefs;
  bias: RouteBias;
  onPowertrain: (p: Powertrain) => void;
  onEv: (e: EvPrefs) => void;
  onBias: (b: RouteBias) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        {POWERTRAINS.map((p) => {
          const on = powertrain === p.id;
          return (
            <button key={p.id} type="button" onClick={() => onPowertrain(p.id)} aria-pressed={on} className={cn("rounded-2xl bg-[var(--m-card)] px-3 py-3.5 text-left ring-2 active:scale-[.98]", on ? "ring-[var(--m-accent)]" : "ring-transparent")}>
              <span className="text-2xl">{p.emoji}</span>
              <span className="mt-1 block text-[15px] font-bold">{p.label}</span>
              <span className="block text-[11px] text-[var(--m-sub)]">{p.hint}</span>
            </button>
          );
        })}
      </div>

      {powertrain === "electric" && (
        <div className="mt-4 rounded-2xl bg-[var(--m-card)] p-3.5">
          <div className="text-sm font-semibold">Battery size</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {BATTERIES.map((k) => (
              <button key={k} type="button" onClick={() => onEv({ ...ev, batteryKwh: k })} className={cn("rounded-full px-3.5 py-1.5 text-sm font-semibold", ev.batteryKwh === k ? "bg-[var(--m-accent)] text-[var(--m-on-accent)]" : "bg-black/20")}>
                {k} kWh
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between text-sm font-semibold">
            <span>Charge now</span>
            <span className="tabular-nums">{ev.socPct}%</span>
          </div>
          <input type="range" min={10} max={100} step={5} value={ev.socPct} onChange={(e) => onEv({ ...ev, socPct: Number(e.target.value) })} className="mt-1 w-full accent-[var(--m-accent)]" aria-label="Battery charge now" />
          <p className="mt-1 text-[11px] text-[var(--m-sub)]">Used to show how much battery is left when you arrive and to suggest charging stops. Update it before a long trip.</p>
        </div>
      )}

      <div className="mt-4">
        <div className="mb-1.5 text-sm font-semibold">Route choice</div>
        <div className="flex gap-1 rounded-2xl bg-[var(--m-card)] p-1">
          {ROUTE_BIASES.map((b) => (
            <button key={b.id} type="button" onClick={() => onBias(b.id)} className={cn("flex-1 rounded-xl px-2 py-2 text-sm font-semibold active:scale-[.98]", bias === b.id && "bg-[var(--m-accent)] text-[var(--m-on-accent)]")}>
              {b.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-[var(--m-sub)]">{ROUTE_BIASES.find((b) => b.id === bias)?.hint}. Estimates use trip length, average speed and turns, not hills or traffic.</p>
      </div>
    </div>
  );
}
