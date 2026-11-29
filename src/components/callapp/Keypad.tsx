"use client";

import { useEffect, useRef, useState } from "react";
import { Delete, Phone, Search, X } from "lucide-react";
import { COUNTRIES, DTMF_KEYS, countryByIso, countryOfNumber, isBlockedNumber, prettyNumber, toE164 } from "@/lib/dial";
import { pstnStatus, startPstnCall, type PstnStatus } from "@/lib/pstn";
import { logRecent } from "@/lib/callRecents";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";

const ISO_KEY = "nx.call.iso";

function deviceIso(): string {
  try {
    const saved = localStorage.getItem(ISO_KEY);
    if (saved && countryByIso(saved)) return saved.toUpperCase();
  } catch {
    /* ignore */
  }
  const region = (navigator.language || "").split("-")[1]?.toUpperCase();
  return region && countryByIso(region) ? region : "US";
}

/** Dial pad for real phone numbers (any country). The server decides who may place the call. */
export default function Keypad({ initial, onUsed }: { initial?: string; onUsed?: () => void }) {
  const [digits, setDigits] = useState(initial ?? "");
  const [iso, setIso] = useState("US");
  const [pick, setPick] = useState(false);
  const [st, setSt] = useState<PstnStatus | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setIso(deviceIso());
    void pstnStatus().then(setSt);
  }, []);
  useEffect(() => {
    if (initial) {
      setDigits(initial);
      onUsed?.();
    }
  }, [initial, onUsed]);

  const country = countryByIso(iso)!;
  const e164 = toE164(digits, iso);
  const shown = e164 && (digits.startsWith("+") || digits.startsWith("00")) ? prettyNumber(e164) : digits;
  const detected = e164 ? countryOfNumber(e164) : undefined;

  const press = (k: string) => setDigits((d) => (d + k).slice(0, 24));
  const pressZero = {
    onPointerDown: () => {
      hold.current = setTimeout(() => {
        hold.current = null;
        setDigits((d) => (d === "" ? "+" : d + "+").slice(0, 24));
      }, 450);
    },
    onPointerUp: () => {
      if (hold.current) {
        clearTimeout(hold.current);
        hold.current = null;
        press("0");
      }
    },
    onPointerLeave: () => {
      if (hold.current) {
        clearTimeout(hold.current);
        hold.current = null;
      }
    },
  };

  const call = () => {
    if (!e164) return toast("That doesn't look like a full phone number.", "error");
    if (isBlockedNumber(e164)) return toast("Premium-rate and satellite numbers are blocked.", "error");
    if (!st?.configured) return toast(st?.reason || "Calling real numbers isn't set up yet.", "error");
    if (!st.allowed) return toast(st.reason || "Not allowed to call real numbers.", "error");
    logRecent({ kind: "pstn", who: e164, name: prettyNumber(e164), at: Date.now(), dir: "out" });
    void startPstnCall(e164);
  };

  const banner = st && (!st.configured ? "Real numbers aren't set up yet (needs the Twilio keys)." : !st.allowed ? st.reason : null);

  return (
    <div className="mx-auto flex h-full max-w-sm flex-col px-5 pb-3">
      <div className="flex min-h-[7.5rem] flex-col items-center justify-end pt-6 text-center">
        <div className="max-w-full truncate text-4xl font-semibold tracking-wide tabular-nums" aria-live="polite">
          {shown || <span className="text-white/25">Enter a number</span>}
        </div>
        <div className="mt-1 h-5 text-sm text-white/55">{detected ? `${detected.flag} ${detected.name}` : e164 === null && digits ? "Keep typing…" : ""}</div>
      </div>

      <div className="mt-2 flex items-center justify-center gap-2">
        <button type="button" onClick={() => setPick(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-sm font-semibold active:scale-95">
          <span className="text-lg leading-none">{country.flag}</span> +{country.dial}
        </button>
        {banner && <span className="max-w-[60%] text-[11px] leading-tight text-amber-300/90">{banner}</span>}
      </div>

      <div className="mt-auto grid grid-cols-3 gap-x-5 gap-y-3 pt-4">
        {DTMF_KEYS.map(({ key, sub }) =>
          key === "0" ? (
            <button key={key} type="button" {...pressZero} className="grid h-[4.25rem] select-none place-items-center rounded-full bg-white/10 active:bg-white/25" aria-label="0, hold for plus">
              <span className="text-3xl leading-none">0</span>
              <span className="-mt-3 text-[10px] tracking-widest text-white/50">+</span>
            </button>
          ) : (
            <button key={key} type="button" onClick={() => press(key)} className="grid h-[4.25rem] select-none place-items-center rounded-full bg-white/10 active:bg-white/25">
              <span className="text-3xl leading-none">{key}</span>
              <span className="-mt-3 h-3 text-[10px] tracking-widest text-white/50">{sub}</span>
            </button>
          ),
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 items-center gap-5">
        <span />
        <button type="button" onClick={call} disabled={!digits} aria-label="Call" className="mx-auto grid size-[4.5rem] place-items-center rounded-full bg-emerald-500 text-black shadow-lg active:scale-95 disabled:opacity-35">
          <Phone className="size-8" />
        </button>
        <button
          type="button"
          onClick={() => setDigits((d) => d.slice(0, -1))}
          onContextMenu={(e) => (e.preventDefault(), setDigits(""))}
          aria-label="Delete"
          className={cn("mx-auto grid size-12 place-items-center rounded-full text-white/70 active:bg-white/10", !digits && "invisible")}
        >
          <Delete className="size-6" />
        </button>
      </div>

      {pick && <CountrySheet current={iso} onClose={() => setPick(false)} onPick={(c) => (setIso(c), setPick(false), (() => { try { localStorage.setItem(ISO_KEY, c); } catch { /* ignore */ } })())} />}
    </div>
  );
}

function CountrySheet({ current, onPick, onClose }: { current: string; onPick: (iso: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase().replace(/^\+/, "");
  const list = s ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(s) || c.dial.startsWith(s) || c.iso.toLowerCase() === s) : COUNTRIES;
  return (
    <div className="fixed inset-0 z-[65] flex flex-col justify-end bg-black/60" onClick={onClose}>
      <div className="flex max-h-[80dvh] flex-col rounded-t-3xl bg-[#0d1f18]" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center gap-2 px-4 py-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/40" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search country or code" className="h-11 w-full rounded-full bg-white/10 pr-4 pl-9 text-base outline-none placeholder:text-white/40" />
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-white/10">
            <X className="size-5" />
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
          {list.map((c) => (
            <li key={c.iso + c.dial}>
              <button type="button" onClick={() => onPick(c.iso)} className={cn("flex w-full items-center gap-3 px-5 py-2.5 text-left active:bg-white/10", c.iso === current && "bg-emerald-500/15")}>
                <span className="text-2xl">{c.flag}</span>
                <span className="flex-1 truncate text-base">{c.name}</span>
                <span className="text-sm text-white/55 tabular-nums">+{c.dial}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-5 py-6 text-center text-sm text-white/50">No country matches.</li>}
        </ul>
      </div>
    </div>
  );
}
