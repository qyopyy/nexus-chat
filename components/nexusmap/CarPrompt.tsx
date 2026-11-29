"use client";

import { useState } from "react";
import { DEFAULT_EV, type EvPrefs, type Powertrain, type RouteBias } from "@/lib/energy";
import CarFields from "./CarFields";

/** Asked the first time you plan a car route. Changeable any time in Map settings. */
export default function CarPrompt({
  bias,
  ev,
  onDone,
  onSkip,
}: {
  bias: RouteBias;
  ev: EvPrefs;
  onDone: (v: { powertrain: Powertrain; ev: EvPrefs; routeBias: RouteBias }) => void;
  onSkip: () => void;
}) {
  const [pt, setPt] = useState<Powertrain | null>(null);
  const [e, setE] = useState<EvPrefs>(ev ?? DEFAULT_EV);
  const [b, setB] = useState<RouteBias>(bias);
  return (
    <div className="absolute inset-0 z-[770] flex flex-col justify-end bg-black/55 backdrop-blur-[2px]">
      <div className="max-h-[90%] overflow-y-auto overscroll-contain rounded-t-[28px] bg-[var(--m-sheet)] px-5 pt-5 text-[var(--m-txt)] shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}>
        <h2 className="text-xl font-bold">What do you drive?</h2>
        <p className="mt-1 mb-4 text-sm text-[var(--m-sub)]">Nexus Map picks the route that uses the least fuel or battery for your car. You can change this later in Map settings.</p>
        <CarFields powertrain={pt} ev={e} bias={b} onPowertrain={setPt} onEv={setE} onBias={setB} />
        <button type="button" disabled={!pt} onClick={() => pt && onDone({ powertrain: pt, ev: e, routeBias: b })} className="mt-5 w-full rounded-full bg-[var(--m-accent)] py-3.5 text-[15px] font-bold text-[var(--m-on-accent)] disabled:opacity-40 active:scale-[.98]">
          Save and continue
        </button>
        <button type="button" onClick={onSkip} className="mt-2 w-full py-2.5 text-sm font-semibold text-[var(--m-sub)]">
          Not now
        </button>
      </div>
    </div>
  );
}
