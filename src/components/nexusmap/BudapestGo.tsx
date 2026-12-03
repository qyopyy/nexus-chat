"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Info, LocateFixed, MapPinned, Menu, Plus, Search, Settings, Star, Ticket, TriangleAlert, X } from "lucide-react";
import { bestPlace, type Journey, type Place } from "@/lib/transit/menetrend";
import { chipColor, coversBudapest, delaysByLine, hourMin, journeyChips, loadGoStops, loadPasses, mavAlerts, passState, saveGoStops, savePasses, type GoPass, type GoStop, type LiveRef } from "@/lib/transit/bgo";
import { useT } from "@/lib/i18n/store";
import { cn } from "@/lib/utils";

type Tab = "plan" | "favs" | "tickets" | "menu";

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function lookup(q: string): Promise<Place[]> {
  try {
    const r = await fetch(`/api/transit/places?q=${encodeURIComponent(q)}`);
    return ((await r.json()) as { places?: Place[] }).places ?? [];
  } catch {
    return [];
  }
}

/** Budapest GO inside Nexus Map. Journeys come from the national timetable. Delays come from the MÁV live feed. */
export default function BudapestGo({
  here,
  onClose,
  onShowMap,
  onOpenTransit,
  onOpenSettings,
}: {
  here: { lat: number; lng: number } | null;
  onClose: () => void;
  onShowMap: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => void;
  onOpenTransit: () => void;
  onOpenSettings: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("plan");
  const [origin, setOrigin] = useState<Place | null>(null);
  const [originAt, setOriginAt] = useState<{ lat: number; lng: number } | null>(here);
  const [toText, setToText] = useState("");
  const [to, setTo] = useState<Place | null>(null);
  const [list, setList] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Journey[] | null>(null);
  const [delays, setDelays] = useState<Record<string, number>>({});
  const [live, setLive] = useState<LiveRef[]>([]);
  const [stops, setStops] = useState<GoStop[]>([]);
  const [passes, setPasses] = useState<GoPass[]>([]);
  const [usedTab, setUsedTab] = useState(false);
  const [passName, setPassName] = useState("");
  const [passUntil, setPassUntil] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setStops(loadGoStops());
    setPasses(loadPasses());
  }, []);

  useEffect(() => {
    if (!here) return;
    let liveReq = true;
    void fetch(`/api/transit/here?lat=${here.lat}&lng=${here.lng}`)
      .then((r) => r.json())
      .then((j: { place?: Place; lat?: number; lng?: number }) => {
        if (!liveReq || !j.place) return;
        setOrigin(j.place);
        if (typeof j.lat === "number" && typeof j.lng === "number") setOriginAt({ lat: j.lat, lng: j.lng });
      })
      .catch(() => undefined);
    return () => {
      liveReq = false;
    };
  }, [here]);

  useEffect(() => {
    const box = here ? [here.lat - 0.35, here.lng - 0.5, here.lat + 0.35, here.lng + 0.5].join(",") : "47.15,18.7,47.75,19.45";
    let on = true;
    const pull = () => {
      void fetch(`/api/transit/trains?bbox=${box}`)
        .then((r) => r.json())
        .then((j: { trains?: LiveRef[] }) => {
          if (!on) return;
          const rows = j.trains ?? [];
          setLive(rows);
          setDelays(delaysByLine(rows));
        })
        .catch(() => undefined);
    };
    pull();
    const id = window.setInterval(pull, 20_000);
    return () => {
      on = false;
      window.clearInterval(id);
    };
  }, [here]);

  const typeTo = (v: string) => {
    setToText(v);
    setTo(null);
    if (timer.current) clearTimeout(timer.current);
    if (v.trim().length < 2) return setList([]);
    timer.current = setTimeout(async () => setList(await lookup(v.trim())), 280);
  };

  const search = async (dest?: Place, typed?: string) => {
    setErr(null);
    setBusy(true);
    try {
      const from = origin;
      const text = (typed ?? toText).trim();
      const b = dest ?? (to && text === to.name ? to : bestPlace(await lookup(text), text));
      if (!from) return setErr(t("Turn on location, or search from a stop name."));
      if (!b) return setErr(t("I could not find that place. Pick one from the list."));
      setTo(b);
      setToText(b.name);
      setList([]);
      const d = new Date();
      const qs = new URLSearchParams({
        from: String(from.id),
        fromNet: String(from.net),
        fromName: from.name,
        fromTown: String(from.settlementId ?? 0),
        to: String(b.id),
        toNet: String(b.net),
        toName: b.name,
        toTown: String(b.settlementId ?? 0),
        date: today(),
        time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      });
      const r = await fetch(`/api/transit/journey?${qs}`);
      const j = (await r.json()) as { journeys?: Journey[]; error?: string };
      if (!r.ok || j.error) return setErr(j.error ? t(j.error) : t("The timetable is busy. Try again in a minute."));
      setRes(j.journeys ?? []);
      setTab("plan");
    } catch {
      setErr(t("No connection."));
    } finally {
      setBusy(false);
    }
  };

  const show = async (j: Journey) => {
    if (!originAt || !to) return;
    try {
      const near = `${originAt.lat},${originAt.lng}`;
      const r = await fetch(`/api/wump/search?q=${encodeURIComponent(to.name)}&near=${near}`);
      const hit = ((await r.json()) as { results?: { lat: number; lng: number }[] }).results?.[0];
      if (!hit) return setErr(t("I could not place that stop on the map."));
      onShowMap(originAt, { lat: hit.lat, lng: hit.lng });
    } catch {
      setErr(t("No connection."));
    }
    void j;
  };

  const addStop = (name: string) => {
    const next = loadGoStops();
    if (next.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
    const rows = [{ id: name.toLowerCase(), name }, ...next].slice(0, 30);
    saveGoStops(rows);
    setStops(rows);
  };

  const addPass = () => {
    const name = passName.trim();
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(passUntil)) return;
    const row: GoPass = { id: `${Date.now()}`, name, until: passUntil, used: false };
    const rows = [row, ...passes].slice(0, 20);
    savePasses(rows);
    setPasses(rows);
    setPassName("");
    setPassUntil("");
  };

  const day = today();
  const shownPasses = passes.filter((p) => (usedTab ? passState(p.until, day, p.used) === "expired" : passState(p.until, day, p.used) !== "expired"));
  const late = mavAlerts(live);
  const dur = (minutes: number) => {
    const hm = hourMin(minutes);
    return hm.h ? t("{h} h {m} min", { h: hm.h, m: hm.m }) : t("{min} min", { min: hm.m });
  };

  const tabs: { id: Tab; label: string; Icon: typeof MapPinned }[] = [
    { id: "plan", label: t("Plan"), Icon: MapPinned },
    { id: "favs", label: t("Favourites"), Icon: Star },
    { id: "tickets", label: t("Tickets"), Icon: Ticket },
    { id: "menu", label: t("Menu"), Icon: Menu },
  ];

  return (
    <div className="absolute inset-0 z-[780] flex flex-col bg-[#10141c] text-[var(--m-txt)]">
      <header className="flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <h2 className="text-lg font-bold">{tabs.find((x) => x.id === tab)?.label}</h2>
        <button type="button" onClick={onClose} aria-label={t("Close")} className="grid size-9 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
          <X className="size-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {tab === "plan" && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-2xl bg-[var(--m-card)] p-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <LocateFixed className="size-4 shrink-0 text-[var(--m-accent)]" />
                <span className="truncate">{origin ? origin.name : t("Current position")}</span>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-3 left-3 size-4 text-[var(--m-faint)]" />
                <input
                  value={toText}
                  onChange={(e) => typeTo(e.target.value)}
                  placeholder={t("Where do you want to go?")}
                  aria-label={t("Where do you want to go?")}
                  className="w-full rounded-xl bg-black/30 py-2.5 pr-3 pl-9 text-sm font-semibold outline-none placeholder:text-[var(--m-faint)]"
                />
                {list.length > 0 && (
                  <ul className="mt-1 max-h-52 overflow-y-auto rounded-xl bg-black/40 p-1 ring-1 ring-white/10">
                    {list.map((p) => (
                      <li key={`${p.kind}-${p.id}-${p.name}`}>
                        <button type="button" className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm active:bg-[var(--m-card)]" onClick={() => void search(p)}>
                          <span className="truncate font-semibold">{p.name}</span>
                          <span className="shrink-0 text-[11px] text-[var(--m-sub)]">{p.kind === "settlement" ? t("Town") : p.settlement}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button type="button" disabled={busy || toText.trim().length < 2} onClick={() => void search()} className="w-full rounded-full bg-[#c4b5fd] py-2.5 text-sm font-bold text-[#1a1028] active:scale-[.98] disabled:opacity-40">
                {busy ? t("Searching…") : t("Leave now")}
              </button>
            </div>
            {err && <p className="text-xs font-semibold text-red-400" role="alert">{err}</p>}
            {res && !res.length && <p className="text-sm text-[var(--m-sub)]">{t("No journeys found for that time. Try another time or day.")}</p>}
            {res?.map((j, i) => (
              <article key={`${j.dep}-${i}`} className="rounded-2xl bg-[var(--m-card)] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-bold tabular-nums text-[var(--m-sub)]">
                  <span>{j.dep}</span>
                  <span className="mx-2 h-1 flex-1 rounded-full bg-gradient-to-r from-[#7c6cf0] via-[#f5a524] to-[#c4b5fd]" />
                  <span>{j.arr}{j.nextDay ? " +1" : ""}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {journeyChips(j).map((c, k) =>
                    c.walk ? (
                      <span key={k} className="text-[11px] font-semibold text-[var(--m-sub)]">{t("{min} min walk", { min: c.minutes })}</span>
                    ) : (
                      <span key={k} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-extrabold text-black" style={{ background: chipColor(c.label, false) }}>
                        {c.label}
                        {delays[c.label.trim().toUpperCase()] ? <span className="text-[10px]">+{delays[c.label.trim().toUpperCase()]}</span> : null}
                      </span>
                    ),
                  )}
                </div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <p className="text-[11px] text-[var(--m-sub)]">
                    {j.transfers === 0 ? t("direct") : t("{n} changes", { n: j.transfers })}
                    {i === 0 ? ` · ${t("fast")}` : ""}
                  </p>
                  <p className="text-right text-sm font-extrabold tabular-nums">
                    {dur(j.minutes)}
                    <span className="ml-2 text-[11px] font-bold text-[var(--m-sub)]">{t("{i} of {n}", { i: i + 1, n: res.length })}</span>
                  </p>
                </div>
                {coversBudapest(j) && <p className="mt-2 text-[11px] leading-snug text-[var(--m-sub)]">{t("BKK passes and tickets cover the Budapest section of this ride.")}</p>}
                <button type="button" onClick={() => void show(j)} className="mt-2 w-full rounded-full bg-[#c4b5fd] py-2 text-sm font-bold text-[#1a1028] active:scale-[.98]">
                  {t("Show this route on the map")}
                </button>
              </article>
            ))}
            <p className="text-[11px] leading-relaxed text-[var(--m-faint)]">{t("Times from the national timetable. Delays update from the MÁV live feed.")}</p>
          </div>
        )}

        {tab === "favs" && (
          <div className="space-y-3">
            {stops.length === 0 && (
              <div className="px-4 py-8 text-center">
                <p className="text-lg font-bold">{t("Save a favourite stop")}</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--m-sub)]">{t("One tap shows when the next rides leave that stop.")}</p>
              </div>
            )}
            <ul className="space-y-2">
              {stops.map((s) => (
                <li key={s.id} className="flex items-center gap-2 rounded-2xl bg-[var(--m-card)] px-3 py-3">
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-bold" onClick={() => { setToText(s.name); setTab("plan"); void search(undefined, s.name); }}>
                    {s.name}
                  </button>
                  <button type="button" aria-label={t("Remove")} className="text-xs font-semibold text-[var(--m-sub)]" onClick={() => { const rows = stops.filter((x) => x.id !== s.id); saveGoStops(rows); setStops(rows); }}>
                    {t("Remove")}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={toText.trim().length < 2}
              onClick={() => toText.trim() && addStop(to?.name || toText.trim())}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#c4b5fd] py-3 text-sm font-bold text-[#1a1028] disabled:opacity-40"
            >
              <Plus className="size-4" /> {t("Add a stop")}
            </button>
            <p className="text-[11px] text-[var(--m-faint)]">{t("Type the stop in Plan, then add it here.")}</p>
          </div>
        )}

        {tab === "tickets" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 text-center text-sm font-bold">
              <button type="button" className={cn("border-b-2 py-2", !usedTab ? "border-white" : "border-transparent text-[var(--m-sub)]")} onClick={() => setUsedTab(false)}>{t("Usable")}</button>
              <button type="button" className={cn("border-b-2 py-2", usedTab ? "border-white" : "border-transparent text-[var(--m-sub)]")} onClick={() => setUsedTab(true)}>{t("Used")}</button>
            </div>
            {shownPasses.length === 0 && <p className="py-6 text-center text-sm text-[var(--m-sub)]">{t("No passes saved on this phone.")}</p>}
            {shownPasses.map((p) => {
              const state = passState(p.until, day, p.used);
              return (
                <article key={p.id} className="overflow-hidden rounded-2xl bg-[var(--m-card)]">
                  {state === "soon" && <p className="bg-[#e53935] px-3 py-1.5 text-xs font-bold text-white">{t("This pass expires within a day.")}</p>}
                  <div className="p-3">
                    <p className="font-bold">{p.name}</p>
                    <p className="mt-1 text-sm text-[var(--m-sub)]">{t("Valid until {date}", { date: p.until.replaceAll("-", ". ") })}</p>
                    {state !== "expired" && (
                      <button type="button" className="mt-2 text-xs font-semibold text-[var(--m-accent)]" onClick={() => { const rows = passes.map((x) => (x.id === p.id ? { ...x, used: true } : x)); savePasses(rows); setPasses(rows); }}>
                        {t("Mark as used")}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            <div className="space-y-2 rounded-2xl bg-[var(--m-card)] p-3">
              <input value={passName} onChange={(e) => setPassName(e.target.value)} placeholder={t("Pass name")} aria-label={t("Pass name")} className="w-full rounded-xl bg-black/30 px-3 py-2.5 text-sm font-semibold outline-none placeholder:text-[var(--m-faint)]" />
              <input type="date" value={passUntil} onChange={(e) => setPassUntil(e.target.value)} aria-label={t("Valid until")} className="w-full rounded-xl bg-black/30 px-3 py-2.5 text-sm font-semibold outline-none" />
              <button type="button" onClick={addPass} className="w-full rounded-full bg-[#c4b5fd] py-2.5 text-sm font-bold text-[#1a1028]">{t("Save pass")}</button>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--m-faint)]">{t("Passes stay on this phone. Buying or scanning a real ticket still happens in the Budapest GO app.")}</p>
            <a href="https://bkk.hu/jegyek" target="_blank" rel="noreferrer" className="block rounded-full bg-[var(--m-card)] py-3 text-center text-sm font-bold">{t("Buy a ticket")}</a>
          </div>
        )}

        {tab === "menu" && (
          <div className="space-y-2">
            <button type="button" onClick={onOpenTransit} className="flex w-full items-center gap-3 rounded-2xl bg-[var(--m-card)] px-3 py-3 text-left text-sm font-bold">
              <Bell className="size-5 text-[#f5a524]" /> {t("My alerts")}
            </button>
            <div className="rounded-2xl bg-[var(--m-card)] p-3">
              <p className="flex items-center gap-2 text-sm font-bold"><TriangleAlert className="size-5 text-[#e53935]" /> {t("Live traffic")}</p>
              {late.length === 0 && <p className="mt-2 text-xs text-[var(--m-sub)]">{t("No MÁV trains are running late in this area right now.")}</p>}
              <ul className="mt-2 space-y-1.5">
                {late.map((v) => (
                  <li key={`${v.ref}-${v.from}-${v.to}`} className="text-xs">
                    <span className="font-extrabold">{v.ref}</span>
                    <span className="text-[var(--m-sub)]"> {v.headsign || v.to || ""} · {t("{min} min late", { min: v.delay ?? 0 })}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button type="button" onClick={onOpenSettings} className="flex w-full items-center gap-3 rounded-2xl bg-[var(--m-card)] px-3 py-3 text-left text-sm font-bold">
              <Settings className="size-5" /> {t("Settings")}
            </button>
            <a href="https://bkk.hu" target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-[var(--m-card)] px-3 py-3 text-sm font-bold">
              <Info className="size-5 text-[#7ec8ff]" /> {t("Budapest GO info")}
            </a>
            <p className="px-1 text-[11px] leading-relaxed text-[var(--m-faint)]">{t("Live positions and delays are from the MÁV feed. Budapest city tickets stay with BKK.")}</p>
          </div>
        )}
      </div>

      <nav className="grid grid-cols-4 border-t border-white/10 bg-[#0b0e14] pb-[max(8px,env(safe-area-inset-bottom))]" aria-label={t("Budapest GO")}>
        {tabs.map((item) => (
          <button key={item.id} type="button" onClick={() => setTab(item.id)} aria-current={tab === item.id ? "page" : undefined} className={cn("flex flex-col items-center gap-1 py-2 text-[11px] font-semibold", tab === item.id ? "text-white" : "text-[var(--m-sub)]")}>
            <span className={cn("grid size-8 place-items-center rounded-full", tab === item.id && "bg-white text-black")}>
              <item.Icon className="size-4" />
            </span>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
