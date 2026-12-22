"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownUp, Bell, BellRing, CalendarPlus, ChevronDown, Copy, Pin, RefreshCw, Search, Share2, Star, TrainFront, Trash2, Volume2, X } from "lucide-react";
import {
  boardGapNotice,
  cleanCommute,
  countdownLabel,
  distLabel,
  etaShareText,
  farePerKm,
  journeyBadges,
  journeyCo2Grams,
  journeyIcs,
  journeyRailKm,
  journeyRideKm,
  journeySpeechText,
  journeyWalkKm,
  journeyWalkMinutes,
  liveMinutes,
  loadCommute,
  loadTripSettings,
  nextCommuteAt,
  saveCommute,
  saveTripSettings,
  scaleWalkMinutes,
  secondsUntil,
  sortJourneys,
  type Commute,
  type JourneySort,
  type TripSettings,
} from "@/lib/wumpJourney";
import { saveBlob } from "@/lib/saveFile";
import { toast, useApp } from "@/store/app";
import { bestPlace, type Journey, type Place } from "@/lib/transit/menetrend";
import { KIND_INFO, MODE_EMOJI, MODE_LABEL } from "@/lib/transit/types";
import {
  ALERT_MINUTES,
  FAV_ROUTES_EVENT,
  FAV_STOPS_EVENT,
  RECENTS_EVENT,
  STOP_ALERTS_EVENT,
  boardCacheFresh,
  cacheBoard,
  cachedBoardLabel,
  dueStopAlerts,
  groupBoardRows,
  isFavRoute,
  journeyMatchesFilter,
  journeyModes,
  legKind,
  loadCachedBoard,
  loadFavRoutes,
  loadFavStops,
  loadRecentRoutes,
  loadStopAlerts,
  nextBoardRow,
  rememberRouteSearch,
  removeRecentRoute,
  rowKind,
  saveFavRoutes,
  saveFavStops,
  saveStopAlerts,
  toggleFavRoute,
  walkLabel,
  walkMinutesToStop,
  type BoardRow,
  type FavRoute,
  type FavStop,
  type JourneyFilter,
  type RecentRoute,
  type StopAlert,
} from "@/lib/wumpTransit";
import { peekWumpFix } from "@/lib/wumpFix";
import { supabase } from "@/lib/supabase";
import { sendMessage } from "@/lib/data";
import { sfx } from "@/lib/sounds";
import { cn } from "@/lib/utils";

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

const FILTERS: { id: JourneyFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "rail", label: "🚆 Rail" },
  { id: "bus", label: "🚌 Bus" },
  { id: "direct", label: "Direct" },
];

async function lookupPlaces(q: string): Promise<Place[]> {
  try {
    const r = await fetch(`/api/transit/places?q=${encodeURIComponent(q)}`);
    return ((await r.json()) as { places?: Place[] }).places ?? [];
  } catch {
    return [];
  }
}

function PlaceField({
  label,
  value,
  place,
  onText,
  onPick,
}: {
  label: string;
  value: string;
  place: Place | null;
  onText: (v: string) => void;
  onPick: (p: Place) => void;
}) {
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
      const found = await lookupPlaces(v.trim());
      if (my === seq.current) setList(found);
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
        className={cn("w-full rounded-xl bg-black/30 px-3 py-2 text-sm font-semibold outline-none placeholder:text-sub/70", place && "ring-1 ring-sky-400/40")}
      />
      {list.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-xl bg-[#101623] p-1 shadow-xl ring-1 ring-white/10">
          {list.map((p) => (
            <li key={`${p.id}-${p.net}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(p);
                  setList([]);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-white/5"
              >
                <span className="truncate font-semibold">{p.name}</span>
                <span className="shrink-0 text-[11px] text-sub">{p.kind === "settlement" ? "Town" : p.settlement}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type BoardState = { loading: boolean; failed: boolean; rows: BoardRow[]; source: string; cachedAt?: number | null; fetchedAt: number };

function FavStopCard({
  stop,
  walkMin,
  alert,
  autoRefresh,
  onRemove,
  onToggleAlert,
  onBoard,
}: {
  stop: FavStop;
  walkMin: number | null;
  alert: StopAlert | undefined;
  autoRefresh: boolean;
  onRemove: () => void;
  onToggleAlert: (minutesBefore: (5 | 10 | 15) | null) => void;
  onBoard: (stop: FavStop, rows: BoardRow[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [board, setBoard] = useState<BoardState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async () => {
    setBoard((b) => ({ loading: true, failed: false, rows: b?.rows ?? [], source: b?.source ?? "", cachedAt: b?.cachedAt ?? null, fetchedAt: b?.fetchedAt ?? Date.now() }));
    try {
      const r = await fetch(`/api/transit/board?lat=${stop.lat}&lng=${stop.lng}&name=${encodeURIComponent(stop.name)}&mode=${encodeURIComponent(stop.mode)}`);
      const j = (await r.json()) as { rows?: BoardRow[]; source?: string };
      if (!r.ok) throw new Error("board");
      const rows = j.rows ?? [];
      cacheBoard(stop.id, rows, j.source ?? "");
      onBoard(stop, rows);
      setBoard({ loading: false, failed: false, rows, source: j.source ?? "", cachedAt: null, fetchedAt: Date.now() });
    } catch {
      // Offline / fetch failed: fall back to the last good board for this stop.
      const cached = loadCachedBoard(stop.id);
      if (cached && boardCacheFresh(cached, Date.now())) {
        onBoard(stop, cached.rows);
        setBoard({ loading: false, failed: false, rows: cached.rows, source: cached.source, cachedAt: cached.at, fetchedAt: cached.at });
      } else {
        setBoard({ loading: false, failed: true, rows: [], source: "", cachedAt: null, fetchedAt: Date.now() });
      }
    }
  }, [stop, onBoard]);

  // While the board is open: age the minutes honestly (30 s tick) and,
  // when the trip setting is on, refetch every minute.
  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [open ]);
  useEffect(() => {
    if (!open || !autoRefresh) return;
    const t = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(t);
  }, [open, autoRefresh, load]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !board) void load();
  };

  const nextRaw = board && !board.failed ? nextBoardRow(board.rows) : null;
  const next = nextRaw && board ? { ...nextRaw, minutes: liveMinutes(nextRaw, board.fetchedAt, nowMs) } : null;
  const gapNotice = board && !board.failed && board.rows.length > 1 ? boardGapNotice(board.rows) : null;

  return (
    <li className="rounded-xl bg-black/25 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/5 text-base" aria-hidden>
          {MODE_EMOJI[stop.mode]}
        </span>
        <button type="button" onClick={toggle} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-semibold">{stop.name}</span>
          <span className="block truncate text-[11px] text-sub">
            {MODE_LABEL[stop.mode]}
            {next ? ` · next ${next.line} in ${next.minutes <= 0 ? "now" : `${next.minutes} min`}` : ""}
            {walkLabel(walkMin) ?? ""}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onToggleAlert(alert ? null : 10)}
          aria-pressed={!!alert}
          aria-label={alert ? `Departure alert on for ${stop.name} — tap to change or turn off below` : `Alert me before departures from ${stop.name}`}
          title={alert ? `Alert ${alert.minutesBefore} min before` : "Departure alert"}
          className={cn("grid size-8 shrink-0 place-items-center rounded-full", alert ? "bg-amber-400/20 text-amber-200" : "bg-white/5 text-sub")}
        >
          {alert ? <BellRing className="size-3.5" /> : <Bell className="size-3.5" />}
        </button>
        <button type="button" onClick={toggle} aria-label={open ? "Hide departures" : "Show departures"} className="grid size-8 shrink-0 place-items-center rounded-full bg-white/5">
          <ChevronDown className={cn("size-4 transition", open && "rotate-180")} />
        </button>
        <button type="button" onClick={onRemove} aria-label={`Remove ${stop.name} from favourite stops`} className="grid size-8 shrink-0 place-items-center rounded-full bg-white/5 text-dnd">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      {alert && (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-sub">
          <BellRing className="size-3 text-amber-200" /> Alert me
          {ALERT_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onToggleAlert(m)}
              aria-pressed={alert.minutesBefore === m}
              className={cn("rounded-full px-2 py-0.5 font-bold", alert.minutesBefore === m ? "bg-amber-400 text-amber-950" : "bg-white/5 hover:bg-white/10")}
            >
              {m} min
            </button>
          ))}
          before · tap the bell again to turn off
        </div>
      )}
      {open && (
        <div className="mt-2 border-t border-white/5 pt-2">
          {board?.loading && !board.rows.length ? (
            <div className="animate-pulse space-y-2" aria-label="Checking departures">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="h-6 w-8 rounded-md bg-white/10" />
                  <div className="h-3 flex-1 rounded bg-white/10" />
                  <div className="h-3 w-10 rounded bg-white/10" />
                </div>
              ))}
            </div>
          ) : board?.failed ? (
            <div className="flex items-center justify-between gap-2 text-xs text-sub">
              <span>The timetable did not answer.</span>
              <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 font-bold text-txt">
                <RefreshCw className="size-3" /> Retry
              </button>
            </div>
          ) : board && !board.rows.length ? (
            <p className="text-xs text-sub">No more departures today.</p>
          ) : board ? (
            <div>
              {groupBoardRows(board.rows).map((group) => (
                <div key={group.id}>
                  <div className="mt-1.5 text-[10px] font-bold tracking-wider text-sub uppercase">{group.id === "rail" ? "🚆 Rail" : group.id === "road" ? "🚌 Bus & road" : "⛴️ Ferry"}</div>
                  <ul className="divide-y divide-white/5">
                    {group.rows.slice(0, 6).map((r, i) => {
                      const isNext = next === r;
                      return (
                        <li key={`${r.line}-${r.at}-${i}`} className={cn("flex items-center gap-2 py-1.5 text-xs", isNext && "-mx-1 rounded-lg bg-sky-400/10 px-1 ring-1 ring-sky-300/25")}>
                          <span className="grid h-6 min-w-6 place-items-center rounded-md px-1 text-[11px] font-extrabold text-white" style={{ background: KIND_INFO[rowKind(r)].color }}>
                            {r.line}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-semibold">{r.destination}</span>
                          {isNext && <span className="shrink-0 rounded-full bg-sky-400 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-950 uppercase">Next</span>}
                          <span className="shrink-0 text-sub">{liveMinutes(r, board.fetchedAt, nowMs) <= 0 ? "Due" : `${liveMinutes(r, board.fetchedAt, nowMs)} min`}</span>
                          <span className="shrink-0 font-semibold tabular-nums">{r.at}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {gapNotice && <p className="mt-1.5 rounded-lg bg-amber-400/10 px-2 py-1 text-[10px] font-semibold text-amber-200">⚠ {gapNotice}</p>}
              <div className="mt-1.5 flex items-center justify-between text-[10px] text-sub">
                <span>
                  {board.cachedAt ? (
                    <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 font-bold text-amber-200">{cachedBoardLabel({ rows: board.rows, source: board.source, at: board.cachedAt })}</span>
                  ) : board.source ? (
                    `Times from ${board.source}.`
                  ) : (
                    ""
                  )}
                </span>
                <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 font-bold text-sky-200">
                  <RefreshCw className={cn("size-3", board.loading && "animate-spin")} /> Refresh
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** Bus & rail checks inside Wump: route search (menetrendek.hu), recent routes and favourite stops. */
export default function WumpTransitPanel() {
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(nowTime);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Journey[] | null>(null);
  const [filter, setFilter] = useState<JourneyFilter>("all");
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [recents, setRecents] = useState<RecentRoute[]>([]);
  const [favStops, setFavStops] = useState<FavStop[]>([]);
  const [favRoutes, setFavRoutes] = useState<FavRoute[]>([]);
  const [stopAlerts, setStopAlerts] = useState<StopAlert[]>([]);
  const [myFix, setMyFix] = useState<{ lat: number; lng: number } | null>(null);
  const [shareIdx, setShareIdx] = useState<number | null>(null);
  const [sharePicked, setSharePicked] = useState<Set<string>>(new Set());
  const [shareBusy, setShareBusy] = useState(false);
  const [trip, setTrip] = useState<TripSettings>(() => loadTripSettings());
  const [sort, setSort] = useState<JourneySort>("best");
  const [commute, setCommute] = useState<Commute | null>(() => loadCommute());
  const [boardMap, setBoardMap] = useState<Map<string, { stop: FavStop; rows: BoardRow[]; fetchedAt: number }>>(new Map());
  const [boardMode, setBoardMode] = useState(false);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(() => new Date());

  const updateTrip = (patch: Partial<TripSettings>) => {
    setTrip((cur) => {
      const next = { ...cur, ...patch };
      saveTripSettings(next);
      return next;
    });
  };

  // 1 s clock for the next-departure countdown hero.
  useEffect(() => {
    const t = window.setInterval(() => setNowSec(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const boardsRef = useRef(new Map<string, { stopId: string; stopName: string; rows: BoardRow[] }>());
  const firedRef = useRef(new Set<string>());
  const meId = useApp((s) => s.userId);
  const friendships = useApp((s) => s.friendships);
  const profiles = useApp((s) => s.profiles);
  const friendIds = friendships
    .filter((f) => f.status === "accepted" && meId && (f.requester_id === meId || f.addressee_id === meId))
    .map((f) => (f.requester_id === meId ? f.addressee_id : f.requester_id));

  useEffect(() => {
    const syncRecents = () => setRecents(loadRecentRoutes());
    const syncFavs = () => setFavStops(loadFavStops());
    const syncRoutes = () => setFavRoutes(loadFavRoutes());
    const syncAlerts = () => setStopAlerts(loadStopAlerts());
    syncRecents();
    syncFavs();
    syncRoutes();
    syncAlerts();
    window.addEventListener(RECENTS_EVENT, syncRecents);
    window.addEventListener(FAV_STOPS_EVENT, syncFavs);
    window.addEventListener(FAV_ROUTES_EVENT, syncRoutes);
    window.addEventListener(STOP_ALERTS_EVENT, syncAlerts);
    return () => {
      window.removeEventListener(RECENTS_EVENT, syncRecents);
      window.removeEventListener(FAV_STOPS_EVENT, syncFavs);
      window.removeEventListener(FAV_ROUTES_EVENT, syncRoutes);
      window.removeEventListener(STOP_ALERTS_EVENT, syncAlerts);
    };
  }, []);

  // My device fix (device-only — no publish needed) for walk times to stops.
  useEffect(() => {
    const tick = () => {
      const fix = peekWumpFix();
      setMyFix(fix ? { lat: fix.lat, lng: fix.lng } : null);
    };
    tick();
    const t = window.setInterval(tick, 30_000);
    return () => window.clearInterval(t);
  }, []);

  const onBoard = useCallback((stop: FavStop, rows: BoardRow[]) => {
    boardsRef.current.set(stop.id, { stopId: stop.id, stopName: stop.name, rows });
    setBoardMap((cur) => new Map(cur).set(stop.id, { stop, rows, fetchedAt: Date.now() }));
  }, []);

  // Departure alerts: while Wump is open, check already-fetched boards every 30 s.
  useEffect(() => {
    if (!stopAlerts.length) return;
    const tick = () => {
      const boards = [...boardsRef.current.values()].filter((b) => {
        if (!trip.alertRadiusKm || !myFix) return true;
        const stop = favStops.find((s) => s.id === b.stopId);
        if (!stop) return true;
        const wm = walkMinutesToStop(myFix, stop);
        return wm != null && wm <= trip.alertRadiusKm * 12; // ~12 min walk per km
      });
      const due = dueStopAlerts(stopAlerts, boards, firedRef.current);
      for (const d of due) {
        firedRef.current.add(d.key);
        toast(`🚌 Your ${d.line} from ${d.stopName} leaves in ${d.minutes} min`, "info");
        try {
          sfx.notify();
        } catch {
          /* sound is a bonus */
        }
        if (trip.vibrate) {
          try {
            navigator.vibrate?.(120);
          } catch {
            /* unsupported */
          }
        }
        if (trip.voice) {
          try {
            const u = new SpeechSynthesisUtterance(`Your ${d.line} from ${d.stopName} leaves in ${d.minutes} minutes.`);
            speechSynthesis.speak(u);
          } catch {
            /* unsupported */
          }
        }
      }
      if (firedRef.current.size > 200) firedRef.current = new Set([...firedRef.current].slice(-100));
    };
    tick();
    const t = window.setInterval(tick, 30_000);
    return () => window.clearInterval(t);
  }, [stopAlerts, trip.alertRadiusKm, trip.vibrate, trip.voice, myFix, favStops]);

  const setAlertFor = useCallback((stopId: string, minutesBefore: (5 | 10 | 15) | null) => {
    setStopAlerts((cur) => {
      const rest = cur.filter((a) => a.stopId !== stopId);
      const next = minutesBefore == null ? rest : [{ stopId, minutesBefore }, ...rest];
      saveStopAlerts(next);
      return next;
    });
  }, []);

  const search = useCallback(
    async (fromName?: string, toName?: string, pair?: { a: Place; b: Place }) => {
      const aText = (fromName ?? fromText).trim();
      const bText = (toName ?? toText).trim();
      if (aText.length < 2 || bText.length < 2) return;
      setErr(null);
      setRes(null);
      setFilter("all");
      setBusy(true);
      try {
        const a = pair?.a ?? (from && aText === from.name ? from : bestPlace(await lookupPlaces(aText), aText));
        const b = pair?.b ?? (to && bText === to.name ? to : bestPlace(await lookupPlaces(bText), bText));
        if (!a || !b) {
          setErr("I could not find that place. Pick one from the list.");
          return;
        }
        setFrom(a);
        setTo(b);
        setFromText(a.name);
        setToText(b.name);
        const qs = new URLSearchParams({
          from: String(a.id),
          fromNet: String(a.net),
          fromName: a.name,
          fromTown: String(a.settlementId ?? 0),
          to: String(b.id),
          toNet: String(b.net),
          toName: b.name,
          toTown: String(b.settlementId ?? 0),
          date,
          time,
        });
        const r = await fetch(`/api/transit/journey?${qs}`);
        const j = (await r.json()) as { journeys?: Journey[]; error?: string };
        if (!r.ok || j.error) {
          setErr(j.error ?? "The timetable is busy. Try again in a minute.");
          return;
        }
        setRes(j.journeys ?? []);
        setOpenIdx(0);
        rememberRouteSearch(a.name, b.name);
      } catch {
        setErr("No connection. Check your network and try again.");
      } finally {
        setBusy(false);
      }
    },
    [fromText, toText, from, to, date, time],
  );

  const swap = () => {
    setFrom(to);
    setTo(from);
    setFromText(toText);
    setToText(fromText);
    setRes(null);
    setErr(null);
  };

  const applyRecent = (r: RecentRoute) => {
    setFrom(null);
    setTo(null);
    setFromText(r.from);
    setToText(r.to);
    void search(r.from, r.to);
  };

  const applyFavRoute = (r: FavRoute) => {
    const a: Place = { id: r.from.id, net: r.from.net, name: r.from.name, settlement: "", kind: "station", settlementId: r.from.settlementId };
    const b: Place = { id: r.to.id, net: r.to.net, name: r.to.name, settlement: "", kind: "station", settlementId: r.to.settlementId };
    setFrom(a);
    setTo(b);
    setFromText(a.name);
    setToText(b.name);
    void search(a.name, b.name, { a, b });
  };

  const routeIsFav = from && to ? isFavRoute(favRoutes, from.name, to.name) : false;
  const toggleCurrentRouteFav = () => {
    if (!from || !to) return;
    const next = toggleFavRoute(
      loadFavRoutes(),
      { id: from.id, net: from.net, name: from.name, settlementId: from.settlementId },
      { id: to.id, net: to.net, name: to.name, settlementId: to.settlementId },
      Date.now(),
    );
    saveFavRoutes(next);
    toast(routeIsFav ? "Route removed from favourites" : "Route saved to favourites", "success");
  };

  const journeySummary = (j: Journey): string => {
    const first = j.legs[0];
    const last = j.legs[j.legs.length - 1];
    const lines = j.legs
      .filter((l) => !l.walk && l.line)
      .map((l) => l.line)
      .join(", ");
    return [
      `🚆 ${first?.from ?? fromText} → ${last?.to ?? toText}`,
      `${j.dep} → ${j.arr}${j.nextDay ? " (+1 day)" : ""} · ${dur(j.minutes)} · ${j.transfers === 0 ? "direct" : `${j.transfers} change${j.transfers > 1 ? "s" : ""}`}`,
      lines ? `Lines: ${lines}` : null,
      j.fare > 0 ? `Fare: ${j.fare.toLocaleString()} Ft` : null,
      "Planned in Wump · Bus & rail",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const sendJourney = async (j: Journey) => {
    setShareBusy(true);
    let n = 0;
    for (const id of sharePicked) {
      const { data: conv, error } = await supabase.rpc("get_or_create_dm", { p_user: id });
      if (error || !conv) continue;
      try {
        await sendMessage(conv as string, journeySummary(j));
        n += 1;
      } catch {
        /* this friend is skipped */
      }
    }
    setShareBusy(false);
    setShareIdx(null);
    setSharePicked(new Set());
    toast(n ? `Journey sent to ${n} chat${n === 1 ? "" : "s"}` : "Couldn't send the journey", n ? "success" : "error");
  };

  const filtered = res
    ? res.filter((j) => journeyMatchesFilter(j, filter) && (!trip.maxWalkMin || journeyWalkMinutes(j) <= trip.maxWalkMin))
    : null;
  const shown = filtered ? sortJourneys(filtered, sort) : null;
  const badges = shown ? journeyBadges(shown) : new Map<Journey, ReturnType<typeof journeyBadges> extends Map<Journey, infer B> ? B : never>();
  const ordered = shown
    ? [...shown].sort((a, b) => {
        const ka = `${a.dep}-${a.arr}` === pinnedKey ? 0 : 1;
        const kb = `${b.dep}-${b.arr}` === pinnedKey ? 0 : 1;
        return ka - kb;
      })
    : null;

  const downloadIcs = (j: Journey) => {
    const name = `${fromText} → ${toText}`;
    void saveBlob(new Blob([journeyIcs(j, date, name)], { type: "text/calendar" }), `wump-journey-${date}.ics`);
    toast("Calendar file saved", "success");
  };

  const copyEta = async (j: Journey) => {
    try {
      await navigator.clipboard.writeText(etaShareText(j, fromText, toText, new Date()));
      toast("Live ETA copied — paste it anywhere", "success");
    } catch {
      toast("Couldn't copy on this device", "error");
    }
  };

  const announce = (j: Journey) => {
    try {
      speechSynthesis.cancel();
      speechSynthesis.speak(new SpeechSynthesisUtterance(journeySpeechText(j, fromText, toText)));
    } catch {
      toast("Voice isn't available on this device", "error");
    }
  };

  // Next departure across all loaded favourite-stop boards (countdown hero).
  const heroNext = ((): { stopName: string; row: BoardRow; secs: number } | null => {
    let best: { stopName: string; row: BoardRow; secs: number } | null = null;
    for (const { stop, rows } of boardMap.values()) {
      const row = nextBoardRow(rows);
      if (!row) continue;
      const secs = secondsUntil(row.at, nowSec);
      if (secs < -300) continue;
      if (!best || secs < best.secs) best = { stopName: stop.name, row, secs };
    }
    return best;
  })();

  return (
    <section className="overflow-hidden rounded-2xl bg-side ring-1 ring-white/5">
      <div className="flex items-center gap-3 border-b border-white/5 px-4 py-3">
        <div className="grid size-9 place-items-center rounded-xl bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/20">
          <TrainFront className="size-4" />
        </div>
        <div>
          <div className="text-sm font-bold">Bus & rail</div>
          <p className="text-[11px] text-sub">Check a route, jump back to recent searches, and watch your favourite stops.</p>
        </div>
      </div>

      <div className="space-y-3 px-4 py-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            <PlaceField label="From (station or town)" value={fromText} place={from} onText={(v) => { setFromText(v); setFrom(null); }} onPick={(p) => { setFrom(p); setFromText(p.name); }} />
            <PlaceField label="To (station or town)" value={toText} place={to} onText={(v) => { setToText(v); setTo(null); }} onPick={(p) => { setTo(p); setToText(p.name); }} />
          </div>
          <button type="button" onClick={swap} aria-label="Swap from and to" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/5 ring-1 ring-white/10 transition hover:bg-white/10">
            <ArrowDownUp className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Day" className="rounded-xl bg-black/30 px-3 py-2 text-sm font-semibold outline-none [color-scheme:dark]" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" className="rounded-xl bg-black/30 px-3 py-2 text-sm font-semibold outline-none [color-scheme:dark]" />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || fromText.trim().length < 2 || toText.trim().length < 2}
            onClick={() => void search()}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white py-2.5 text-sm font-bold text-black transition active:scale-[.98] disabled:opacity-40"
          >
            <Search className="size-4" /> {busy ? "Searching…" : "Check route"}
          </button>
          <button
            type="button"
            disabled={!from || !to}
            onClick={toggleCurrentRouteFav}
            aria-pressed={routeIsFav}
            title={routeIsFav ? "Remove this route from favourites" : "Save this route as a favourite"}
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-full ring-1 transition disabled:opacity-40",
              routeIsFav ? "bg-amber-400/20 text-amber-200 ring-amber-300/30" : "bg-white/5 text-sub ring-white/10 hover:bg-white/10",
            )}
          >
            <Star className={cn("size-4", routeIsFav && "fill-amber-200")} />
          </button>
        </div>
        {err && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 ring-1 ring-rose-400/20" role="alert">
            <span>{err}</span>
            <button type="button" onClick={() => void search()} className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 font-bold text-txt">
              Retry
            </button>
          </div>
        )}

        <details className="rounded-xl bg-black/25 px-3 py-2">
          <summary className="cursor-pointer text-xs font-bold text-sub">🧭 Trip tools — walk speed, units, voice, commute</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] font-semibold text-sub">
            <label className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1.5">
              Walk speed
              <select value={trip.walkSpeed} onChange={(e) => updateTrip({ walkSpeed: e.target.value as TripSettings["walkSpeed"] })} className="rounded-md bg-black/40 px-1.5 py-1 text-txt outline-none" aria-label="Walking speed">
                <option value="slow">Slow</option>
                <option value="standard">Standard</option>
                <option value="fast">Fast</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1.5">
              Distances
              <select value={trip.units} onChange={(e) => updateTrip({ units: e.target.value as TripSettings["units"] })} className="rounded-md bg-black/40 px-1.5 py-1 text-txt outline-none" aria-label="Distance units">
                <option value="km">km</option>
                <option value="mi">miles</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1.5">
              Max walk / trip
              <select value={trip.maxWalkMin} onChange={(e) => updateTrip({ maxWalkMin: Number(e.target.value) })} className="rounded-md bg-black/40 px-1.5 py-1 text-txt outline-none" aria-label="Maximum walking per journey">
                <option value={0}>Any</option>
                <option value={10}>10 min</option>
                <option value={20}>20 min</option>
                <option value={30}>30 min</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1.5">
              Alert radius
              <select value={trip.alertRadiusKm} onChange={(e) => updateTrip({ alertRadiusKm: Number(e.target.value) })} className="rounded-md bg-black/40 px-1.5 py-1 text-txt outline-none" aria-label="Departure alert radius">
                <option value={0}>Any</option>
                <option value={1}>1 km</option>
                <option value={2}>2 km</option>
                <option value={5}>5 km</option>
                <option value={10}>10 km</option>
              </select>
            </label>
            <button type="button" onClick={() => updateTrip({ voice: !trip.voice })} aria-pressed={trip.voice} className={cn("rounded-lg px-2 py-1.5 text-left", trip.voice ? "bg-sky-400/20 text-sky-100" : "bg-white/5")}>
              🔊 Voice alerts {trip.voice ? "on" : "off"}
            </button>
            <button type="button" onClick={() => updateTrip({ vibrate: !trip.vibrate })} aria-pressed={trip.vibrate} className={cn("rounded-lg px-2 py-1.5 text-left", trip.vibrate ? "bg-sky-400/20 text-sky-100" : "bg-white/5")}>
              📳 Vibration {trip.vibrate ? "on" : "off"}
            </button>
            <button type="button" onClick={() => updateTrip({ boardAutoRefresh: !trip.boardAutoRefresh })} aria-pressed={trip.boardAutoRefresh} className={cn("rounded-lg px-2 py-1.5 text-left", trip.boardAutoRefresh ? "bg-sky-400/20 text-sky-100" : "bg-white/5")}>
              🔄 Board auto-refresh {trip.boardAutoRefresh ? "on" : "off"}
            </button>
            <button
              type="button"
              disabled={!from || !to}
              onClick={() => {
                const c = cleanCommute({ fromName: from!.name, toName: to!.name, days: [1, 2, 3, 4, 5], time });
                if (c) {
                  saveCommute(c);
                  setCommute(c);
                  toast("Commute saved — weekdays at " + c.time, "success");
                }
              }}
              className="rounded-lg bg-white/5 px-2 py-1.5 text-left disabled:opacity-40"
            >
              🏠 Set this route as my commute
            </button>
          </div>
          {commute && (
            <div className="mt-2 rounded-lg bg-white/5 px-2.5 py-2 text-[11px]">
              <div className="font-bold text-txt">
                🏠 {commute.fromName} → {commute.toName}
              </div>
              <div className="mt-0.5 text-sub">
                Next: {nextCommuteAt(commute, new Date()).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })} · days{" "}
                {commute.days.map((d) => "SMTWTFS"[d]).join(" ")} · {commute.time}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={commute.days.includes(d)}
                    onClick={() => {
                      const days = commute.days.includes(d) ? commute.days.filter((x) => x !== d) : [...commute.days, d].sort();
                      if (!days.length) return;
                      const c = { ...commute, days };
                      saveCommute(c);
                      setCommute(c);
                    }}
                    className={cn("size-6 rounded-full text-[10px] font-bold", commute.days.includes(d) ? "bg-sky-400 text-sky-950" : "bg-white/10 text-sub")}
                  >
                    {"SMTWTFS"[d]}
                  </button>
                ))}
                <input
                  type="time"
                  value={commute.time}
                  aria-label="Commute time"
                  onChange={(e) => {
                    const c = { ...commute, time: e.target.value || commute.time };
                    saveCommute(c);
                    setCommute(c);
                  }}
                  className="rounded-md bg-black/40 px-1.5 py-0.5 text-txt outline-none [color-scheme:dark]"
                />
                <button type="button" onClick={() => void search(commute.fromName, commute.toName)} className="rounded-full bg-white px-2.5 py-0.5 font-bold text-black">
                  Plan commute now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveCommute(null);
                    setCommute(null);
                  }}
                  className="rounded-full bg-white/10 px-2.5 py-0.5 font-bold text-sub"
                >
                  Remove
                </button>
              </div>
            </div>
          )}
        </details>

        {heroNext && (
          <div className="flex items-center gap-2 rounded-xl bg-sky-400/10 px-3 py-2 ring-1 ring-sky-300/20" role="status">
            <span className="text-base" aria-hidden>⏱️</span>
            <p className="min-w-0 flex-1 truncate text-xs font-semibold">
              Next: <span className="font-extrabold">{heroNext.row.line}</span> from {heroNext.stopName} — {countdownLabel(heroNext.secs)}
            </p>
            <button type="button" onClick={() => setBoardMode(true)} className="shrink-0 rounded-full bg-sky-400 px-2.5 py-1 text-[11px] font-extrabold text-sky-950">
              Board mode
            </button>
          </div>
        )}

        {busy && (
          <div className="animate-pulse space-y-2" aria-label="Searching for journeys">
            {[0, 1].map((i) => (
              <div key={i} className="rounded-xl bg-black/25 px-3 py-3">
                <div className="h-4 w-1/2 rounded bg-white/10" />
                <div className="mt-2 h-3 w-1/3 rounded bg-white/5" />
              </div>
            ))}
          </div>
        )}

        {res && !busy && !res.length && !err && <p className="text-xs text-sub">No journeys found for that time. Try another time or day.</p>}
        {res && res.length > 0 && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={cn("rounded-full px-3 py-1 text-[11px] font-bold transition", filter === f.id ? "bg-white text-black" : "bg-white/5 text-sub ring-1 ring-white/10 hover:bg-white/10")}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-sub">
              <label htmlFor="wump-sort">Sort journeys</label>
              <select id="wump-sort" value={sort} onChange={(e) => setSort(e.target.value as JourneySort)} className="rounded-md bg-black/40 px-1.5 py-1 text-txt outline-none">
                <option value="best">Best overall</option>
                <option value="fastest">Fastest</option>
                <option value="cheapest">Cheapest</option>
                <option value="changes">Fewest changes</option>
                <option value="walking">Least walking</option>
                <option value="arrival">Earliest arrival</option>
              </select>
              {trip.maxWalkMin > 0 && <span>· max {trip.maxWalkMin} min walk</span>}
            </div>
            {shown && !shown.length && <p className="text-xs text-sub">No journeys match that filter. Try All.</p>}
            <ul className="space-y-2">
              {(ordered ?? []).map((j, i) => {
                const modes = journeyModes(j);
                const open = openIdx === i;
                const jb = badges.get(j);
                const rideKm = journeyRideKm(j);
                const walkKm = journeyWalkKm(j);
                const co2 = journeyCo2Grams(j, journeyRailKm(j));
                const fpk = farePerKm(j);
                const isPinned = pinnedKey === `${j.dep}-${j.arr}`;
                return (
                  <li key={`${j.dep}-${j.arr}-${i}`} className="overflow-hidden rounded-xl bg-black/25">
                    <button type="button" onClick={() => setOpenIdx(open ? null : i)} aria-expanded={open} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-extrabold tabular-nums">
                          {j.dep} → {j.arr}
                          {j.nextDay ? <sup className="ml-0.5 text-[10px] text-sub">+1</sup> : null}
                        </div>
                        <div className="text-[11px] text-sub">
                          {dur(j.minutes)} · {j.transfers === 0 ? "direct" : `${j.transfers} change${j.transfers > 1 ? "s" : ""}`}
                          {j.fare > 0 ? ` · ${j.fare.toLocaleString()} Ft` : ""}
                        </div>
                        {(jb?.fastest || jb?.cheapest || jb?.fewestChanges || jb?.leastWalking || isPinned) && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {isPinned && <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">📌 Pinned</span>}
                            {jb?.fastest && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">⚡ Fastest</span>}
                            {jb?.cheapest && <span className="rounded-full bg-lime-500/20 px-2 py-0.5 text-[10px] font-bold text-lime-200">💰 Cheapest</span>}
                            {jb?.fewestChanges && <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold text-violet-200">🔁 Fewest changes</span>}
                            {jb?.leastWalking && <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-bold text-teal-200">🚶 Least walking</span>}
                          </div>
                        )}
                        <div className="mt-0.5 text-[11px] text-sub">
                          {distLabel(rideKm, trip.units)} riding{walkKm > 0 ? ` · ${distLabel(walkKm, trip.units)} walking` : ""} · ≈{co2 >= 1000 ? `${(co2 / 1000).toFixed(1)} kg` : `${co2} g`} CO₂ (estimate)
                          {fpk ? ` · ${fpk} Ft/km` : ""}
                        </div>
                        {(modes.rail || modes.bus) && (
                          <div className="mt-1 flex gap-1">
                            {modes.rail && <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">🚆 Rail</span>}
                            {modes.bus && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">🚌 Bus</span>}
                          </div>
                        )}
                      </div>
                      <ChevronDown className={cn("size-4 shrink-0 text-sub transition", open && "rotate-180")} />
                    </button>
                    <div className="flex flex-wrap items-center gap-2 border-t border-white/5 px-3 py-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShareIdx(shareIdx === i ? null : i);
                          setSharePicked(new Set());
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-sky-400/10 px-2.5 py-1 text-[11px] font-bold text-sky-200 ring-1 ring-sky-300/20"
                      >
                        <Share2 className="size-3" /> Share to chat
                      </button>
                      <button type="button" onClick={() => downloadIcs(j)} className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-bold text-sub ring-1 ring-white/10 hover:bg-white/10">
                        <CalendarPlus className="size-3" /> Calendar
                      </button>
                      <button type="button" onClick={() => void copyEta(j)} className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-bold text-sub ring-1 ring-white/10 hover:bg-white/10">
                        <Copy className="size-3" /> Live ETA
                      </button>
                      <button type="button" onClick={() => announce(j)} className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-bold text-sub ring-1 ring-white/10 hover:bg-white/10">
                        <Volume2 className="size-3" /> Announce
                      </button>
                      <button
                        type="button"
                        onClick={() => setPinnedKey(isPinned ? null : `${j.dep}-${j.arr}`)}
                        aria-pressed={isPinned}
                        className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-bold text-sub ring-1 ring-white/10 hover:bg-white/10"
                      >
                        <Pin className="size-3" /> {isPinned ? "Unpin" : "Pin"}
                      </button>
                      {shareIdx === i && (
                        <span className="text-[11px] text-sub">{friendIds.length ? "Pick friends, then send:" : "Add Nexus friends first to share."}</span>
                      )}
                    </div>
                    {shareIdx === i && friendIds.length > 0 && (
                      <div className="border-t border-white/5 px-3 py-2">
                        <ul className="max-h-28 space-y-1 overflow-y-auto">
                          {friendIds.map((id) => (
                            <li key={id}>
                              <button
                                type="button"
                                onClick={() =>
                                  setSharePicked((cur) => {
                                    const next = new Set(cur);
                                    if (next.has(id)) next.delete(id);
                                    else next.add(id);
                                    return next;
                                  })
                                }
                                className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-left text-xs font-semibold hover:bg-white/5"
                              >
                                <span className="truncate">{profiles[id]?.display_name || profiles[id]?.username || "Friend"}</span>
                                <span>{sharePicked.has(id) ? "✓" : ""}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          disabled={shareBusy || !sharePicked.size}
                          onClick={() => void sendJourney(j)}
                          className="mt-2 w-full rounded-xl bg-white py-2 text-xs font-bold text-black disabled:opacity-40"
                        >
                          {shareBusy ? "Sending…" : "Send journey"}
                        </button>
                      </div>
                    )}
                    {open && (
                      <ol className="space-y-2 border-t border-white/5 px-3 py-2.5">
                        {j.legs.map((l, k) => {
                          const kind = legKind(l);
                          return (
                            <li key={k} className="text-xs leading-snug">
                              <div className="font-bold tabular-nums">
                                {l.dep} {l.from}
                              </div>
                              <div className="my-0.5 flex items-center gap-1.5 border-l-2 border-sky-400/60 pl-2.5 text-[11px] text-sub">
                                {l.walk ? (
                                  <span>🚶 Walk</span>
                                ) : (
                                  <>
                                    {l.line && (
                                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded px-1 text-[10px] font-extrabold text-white" style={{ background: kind ? KIND_INFO[kind].color : "#64748b" }}>
                                        {l.line}
                                      </span>
                                    )}
                                    <span className="truncate">
                                      {kind ? KIND_INFO[kind].label : l.company || "Service"}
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
                );
              })}
            </ul>
          </>
        )}

        {recents.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-sub uppercase">
              Recent routes
            </div>
            <ul className="space-y-1.5">
              {recents.map((r) => (
                <li key={r.id} className="flex items-center gap-2 rounded-xl bg-black/25 py-1 pr-1.5 pl-3">
                  <button type="button" onClick={() => applyRecent(r)} className="min-w-0 flex-1 truncate py-1 text-left text-xs font-semibold">
                    {r.from} <span className="text-sub">→</span> {r.to}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${r.from} to ${r.to} from recent routes`}
                    onClick={() => setRecents(removeRecentRoute(r.id))}
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-white/5 text-sub transition hover:bg-white/10"
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {favRoutes.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-sub uppercase">
              <Star className="size-3.5 text-amber-300" /> Favourite routes
            </div>
            <ul className="space-y-1.5">
              {favRoutes.map((r) => (
                <li key={r.id} className="flex items-center gap-2 rounded-xl bg-black/25 py-1 pr-1.5 pl-3">
                  <button type="button" onClick={() => applyFavRoute(r)} className="min-w-0 flex-1 truncate py-1 text-left text-xs font-semibold" title="Re-plan this route">
                    {r.from.name} <span className="text-sub">→</span> {r.to.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${r.from.name} to ${r.to.name} from favourite routes`}
                    onClick={() => saveFavRoutes(loadFavRoutes().filter((x) => x.id !== r.id))}
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-white/5 text-sub transition hover:bg-white/10"
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-sub uppercase">
            <Star className="size-3.5 text-amber-300" /> Favourite stops
          </div>
          {favStops.length === 0 ? (
            <p className="rounded-xl bg-black/25 px-3 py-2.5 text-xs leading-relaxed text-sub">
              No favourite stops yet. Open a stop on Nexus Map and tap <span className="font-semibold text-txt">📌 Save stop</span> — its next departures will live here.
            </p>
          ) : (
            <ul className="space-y-2">
              {favStops.map((s) => (
                <FavStopCard
                  key={s.id}
                  stop={s}
                  walkMin={scaleWalkMinutes(walkMinutesToStop(myFix, s), trip.walkSpeed)}
                  autoRefresh={trip.boardAutoRefresh}
                  alert={stopAlerts.find((a) => a.stopId === s.id)}
                  onToggleAlert={(minutes) => setAlertFor(s.id, minutes)}
                  onBoard={onBoard}
                  onRemove={() => {
                    saveFavStops(loadFavStops().filter((x) => x.id !== s.id));
                    setAlertFor(s.id, null);
                    toast("Stop removed", "success");
                  }}
                />
              ))}
            </ul>
          )}
        </div>
        <p className="text-[10px] leading-relaxed text-sub/80">Timetable data from menetrendek.hu. Check the operator for last-minute changes.</p>
      </div>
      {boardMode && (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-[#05080f] p-4" role="dialog" aria-label="Departure board mode">
          <div className="mx-auto max-w-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">🚌 Departure board</h2>
              <button type="button" onClick={() => setBoardMode(false)} className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-bold">
                Close
              </button>
            </div>
            {boardMap.size === 0 ? (
              <p className="mt-4 text-sm text-sub">Open a favourite stop above first — board mode shows the departures already loaded here, big and glanceable.</p>
            ) : (
              [...boardMap.values()].map(({ stop, rows, fetchedAt }) => (
                <div key={stop.id} className="mt-5">
                  <div className="text-sm font-bold tracking-wider text-sky-200 uppercase">{stop.name}</div>
                  <ul className="mt-1 divide-y divide-white/10">
                    {[...rows]
                      .sort((a, b) => a.minutes - b.minutes)
                      .slice(0, 8)
                      .map((r, i) => (
                        <li key={`${r.line}-${r.at}-${i}`} className="flex items-baseline gap-3 py-2">
                          <span className="text-2xl font-extrabold text-white">{r.line}</span>
                          <span className="min-w-0 flex-1 truncate text-lg font-semibold">{r.destination}</span>
                          <span className="text-lg font-bold text-amber-300 tabular-nums">{liveMinutes(r, fetchedAt, nowSec.getTime()) <= 0 ? "Due" : `${liveMinutes(r, fetchedAt, nowSec.getTime())} min`}</span>
                          <span className="text-lg tabular-nums text-sub">{r.at}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
