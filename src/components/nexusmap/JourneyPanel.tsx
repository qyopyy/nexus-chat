"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownUp, ChevronDown, Search, X } from "lucide-react";
import { bestPlace, type Journey, type Place } from "@/lib/transit/menetrend";
import { KIND_INFO } from "@/lib/transit/types";
import { useT } from "@/lib/i18n/store";
import { loadJourneys, rememberJourney } from "@/components/round/DeskCards";
import {
  RECENTS_EVENT,
  journeyMatchesFilter,
  journeyModes,
  legKind,
  loadRecentRoutes,
  rememberRouteSearch,
  type JourneyFilter,
  type RecentRoute,
} from "@/lib/wumpTransit";
import TripNotes from "./TripNotes";
import { cn } from "@/lib/utils";

const FILTERS: { id: JourneyFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "rail", label: "Rail 🚆" },
  { id: "bus", label: "Bus 🚌" },
  { id: "direct", label: "Direct only" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const nowTime = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

async function lookup(q: string): Promise<Place[]> {
  try {
    const r = await fetch(`/api/transit/places?q=${encodeURIComponent(q)}`);
    return ((await r.json()) as { places?: Place[] }).places ?? [];
  } catch {
    return [];
  }
}

function PlaceInput({ label, value, place, onText, onPick }: { label: string; value: string; place: Place | null; onText: (v: string) => void; onPick: (p: Place) => void }) {
  const t = useT();
  const [list, setList] = useState<Place[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const type = (v: string) => {
    onText(v);
    if (timer.current) clearTimeout(timer.current);
    if (v.trim().length < 2) return setList([]);
    const my = ++seq.current;
    timer.current = setTimeout(async () => {
      const r = await lookup(v.trim());
      if (my === seq.current) setList(r);
    }, 280);
  };
  return (
    <div className="relative">
      <input
        value={value}
        onChange={(e) => type(e.target.value)}
        onBlur={() => setTimeout(() => setList([]), 150)}
        placeholder={label}
        aria-label={label}
        autoComplete="off"
        className={cn("w-full rounded-xl bg-[var(--m-card)] px-3 py-2.5 text-sm font-semibold text-[var(--m-txt)] outline-none placeholder:text-[var(--m-faint)]", place && "ring-1 ring-[var(--m-accent)]/50")}
      />
      {list.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-xl bg-[var(--m-sheet)] p-1 shadow-xl ring-1 ring-white/10">
          {list.map((p) => (
            <li key={`${p.id}-${p.net}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(p);
                  setList([]);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm active:bg-[var(--m-card)]"
              >
                <span className="truncate font-semibold">{p.name}</span>
                <span className="shrink-0 text-[11px] text-[var(--m-sub)]">{p.kind === "settlement" ? t("Town") : p.settlement}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Journey planner on top of menetrendek.hu: trains, buses, HÉV and the rest between two stations or towns. */
export default function JourneyPanel({ initialFrom, initialTo, onClose }: { initialFrom?: string; initialTo?: string; onClose: () => void }) {
  const t = useT();
  const [fromText, setFromText] = useState(initialFrom ?? "");
  const [toText, setToText] = useState(initialTo ?? "");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(nowTime);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Journey[] | null>(null);
  const [open, setOpen] = useState<number | null>(0);
  const [saved, setSaved] = useState(loadJourneys);
  const [filter, setFilter] = useState<JourneyFilter>("all");
  const [recents, setRecents] = useState<RecentRoute[]>([]);

  useEffect(() => {
    const sync = () => setRecents(loadRecentRoutes());
    sync();
    window.addEventListener(RECENTS_EVENT, sync);
    return () => window.removeEventListener(RECENTS_EVENT, sync);
  }, []);

  // a station that was tapped on the map arrives as text: find it in the timetable
  useEffect(() => {
    let live = true;
    if (initialFrom) void lookup(initialFrom).then((p) => live && setFrom(bestPlace(p, initialFrom)));
    if (initialTo) void lookup(initialTo).then((p) => live && setTo(bestPlace(p, initialTo)));
    return () => void (live = false);
  }, [initialFrom, initialTo]);

  const swap = () => {
    setFrom(to);
    setTo(from);
    setFromText(toText);
    setToText(fromText);
    setRes(null);
  };

  const search = async (fromName?: string, toName?: string) => {
    const aText = (fromName ?? fromText).trim();
    const bText = (toName ?? toText).trim();
    setErr(null);
    setRes(null);
    setFilter("all");
    setBusy(true);
    try {
      // typed but not picked: take the best match so a quick "Keleti" → "Győr" works
      const a = from && aText === from.name ? from : bestPlace(await lookup(aText), aText);
      const b = to && bText === to.name ? to : bestPlace(await lookup(bText), bText);
      if (!a || !b) return setErr(t("I could not find that place. Pick one from the list."));
      setFrom(a);
      setTo(b);
      setFromText(a.name);
      setToText(b.name);
      const qs = new URLSearchParams({ from: String(a.id), fromNet: String(a.net), fromName: a.name, fromTown: String(a.settlementId ?? 0), to: String(b.id), toNet: String(b.net), toName: b.name, toTown: String(b.settlementId ?? 0), date, time });
      const r = await fetch(`/api/transit/journey?${qs}`);
      const j = (await r.json()) as { journeys?: Journey[]; error?: string };
      if (!r.ok || j.error) return setErr(j.error ? t(j.error) : t("The timetable is busy. Try again in a minute."));
      setRes(j.journeys ?? []);
      setOpen(0);
      rememberRouteSearch(a.name, b.name);
    } catch {
      setErr(t("No connection."));
    } finally {
      setBusy(false);
    }
  };

  const applyRecent = (r: RecentRoute) => {
    setFrom(null);
    setTo(null);
    setFromText(r.from);
    setToText(r.to);
    void search(r.from, r.to);
  };

  return (
    <div className="absolute inset-0 z-[775] flex flex-col justify-end bg-black/50 backdrop-blur-[2px]" onClick={onClose}>
      <div className="max-h-[92%] overflow-y-auto overscroll-contain rounded-t-[28px] bg-[var(--m-sheet)] text-[var(--m-txt)] shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}>
        <div className="sticky top-0 z-30 flex items-center justify-between bg-[var(--m-sheet)] px-5 pt-4 pb-3">
          <h2 className="text-xl font-bold">🧭 {t("Journey planner")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="grid size-9 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-2 px-5 pb-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 space-y-2">
              <PlaceInput label={t("From (station or town)")} value={fromText} place={from} onText={(v) => { setFromText(v); setFrom(null); }} onPick={(p) => { setFrom(p); setFromText(p.name); }} />
              <PlaceInput label={t("To (station or town)")} value={toText} place={to} onText={(v) => { setToText(v); setTo(null); }} onPick={(p) => { setTo(p); setToText(p.name); }} />
            </div>
            <button type="button" onClick={swap} aria-label={t("Swap")} className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
              <ArrowDownUp className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t("Day")} className="rounded-xl bg-[var(--m-card)] px-3 py-2.5 text-sm font-semibold text-[var(--m-txt)] outline-none" />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={t("Time")} className="rounded-xl bg-[var(--m-card)] px-3 py-2.5 text-sm font-semibold text-[var(--m-txt)] outline-none" />
          </div>
          <TripNotes from={from?.name || fromText} to={to?.name || toText} actualMin={res && res[0] ? res[0].minutes : null} />
          {recents.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold tracking-wider text-[var(--m-sub)] uppercase">{t("Recent routes")}</div>
              <div className="flex flex-wrap gap-1.5">
                {recents.slice(0, 5).map((r) => (
                  <button key={r.id} type="button" onClick={() => applyRecent(r)} className="rounded-full bg-[var(--m-card)] px-3 py-1.5 text-xs font-semibold active:scale-95">
                    {r.from} → {r.to}
                  </button>
                ))}
              </div>
            </div>
          )}
          {saved.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--m-sub)]">
              {saved.slice(0, 4).map((trip) => (
                <li key={trip.id}>{trip.from} → {trip.to}{trip.minutes == null ? "" : ` · ${trip.minutes} min`}</li>
              ))}
            </ul>
          )}
          <button type="button" disabled={busy || fromText.trim().length < 2 || toText.trim().length < 2} onClick={() => void search()} className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--m-accent)] py-3 text-sm font-bold text-[var(--m-on-accent)] active:scale-[.98] disabled:opacity-40">
            <Search className="size-4" /> {busy ? t("Searching…") : t("Find journeys")}
          </button>
          {err && <p className="text-xs font-semibold text-red-400" role="alert">{err}</p>}
        </div>

        {res && !res.length && !err && <p className="px-5 pb-3 text-sm text-[var(--m-sub)]">{t("No journeys found for that time. Try another time or day.")}</p>}
        {res && res.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-5 pb-3">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={cn("rounded-full px-3 py-1.5 text-xs font-bold active:scale-95", filter === f.id ? "bg-[var(--m-accent)] text-[var(--m-on-accent)]" : "bg-[var(--m-card)]")}
              >
                {t(f.label)}
              </button>
            ))}
          </div>
        )}
        {res && res.length > 0 && res.filter((j) => journeyMatchesFilter(j, filter)).length === 0 && (
          <p className="px-5 pb-3 text-sm text-[var(--m-sub)]">{t("No journeys match that filter. Try All.")}</p>
        )}
        {res && res.length > 0 && (
          <ul className="space-y-2 px-5 pb-3">
            {res.filter((j) => journeyMatchesFilter(j, filter)).map((j, i) => (
              <li key={`${j.dep}-${j.arr}-${i}`} className="overflow-hidden rounded-2xl bg-[var(--m-card)]">
                <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center gap-3 p-3 text-left">
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-extrabold tabular-nums">
                      {j.dep} → {j.arr}
                      {j.nextDay ? <sup className="ml-0.5 text-[10px] text-[var(--m-sub)]">+1</sup> : null}
                    </div>
                    <div className="text-xs text-[var(--m-sub)]">
                      {dur(j.minutes)} · {j.transfers === 0 ? t("direct") : t("{n} changes", { n: j.transfers })}
                      {j.fare > 0 ? ` · ${j.fare.toLocaleString()} Ft` : ""}
                    </div>
                    {(() => {
                      const modes = journeyModes(j);
                      return modes.rail || modes.bus ? (
                        <div className="mt-1 flex gap-1">
                          {modes.rail && <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">🚆 {t("Rail")}</span>}
                          {modes.bus && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">🚌 {t("Bus")}</span>}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  <ChevronDown className={cn("size-4 text-[var(--m-sub)] transition", open === i && "rotate-180")} />
                </button>
                <button type="button" className="px-3 pb-2 text-[11px] font-semibold text-[var(--m-accent)]" onClick={() => setSaved(rememberJourney({ from: from?.name || fromText, to: to?.name || toText, minutes: j.minutes }))}>Save this journey</button>
                {open === i && (
                  <ol className="space-y-2 border-t border-white/10 px-3 py-2.5">
                    {j.legs.map((l, k) => {
                      const kind = legKind(l);
                      return (
                        <li key={k} className="text-sm leading-snug">
                          <div className="font-bold tabular-nums">
                            {l.dep} {l.from}
                          </div>
                          <div className="my-0.5 flex items-center gap-1.5 border-l-2 border-[var(--m-accent)] pl-3 text-xs text-[var(--m-sub)]">
                            {l.walk ? (
                              <span>🚶 {t("Walk")}</span>
                            ) : (
                              <>
                                {l.line && (
                                  <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-md px-1 text-[11px] font-extrabold text-white" style={{ background: kind ? KIND_INFO[kind].color : "#64748b" }}>
                                    {l.line}
                                  </span>
                                )}
                                <span className="truncate">
                                  {kind ? t(KIND_INFO[kind].label) : l.company || t("Service")}
                                  {l.km ? ` · ${l.km} km` : ""}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="font-bold tabular-nums">
                            {l.arr} {l.to}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="px-5 text-[11px] leading-relaxed text-[var(--m-faint)]">{t("Timetable data from menetrendek.hu. Check the operator for last-minute changes.")}</p>
      </div>
    </div>
  );
}
