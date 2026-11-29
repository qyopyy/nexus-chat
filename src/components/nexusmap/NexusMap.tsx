"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bookmark, BookmarkCheck, ChevronLeft, Copy, ExternalLink, Layers, LocateFixed, Search, X } from "lucide-react";
import { loadLeaflet, newWumpMap, pinIcon, WUMP_HD, WUMP_STYLE_LABEL, type LeafletNS, type LMap, type WumpMapStyle } from "@/lib/geo";
import type { WumpPoi, WumpRoute, WumpSearchResult } from "@/lib/wumpApi";
import { addPlace, fmtDistance, fmtDuration, loadPlaces, otherMaps, parsePlaceParams, placeId, placeLink, removePlace, savePlaces, type SavedPlace } from "@/lib/nexusMap";
import { cn } from "@/lib/utils";

type Place = { name: string; address: string | null; lat: number; lng: number };
type Removable = { remove: () => void };
const STYLES: WumpMapStyle[] = ["streets", "dark", "satellite", "hybrid", "outdoors"];
const CATS = [
  ["coffee", "☕ Coffee"],
  ["food", "🍔 Food"],
  ["bars", "🍸 Bars"],
  ["parks", "🌳 Parks"],
  ["transit", "🚉 Transit"],
  ["shops", "🛒 Shops"],
  ["music", "🎵 Music"],
] as const;
const MODES: [WumpRoute["mode"], string][] = [
  ["walk", "🚶 Walk"],
  ["bike", "🚲 Bike"],
  ["drive", "🚗 Drive"],
];

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
  return j;
}

/** Nexus Map: OpenStreetMap-based search, nearby places, walking / bike / driving directions, saved places and share links. */
export default function NexusMap({ className, onBack }: { className?: string; onBack?: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const L = useRef<LeafletNS | null>(null);
  const map = useRef<LMap | null>(null);
  const styler = useRef<((s: WumpMapStyle) => void) | null>(null);
  const meMarker = useRef<Removable | null>(null);
  const selMarker = useRef<Removable | null>(null);
  const poiMarkers = useRef<Removable[]>([]);
  const routeLine = useRef<Removable | null>(null);
  const meRef = useRef<[number, number] | null>(null);
  const selRef = useRef<Place | null>(null);
  const [ready, setReady] = useState(false);
  const [style, setStyle] = useState<WumpMapStyle>("streets");
  const [styleOpen, setStyleOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<WumpSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [sel, setSel] = useState<Place | null>(null);
  const [mode, setMode] = useState<WumpRoute["mode"]>("walk");
  const [route, setRoute] = useState<WumpRoute | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [steps, setSteps] = useState(false);
  const [cat, setCat] = useState<string | null>(null);
  const [pois, setPois] = useState<WumpPoi[]>([]);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  selRef.current = sel;

  const say = (t: string) => {
    setNote(t);
    window.setTimeout(() => setNote((n) => (n === t ? null : n)), 3500);
  };

  // ---- map setup
  useEffect(() => {
    setSaved(loadPlaces());
    let dead = false;
    let removeMap: (() => void) | null = null;
    void loadLeaflet()
      .then((Lf) => {
        if (dead || !el.current) return;
        L.current = Lf;
        const { map: m, setStyle: ss } = newWumpMap(Lf, el.current, [47.4979, 19.0402], 13, "streets");
        map.current = m;
        styler.current = ss;
        removeMap = () => m.remove();
        m.on("click", (e) => void pick(e.latlng.lat, e.latlng.lng));
        window.setTimeout(() => m.invalidateSize(), 250);
        setReady(true);
        const shared = parsePlaceParams(window.location.search);
        if (shared) {
          void pick(shared.lat, shared.lng, shared.name || undefined);
        } else {
          locate(true);
        }
      })
      .catch((e: Error) => say(e.message));
    return () => {
      dead = true;
      removeMap?.();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearRoute = () => {
    routeLine.current?.remove();
    routeLine.current = null;
    setRoute(null);
    setSteps(false);
  };

  const showPin = (p: Place) => {
    const Lf = L.current;
    const m = map.current;
    if (!Lf || !m) return;
    selMarker.current?.remove();
    selMarker.current = Lf.marker([p.lat, p.lng], { icon: pinIcon(Lf, "#ef4444"), zIndexOffset: 900 }).addTo(m);
  };

  /** Drop a pin (tap, search result, shared link) and look up what is there. */
  const pick = useCallback(async (lat: number, lng: number, name?: string, address?: string | null, fly = true) => {
    clearRoute();
    const base: Place = { name: name || "Dropped pin", address: address ?? null, lat, lng };
    setSel(base);
    setResults([]);
    setQ("");
    showPin(base);
    if (fly) map.current?.flyTo?.([lat, lng], Math.max(map.current.getZoom?.() ?? 0, 16), { duration: 0.6 });
    if (!name) {
      try {
        const g = await getJson<{ name: string | null; display: string | null }>(`/api/wump/geocode?lat=${lat}&lng=${lng}`);
        if (selRef.current && selRef.current.lat === lat && selRef.current.lng === lng) setSel({ ...base, name: g.name || base.name, address: g.display });
      } catch {
        /* the pin is still useful without a name */
      }
    }
  }, []);

  // ---- search
  useEffect(() => {
    const v = q.trim();
    if (v.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const t = window.setTimeout(async () => {
      const c = map.current?.getCenter?.();
      const near = c ? `&near=${c.lat.toFixed(3)},${c.lng.toFixed(3)}` : "";
      try {
        const j = await getJson<{ results: WumpSearchResult[] }>(`/api/wump/search?q=${encodeURIComponent(v)}${near}`);
        setResults(j.results ?? []);
      } catch (e) {
        setResults([]);
        say(e instanceof Error ? e.message : "Search is busy");
      }
      setSearching(false);
    }, 350);
    return () => window.clearTimeout(t);
  }, [q]);

  // ---- my location
  const locate = (quiet = false) => {
    if (!navigator.geolocation) return quiet || say("This device can't share its location.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const me: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        meRef.current = me;
        const Lf = L.current;
        const m = map.current;
        if (!Lf || !m) return;
        meMarker.current?.remove();
        meMarker.current = Lf.marker(me, { icon: pinIcon(Lf, "#2563eb", "•"), zIndexOffset: 800 }).addTo(m);
        if (!selRef.current) m.flyTo?.(me, 15, { duration: 0.6 });
        else if (!quiet) m.flyTo?.(me, 15, { duration: 0.6 });
      },
      () => quiet || say("Allow location access to see where you are."),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };

  // ---- nearby places
  useEffect(() => {
    poiMarkers.current.forEach((m) => m.remove());
    poiMarkers.current = [];
    setPois([]);
    if (!cat || !ready) return;
    const c = map.current?.getCenter?.();
    const at = c ? `${c.lat.toFixed(5)},${c.lng.toFixed(5)}` : meRef.current ? meRef.current.join(",") : null;
    if (!at) return;
    let dead = false;
    void getJson<{ places: WumpPoi[] }>(`/api/wump/nearby?at=${at}&cat=${cat}`)
      .then((j) => {
        if (dead) return;
        setPois(j.places ?? []);
        const Lf = L.current;
        const m = map.current;
        if (!Lf || !m) return;
        poiMarkers.current = (j.places ?? []).map((p) => {
          const mk = Lf.marker([p.lat, p.lng], { icon: pinIcon(Lf, "#0ea5e9"), title: p.name }).addTo(m);
          mk.on("click", () => void pick(p.lat, p.lng, p.name, p.address, false));
          return mk;
        });
        if (!(j.places ?? []).length) say("Nothing found around the map centre. Move the map and try again.");
      })
      .catch((e: Error) => !dead && say(e.message));
    return () => {
      dead = true;
    };
  }, [cat, ready, pick]);

  // ---- directions
  const directions = async (m: WumpRoute["mode"]) => {
    const to = selRef.current;
    const from = meRef.current;
    setMode(m);
    if (!to) return;
    if (!from) {
      locate();
      return say("Finding where you are first. Tap a mode again in a moment.");
    }
    setRouteBusy(true);
    clearRoute();
    try {
      const r = await getJson<WumpRoute>(`/api/wump/route?from=${from.join(",")}&to=${to.lat},${to.lng}&mode=${m}`);
      setRoute(r);
      const Lf = L.current;
      const mp = map.current;
      if (Lf && mp && r.coords.length > 1) {
        routeLine.current = Lf.polyline(r.coords, { color: "#2563eb", weight: 6, opacity: 0.85 }).addTo(mp);
        mp.fitBounds([from, [to.lat, to.lng], ...r.coords.filter((_, i) => i % 20 === 0)], { padding: [60, 60] });
      }
    } catch (e) {
      say(e instanceof Error ? e.message : "No route found");
    }
    setRouteBusy(false);
  };

  const isSaved = sel ? saved.some((s) => s.id === placeId(sel.lat, sel.lng)) : false;
  const toggleSave = () => {
    if (!sel) return;
    const next = isSaved ? removePlace(saved, placeId(sel.lat, sel.lng)) : addPlace(saved, sel);
    setSaved(next);
    savePlaces(next);
    say(isSaved ? "Removed from saved places" : "Saved");
  };
  const copyLink = async () => {
    if (!sel) return;
    const url = placeLink(window.location.origin, { lat: sel.lat, lng: sel.lng, name: sel.name });
    try {
      if (navigator.share) await navigator.share({ title: sel.name, url });
      else {
        await navigator.clipboard.writeText(url);
        say("Link copied");
      }
    } catch {
      /* cancelled */
    }
  };
  const closeSel = () => {
    setSel(null);
    clearRoute();
    selMarker.current?.remove();
    selMarker.current = null;
  };

  const links = sel ? otherMaps(sel.lat, sel.lng, sel.name) : null;

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-[#e5e7eb] text-slate-900", className)}>
      <div ref={el} className="absolute inset-0" />
      {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-slate-500">Loading map…</div>}

      {/* search + categories */}
      <div className="absolute inset-x-3 top-3 z-[500]" style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}>
        <div className="flex items-start gap-2">
          {onBack && (
            <button type="button" onClick={onBack} aria-label="Back" className="grid size-12 shrink-0 place-items-center rounded-full bg-white shadow-lg ring-1 ring-black/5 active:scale-95">
              <ChevronLeft className="size-6" />
            </button>
          )}
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search places, addresses, cities"
            enterKeyHint="search"
            className="h-12 w-full rounded-full bg-white pr-10 pl-10 text-base shadow-lg outline-none ring-1 ring-black/5 placeholder:text-slate-400 focus:ring-2 focus:ring-sky-500"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-slate-400 active:bg-slate-100">
              <X className="size-4" />
            </button>
          )}
          {(results.length > 0 || searching) && (
            <ul className="absolute inset-x-0 top-14 max-h-[50dvh] overflow-y-auto overscroll-contain rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
              {searching && results.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">Searching…</li>}
              {results.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => void pick(r.lat, r.lng, r.name, r.address)} className="block w-full px-4 py-2.5 text-left active:bg-slate-100">
                    <span className="block truncate text-sm font-semibold">{r.name}</span>
                    {r.address && <span className="block truncate text-xs text-slate-500">{r.address}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        </div>
        <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {CATS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setCat((c) => (c === id ? null : id))} aria-pressed={cat === id} className={cn("h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold shadow ring-1 ring-black/5 active:scale-95", cat === id ? "bg-sky-600 text-white" : "bg-white")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* map buttons */}
      <div className={cn("absolute right-3 z-[500] flex flex-col gap-2", sel ? "bottom-[17.5rem]" : "bottom-6")} style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <button type="button" onClick={() => setSavedOpen(true)} aria-label="Saved places" className="relative grid size-12 place-items-center rounded-full bg-white shadow-lg ring-1 ring-black/5 active:scale-95">
          <Bookmark className="size-5" />
          {saved.length > 0 && <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-sky-600 px-1 text-[10px] font-bold text-white">{saved.length}</span>}
        </button>
        <div className="relative">
          <button type="button" onClick={() => setStyleOpen((v) => !v)} aria-label="Map style" className="grid size-12 place-items-center rounded-full bg-white shadow-lg ring-1 ring-black/5 active:scale-95">
            <Layers className="size-5" />
          </button>
          {styleOpen && (
            <div className="absolute right-14 bottom-0 w-36 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
              {STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStyle(s);
                    styler.current?.(s);
                    setStyleOpen(false);
                  }}
                  className={cn("block w-full px-4 py-2.5 text-left text-sm font-semibold active:bg-slate-100", style === s && "bg-sky-50 text-sky-700")}
                >
                  {WUMP_STYLE_LABEL[s]}
                </button>
              ))}
              <div className="border-t border-slate-100 px-4 py-1.5 text-[10px] text-slate-400">{WUMP_HD ? "HD tiles on" : "OpenStreetMap tiles"}</div>
            </div>
          )}
        </div>
        <button type="button" onClick={() => locate()} aria-label="My location" className="grid size-12 place-items-center rounded-full bg-white shadow-lg ring-1 ring-black/5 active:scale-95">
          <LocateFixed className="size-5 text-sky-600" />
        </button>
      </div>

      {note && (
        <div role="status" className="absolute inset-x-6 z-[600] mx-auto w-fit max-w-full rounded-full bg-slate-900/90 px-4 py-2 text-center text-sm text-white shadow-lg" style={{ top: "calc(env(safe-area-inset-top) + 7.5rem)" }}>
          {note}
        </div>
      )}

      {/* selected place */}
      {sel && links && (
        <div className="absolute inset-x-3 bottom-3 z-[500] max-h-[62dvh] overflow-y-auto overscroll-contain rounded-3xl bg-white p-4 shadow-2xl ring-1 ring-black/5" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-bold">{sel.name}</h2>
              {sel.address && <p className="line-clamp-2 text-sm text-slate-500">{sel.address}</p>}
              <p className="text-xs text-slate-400 tabular-nums">
                {sel.lat.toFixed(5)}, {sel.lng.toFixed(5)}
              </p>
            </div>
            <button type="button" onClick={toggleSave} aria-label={isSaved ? "Remove from saved" : "Save place"} aria-pressed={isSaved} className="grid size-10 place-items-center rounded-full bg-slate-100 active:scale-95">
              {isSaved ? <BookmarkCheck className="size-5 text-sky-600" /> : <Bookmark className="size-5" />}
            </button>
            <button type="button" onClick={closeSel} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-slate-100 active:scale-95">
              <X className="size-5" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {MODES.map(([m, label]) => (
              <button key={m} type="button" onClick={() => void directions(m)} disabled={routeBusy} className={cn("h-11 rounded-2xl text-sm font-semibold active:scale-95 disabled:opacity-60", route && mode === m ? "bg-sky-600 text-white" : "bg-slate-100")}>
                {label}
              </button>
            ))}
          </div>
          {routeBusy && <p className="mt-2 text-sm text-slate-500">Finding the way…</p>}
          {route && (
            <div className="mt-2">
              <p className="text-base font-bold">
                {fmtDuration(route.duration)} <span className="font-medium text-slate-500">· {fmtDistance(route.distance)}</span>
              </p>
              <button type="button" onClick={() => setSteps((v) => !v)} className="mt-1 text-sm font-semibold text-sky-700">
                {steps ? "Hide steps" : `Show ${route.steps.length} steps`}
              </button>
              {steps && (
                <ol className="mt-1 space-y-1 text-sm">
                  {route.steps.map((s, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="w-6 shrink-0 text-right text-slate-400">{i + 1}.</span>
                      <span className="flex-1">{s.text}</span>
                      <span className="shrink-0 text-slate-400">{fmtDistance(s.distance)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyLink()} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-slate-100 px-4 text-sm font-semibold active:scale-95">
              <Copy className="size-4" /> Share
            </button>
            {([["Apple Maps", links.apple], ["Google Maps", links.google], ["OSM", links.osm]] as const).map(([label, href]) => (
              <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-slate-100 px-4 text-sm font-semibold active:scale-95">
                <ExternalLink className="size-3.5" /> {label}
              </a>
            ))}
          </div>
        </div>
      )}

      {savedOpen && (
        <div className="absolute inset-0 z-[700] flex flex-col justify-end bg-black/40" onClick={() => setSavedOpen(false)}>
          <div className="max-h-[70dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white pb-6" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.5rem)" }}>
            <div className="sticky top-0 flex items-center justify-between bg-white px-4 py-3">
              <b>Saved places</b>
              <button type="button" onClick={() => setSavedOpen(false)} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-slate-100">
                <X className="size-4" />
              </button>
            </div>
            {saved.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Nothing saved yet. Tap a place, then the bookmark.</p>}
            <ul>
              {saved.map((s) => (
                <li key={s.id} className="flex items-center gap-2 px-4 py-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSavedOpen(false);
                      void pick(s.lat, s.lng, s.name, s.address);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-sm font-semibold">{s.name}</span>
                    {s.address && <span className="block truncate text-xs text-slate-500">{s.address}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const n = removePlace(saved, s.id);
                      setSaved(n);
                      savePlaces(n);
                    }}
                    aria-label={`Remove ${s.name}`}
                    className="grid size-9 place-items-center rounded-full text-slate-400 active:bg-slate-100"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
