"use client";

import { useEffect, useState } from "react";
import { Grid3x3, Mic, MicOff, Phone, PhoneOff, X } from "lucide-react";
import { DTMF_KEYS, callClock, countryOfNumber, prettyNumber } from "@/lib/dial";
import { dtmfPstn, hangUpPstn, mutePstn, resetPstn, startPstnCall, usePstn } from "@/lib/pstn";
import { cn } from "@/lib/utils";

/** The in-call screen for a real phone number: number, timer, mute, keypad, hang up. */
export default function PstnScreen() {
  const s = usePstn();
  const [now, setNow] = useState(() => Date.now());
  const [pad, setPad] = useState(false);
  const [sent, setSent] = useState("");

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (s.phase !== "live") {
      setPad(false);
      setSent("");
    }
  }, [s.phase]);

  if (s.phase === "idle" || !s.number) return null;
  const c = countryOfNumber(s.number);
  const secs = s.phase === "live" && s.startedAt ? (now - s.startedAt) / 1000 : s.seconds;
  const label =
    s.phase === "starting" ? "Connecting…" : s.phase === "ringing" ? "Ringing…" : s.phase === "live" ? callClock(secs) : s.error ? s.error : s.seconds ? `Call ended · ${callClock(s.seconds)}` : "Call ended";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#05100c] text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <div className="grid size-24 place-items-center rounded-full bg-white/10 text-5xl">{c?.flag ?? "📞"}</div>
        <h1 className="mt-3 text-2xl font-bold tabular-nums">{prettyNumber(s.number)}</h1>
        <p className="text-sm text-white/60">{c?.name ?? "Phone number"}</p>
        <p role="status" className={cn("mt-2 text-lg font-semibold tabular-nums", s.phase === "ended" && s.error ? "text-rose-300" : "text-emerald-300")}>
          {label}
        </p>
        {sent && <p className="font-mono text-xl tracking-widest text-white/80">{sent}</p>}
      </div>

      {pad && s.phase === "live" && (
        <div className="mx-auto grid w-full max-w-xs grid-cols-3 gap-3 px-6 pb-4">
          {DTMF_KEYS.map(({ key }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                dtmfPstn(key);
                setSent((v) => (v + key).slice(-14));
              }}
              className="grid h-14 place-items-center rounded-full bg-white/10 text-2xl font-semibold active:bg-white/25"
            >
              {key}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-center gap-6 pb-10">
        {s.phase === "ended" ? (
          <>
            <button type="button" onClick={resetPstn} className="inline-flex h-14 items-center gap-2 rounded-full bg-white/15 px-7 text-base font-bold active:scale-95">
              <X className="size-5" /> Close
            </button>
            {s.number && (
              <button type="button" onClick={() => void startPstnCall(s.number!)} className="inline-flex h-14 items-center gap-2 rounded-full bg-emerald-500 px-7 text-base font-bold text-black active:scale-95">
                <Phone className="size-5" /> Call again
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" onClick={() => mutePstn(!s.muted)} disabled={s.phase !== "live"} aria-pressed={s.muted} aria-label={s.muted ? "Unmute" : "Mute"} className={cn("grid size-16 place-items-center rounded-full active:scale-95 disabled:opacity-40", s.muted ? "bg-white text-black" : "bg-white/15")}>
              {s.muted ? <MicOff className="size-6" /> : <Mic className="size-6" />}
            </button>
            <button type="button" onClick={hangUpPstn} aria-label="End call" className="grid size-20 place-items-center rounded-full bg-rose-600 active:scale-95">
              <PhoneOff className="size-8" />
            </button>
            <button type="button" onClick={() => setPad((v) => !v)} disabled={s.phase !== "live"} aria-pressed={pad} aria-label="Keypad" className={cn("grid size-16 place-items-center rounded-full active:scale-95 disabled:opacity-40", pad ? "bg-white text-black" : "bg-white/15")}>
              <Grid3x3 className="size-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
