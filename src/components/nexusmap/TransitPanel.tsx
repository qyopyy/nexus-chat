"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Plus, Trash2, X } from "lucide-react";
import { KINDS, KIND_INFO, MODES, MODE_EMOJI, MODE_LABEL, type LineKind, type Mode } from "@/lib/transit/types";
import { LEADS, favId, makeFav, saveFavs, type Fav } from "@/lib/transit/favs";
import type { TransitPrefs } from "@/lib/transit/prefs";
import { askPermission, notifyMode, syncAlerts, type NotifyMode, type SyncResult } from "@/lib/transit/notify";
import { useT } from "@/lib/i18n/store";
import { cn } from "@/lib/utils";
import type { TransitStatus } from "./transitLayer";

const REF_HINT: Partial<Record<LineKind, string>> = {
  intercity: "IC 150", interregio: "IR 21", fast: "G 12", regional: "S 40", suburban: "S 5", hev: "H5", metro: "M2", tram: "4-6", trolley: "79", "bus-day": "133E", "bus-night": "950", "bus-express": "233E", "bus-regional": "2265", ferry: "D11",
};

/** Transit: what to show on the map, line types, and favourite lines that notify you when they start or are about to arrive. */
export default function TransitPanel({
  prefs,
  onPrefs,
  status,
  favs,
  onFavs,
  onClose,
  onJourney,
  onBudapestGo,
  draft,
}: {
  prefs: TransitPrefs;
  onPrefs: (p: TransitPrefs) => void;
  status: TransitStatus;
  favs: Fav[];
  onFavs: (f: Fav[]) => void;
  onClose: () => void;
  onJourney?: () => void;
  onBudapestGo?: () => void;
  /** pre-fills the add form (from a tapped vehicle or stop) */
  draft?: { kind: LineKind; ref: string; stop: string } | null;
}) {
  const t = useT();
  const [kind, setKind] = useState<LineKind>(draft?.kind ?? "bus-day");
  const [ref, setRef] = useState(draft?.ref ?? "");
  const [stop, setStop] = useState(draft?.stop ?? "");
  const [lead, setLead] = useState(10);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<NotifyMode>("none");
  const [sync, setSync] = useState<SyncResult | null>(null);
  useEffect(() => setMode(notifyMode()), []);

  const toggleMode = (m: Mode) => {
    const has = prefs.modes.includes(m);
    const modes = has ? prefs.modes.filter((x) => x !== m) : [...prefs.modes, m];
    onPrefs({ ...prefs, modes: modes.length ? modes : prefs.modes });
  };
  const save = async (next: Fav[]) => {
    onFavs(next);
    saveFavs(next);
    setSync(await syncAlerts(next));
  };
  const add = async () => {
    const f = makeFav(kind, ref, stop.trim(), lead);
    if (!f) return setErr(t("Type the line number, for example {hint}.", { hint: REF_HINT[kind] ?? "4" }));
    if (favs.some((x) => x.id === f.id)) return setErr(t("That line is already in your favourites."));
    if (favs.length >= 30) return setErr(t("You can keep up to 30 favourites."));
    setErr(null);
    if (!(await askPermission())) setErr(t("Notifications are blocked. Allow them in your settings to get alerts."));
    setRef("");
    setStop("");
    await save([...favs, f]);
  };
  const flip = (id: string) => void save(favs.map((f) => (f.id === id ? { ...f, on: !f.on } : f)));
  const del = (id: string) => void save(favs.filter((f) => f.id !== id));

  const field = "w-full rounded-xl bg-[var(--m-card)] px-3 py-2.5 text-sm font-semibold text-[var(--m-txt)] outline-none placeholder:text-[var(--m-faint)]";
  return (
    <div className="absolute inset-0 z-[770] flex flex-col justify-end bg-black/50 backdrop-blur-[2px]" onClick={onClose}>
      <div className="max-h-[90%] overflow-y-auto overscroll-contain rounded-t-[28px] bg-[var(--m-sheet)] text-[var(--m-txt)] shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}>
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[var(--m-sheet)] px-5 pt-4 pb-3">
          <h2 className="text-xl font-bold">🚆 {t("Transit")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="grid size-9 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
            <X className="size-4" />
          </button>
        </div>

        {onBudapestGo && (
          <div className="px-5 pb-3">
            <button type="button" onClick={onBudapestGo} className="flex w-full items-center justify-between rounded-2xl bg-[var(--m-card)] px-3 py-3 text-left active:scale-[.99]">
              <span>
                <span className="block text-[15px] font-bold">{t("Budapest GO")}</span>
                <span className="block text-xs text-[var(--m-sub)]">{t("Plan a ride, save a stop, and see MÁV delays live.")}</span>
              </span>
              <span className="grid size-9 place-items-center rounded-full bg-[#c4b5fd] text-[11px] font-black text-[#1a1028]">GO</span>
            </button>
          </div>
        )}

        <section className="px-5 pb-4">
          <label className="flex items-center justify-between gap-3 py-1">
            <span className="text-[15px] font-semibold">{t("Show transit on the map")}</span>
            <button type="button" role="switch" aria-checked={prefs.on} onClick={() => onPrefs({ ...prefs, on: !prefs.on })} className={cn("relative h-8 w-14 shrink-0 rounded-full transition-colors", prefs.on ? "bg-[#34c759]" : "bg-[var(--m-card)]")}>
              <span className={cn("absolute top-1 left-1 size-6 rounded-full bg-white shadow transition-transform", prefs.on && "translate-x-6")} />
            </button>
          </label>
          <p className="mt-1 text-xs leading-relaxed text-[var(--m-sub)]" role="status">
            {!prefs.on
              ? t("Stations, stops and vehicles appear once you turn this on.")
              : status.zoomHint
                ? t("Zoom in a little to see stops.")
                : !status.timetable
                  ? t("Stops are shown. Moving trains need the timetable data, which isn't connected on this server yet.")
                  : status.realtime
                    ? t("Live positions from MÁV, Volán and BKK. The timetable fills the gaps. {n} vehicles in view.", { n: status.trains })
                    : t("Vehicles move along the timetable (no live delay feed). {n} in view.", { n: status.trains })}
          </p>
        </section>

        {onJourney && (
          <section className="px-5 pb-4">
            <button type="button" onClick={onJourney} className="flex w-full items-center justify-between rounded-2xl bg-[var(--m-card)] px-4 py-3.5 text-left active:scale-[.98]">
              <span>
                <span className="block text-[15px] font-bold">🧭 {t("Journey planner")}</span>
                <span className="block text-xs text-[var(--m-sub)]">{t("Trains, buses and HÉV between any two stations, from menetrendek.hu.")}</span>
              </span>
              <span aria-hidden className="text-[var(--m-sub)]">›</span>
            </button>
          </section>
        )}

        <section className="px-5 pb-4">
          <h3 className="mb-2 text-xs font-bold tracking-wider text-[var(--m-sub)] uppercase">{t("What to show")}</h3>
          <div className="flex flex-wrap gap-2">
            {MODES.map((m) => {
              const on = prefs.modes.includes(m);
              return (
                <button key={m} type="button" onClick={() => toggleMode(m)} aria-pressed={on} className={cn("rounded-full px-3.5 py-2 text-sm font-semibold active:scale-95", on ? "bg-[var(--m-accent)] text-[var(--m-on-accent)]" : "bg-[var(--m-card)]")}>
                  {MODE_EMOJI[m]} {t(MODE_LABEL[m])}
                </button>
              );
            })}
          </div>
        </section>

        <section className="px-5 pb-4">
          <h3 className="mb-2 text-xs font-bold tracking-wider text-[var(--m-sub)] uppercase">{t("My favourite lines")}</h3>
          {favs.length === 0 && <p className="text-sm text-[var(--m-sub)]">{t("Add a line and Nexus tells you when it starts or is about to reach your stop.")}</p>}
          <ul className="space-y-2">
            {favs.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-2xl bg-[var(--m-card)] p-3">
                <span className="grid h-9 min-w-9 place-items-center rounded-xl px-1.5 text-xs font-extrabold text-white" style={{ background: KIND_INFO[f.kind].color }}>{f.ref}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{t(KIND_INFO[f.kind].label)}</div>
                  <div className="truncate text-[11px] text-[var(--m-sub)]">
                    {f.stop ? t("{min} min before it reaches {stop}", { min: f.lead, stop: f.stop }) : t("{min} min before it starts", { min: f.lead })}
                  </div>
                </div>
                <button type="button" onClick={() => flip(f.id)} aria-label={f.on ? t("Turn alerts off") : t("Turn alerts on")} aria-pressed={f.on} className="grid size-9 place-items-center rounded-full bg-black/20 active:scale-95">
                  {f.on ? <Bell className="size-4 text-[var(--m-accent)]" /> : <BellOff className="size-4 opacity-60" />}
                </button>
                <button type="button" onClick={() => del(f.id)} aria-label={t("Remove")} className="grid size-9 place-items-center rounded-full bg-black/20 active:scale-95">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          {sync && (
            <p className="mt-2 text-xs text-[var(--m-sub)]" role="status">
              {!sync.timetable ? t("Alerts are saved, but timetable data isn't connected yet, so none can be scheduled.") : sync.message ?? t("{n} alerts are set for the next 12 hours.", { n: sync.count })}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--m-faint)]">
            {mode === "native" ? t("In the app, alerts are scheduled on your phone and arrive even when Nexus is closed. Open Nexus Map now and then to refresh them.") : mode === "page" ? t("In a browser, alerts only appear while Nexus is open. The phone app delivers them when closed.") : t("Alerts aren't supported in this browser.")}
          </p>
        </section>

        <section className="px-5 pb-5">
          <h3 className="mb-2 text-xs font-bold tracking-wider text-[var(--m-sub)] uppercase">{t("Add a line")}</h3>
          <div className="space-y-2">
            <select value={kind} onChange={(e) => setKind(e.target.value as LineKind)} className={field} aria-label={t("Line type")}>
              {KINDS.map((k) => (
                <option key={k} value={k} className="text-black">{MODE_EMOJI[KIND_INFO[k].mode]} {t(KIND_INFO[k].label)}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={12} placeholder={t("Number, e.g. {hint}", { hint: REF_HINT[kind] ?? "4" })} className={field} aria-label={t("Line number")} autoCapitalize="characters" />
              <select value={lead} onChange={(e) => setLead(Number(e.target.value))} className={field} aria-label={t("Warn me")}>
                {LEADS.map((m) => (
                  <option key={m} value={m} className="text-black">{t("{min} min before", { min: m })}</option>
                ))}
              </select>
            </div>
            <input value={stop} onChange={(e) => setStop(e.target.value)} maxLength={60} placeholder={t("Stop or station (optional)")} className={field} aria-label={t("Stop or station")} />
            {err && <p className="text-xs font-semibold text-red-400" role="alert">{err}</p>}
            <button type="button" onClick={() => void add()} className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--m-accent)] py-3 text-sm font-bold text-[var(--m-on-accent)] active:scale-[.98]">
              <Plus className="size-4" /> {t("Add to favourites")}
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--m-faint)]">{t("Leave the stop empty to be told when the line starts its run. Stop names are matched as typed, e.g. Keleti pályaudvar.")}</p>
        </section>
        <p className="px-5 text-[11px] leading-relaxed text-[var(--m-faint)]">{t("Stops © OpenStreetMap contributors. Timetables: operators' open data (e.g. MÁV, BKK) where connected.")}</p>
      </div>
    </div>
  );
}
export { favId };
