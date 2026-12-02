"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bike, Bookmark, BookmarkCheck, Car, ChevronLeft, ChevronRight, ExternalLink, Footprints, House, Layers, LocateFixed, Music, Navigation, NotebookPen, Pause, Play, Search, Share2, SkipForward, SlidersHorizontal, X, Zap } from "lucide-react";
import { WUMP_HD, loadLeaflet, newWumpMap, pinIcon, type LeafletNS, type LMap, type WumpMapStyle } from "@/lib/geo";
import type { WumpPoi, WumpRoute, WumpSearchResult } from "@/lib/wumpApi";
import { addPlace, fmtDuration, loadPlaces, otherMaps, parsePlaceParams, placeId, placeLink, removePlace, savePlaces, type SavedPlace } from "@/lib/nexusMap";
import { fmtDist, fmtSpeed, loadPrefs, savePrefs, DEFAULT_PREFS, type MapPrefs, type MapStyleId } from "@/lib/mapPrefs";
import { POWERTRAINS, arrivalBattery, dedupeRoutes, fmtCo2, fmtEnergy, fmtPer100, pickRoute, routeEnergy, type EvPrefs, type Powertrain, type RouteBias } from "@/lib/energy";
import { friendSub } from "@/lib/mapFriends";
import { cleanHome, homeHtml, loadHome, saveHome, type Home } from "@/lib/homePlace";
import { loadPetBadge } from "@/lib/petBadge";
import { refreshLink, useSpotifyUser } from "@/lib/spotifyUser";
import { spNext, spPause, spPlay } from "@/lib/spotifyPlayer";
import { useApp } from "@/store/app";
import { autoStyle, mapThemeById, themeVars, tileFilter } from "@/lib/mapThemes";
import { ANNOUNCE_M, DEMO_SPEED, OFF_ROUTE_M, angleDiff, arrivalClock, bearing, buildPath, maneuverKind, pointAt, project, remaining, spoken, stepStarts, upcoming, type LL, type Path, type Upcoming } from "@/lib/navCore";
import { VEHICLES, vehicleBox, vehicleHtml } from "@/lib/navVehicles";
import { useWakeLock } from "@/lib/useWakeLock";
import { cn } from "@/lib/utils";
import ManeuverIcon from "./ManeuverIcon";
import MapSettings from "./MapSettings";
import MapSheet, { sheetStops, type Snap } from "./MapSheet";
import NavHud from "./NavHud";
import CarPrompt from "./CarPrompt";
import SpotifyPanel from "./SpotifyPanel";
import { FriendsLayer } from "./friendsLayer";
import { TransitController, type TransitSel, type TransitStatus } from "./transitLayer";
import TransitPanel from "./TransitPanel";
import JourneyPanel from "./JourneyPanel";
import BudapestGo from "./BudapestGo";
import StopBoard from "./StopBoard";
import { DEFAULT_TRANSIT, loadTransit, saveTransit, type TransitPrefs } from "@/lib/transit/prefs";
import { loadFavs, type Fav } from "@/lib/transit/favs";
import { syncAlerts } from "@/lib/transit/notify";
import { KIND_INFO, MODE_EMOJI, isKind, type LineKind } from "@/lib/transit/types";
import { useT } from "@/lib/i18n/store";
import { useMapFriends } from "./useMapFriends";
import { act, useSpotifyNow } from "./spotifyNow";
import MapDesk from "./MapDesk";
import { disambiguate } from "@/lib/mapStudio";

type Place = { name: string; address: string | null; lat: number; lng: number };
type Mode = WumpRoute["mode"];
type Mk = { setLatLng: (c: LL) => void; remove: () => void; getElement?: () => HTMLElement | null; setIcon?: (i: unknown) => void; on?: (ev: string, fn: () => void) => void };
type Line = { remove: () => void; setLatLngs?: (c: LL[]) => void };
/** The parts of Leaflet's map the navigation needs beyond the shared typings. */
type MapX = {
  project: (c: LL, z?: number) => { x: number; y: number };
  unproject: (p: [number, number], z?: number) => { lat: number; lng: number };
  panBy: (o: [number, number], opt?: Record<string, unknown>) => void;
  setView: (c: LL, z: number, o?: Record<string, unknown>) => void;
  flyTo: (c: LL, z?: number, o?: Record<string, unknown>) => void;
  getZoom: () => number;
  getCenter: () => { lat: number; lng: number };
  getSize: () => { x: number; y: number };
  fitBounds: (b: LL[], o?: Record<string, unknown>) => void;
  invalidateSize: (o?: unknown) => void;
  dragging?: { enable: () => void; disable: () => void };
  touchZoom?: { enable: () => void; disable: () => void };
  doubleClickZoom?: { enable: () => void; disable: () => void };
  scrollWheelZoom?: { enable: () => void; disable: () => void };
};

const CATS = [
  ["coffee", "☕", "Coffee", "#a16207"],
  ["food", "🍔", "Food", "#ea580c"],
  ["bars", "🍸", "Bars", "#db2777"],
  ["parks", "🌳", "Parks", "#16a34a"],
  ["transit", "🚉", "Transit", "#2563eb"],
  ["shops", "🛒", "Shops", "#9333ea"],
  ["music", "🎵", "Music", "#e11d48"],
  ["charging", "⚡", "Charging", "#16a34a"],
  ["fuel", "⛽", "Fuel", "#f59e0b"],
] as const;
const MODES: { id: Mode; label: string; Icon: typeof Car }[] = [
  { id: "drive", label: "Drive", Icon: Car },
  { id: "walk", label: "Walk", Icon: Footprints },
  { id: "bike", label: "Cycle", Icon: Bike },
];
const NAV_ZOOM: Record<Mode, number> = { drive: 17, bike: 17, walk: 18 };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
  return j;
}

type NavInfo = { next: Upcoming; then: Upcoming | null; eta: string; minutes: string; left: string; speed: number; mapHeading: number };

/** Nexus Map: an Apple-Maps-style map with search, directions and live turn-by-turn navigation (OpenStreetMap data). */
export default function NexusMap({ className, onBack, onSignIn, goLine }: { className?: string; onBack?: () => void; onSignIn?: () => void; goLine?: { a: { lat: number; lng: number }; b: { lat: number; lng: number } } | null }) {
  const root = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const L = useRef<LeafletNS | null>(null);
  const map = useRef<LMap | null>(null);
  const styler = useRef<((s: WumpMapStyle) => void) | null>(null);
  const meMarker = useRef<Mk | null>(null);
  const vehMarker = useRef<Mk | null>(null);
  const selMarker = useRef<Mk | null>(null);
  const poiMarkers = useRef<Mk[]>([]);
  const homeMarker = useRef<Mk | null>(null);
  const friendLayer = useRef<FriendsLayer | null>(null);
  const transitLayer = useRef<TransitController | null>(null);
  const lines = useRef<{ casing: Line; line: Line; done: Line | null } | null>(null);
  const meRef = useRef<LL | null>(null);
  const selRef = useRef<Place | null>(null);

  const [prefs, setPrefsState] = useState<MapPrefs>(DEFAULT_PREFS);
  const [ready, setReady] = useState(false);
  const [host, setHost] = useState({ w: 390, h: 760 });
  const [q, setQ] = useState("");
  const [results, setResults] = useState<WumpSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [sel, setSel] = useState<Place | null>(null);
  const [mode, setMode] = useState<Mode>("drive");
  const [routes, setRoutes] = useState<Partial<Record<Mode, WumpRoute>>>({});
  const [routeBusy, setRouteBusy] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [cat, setCat] = useState<string | null>(null);
  const [pois, setPois] = useState<WumpPoi[]>([]);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deskOn, setDeskOn] = useState(false);
  const [deskAt, setDeskAt] = useState<{ lat: number; lng: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap>(0);
  // navigation
  const [navState, setNavState] = useState<"off" | "on" | "arrived">("off");
  const [follow, setFollow] = useState(true);
  const [demo, setDemo] = useState<number | null>(null);
  const [rerouting, setRerouting] = useState(false);
  const [info, setInfo] = useState<NavInfo | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  const [petTick, setPetTick] = useState(0);
  const [spotifyOpen, setSpotifyOpen] = useState(false);
  const t = useT();
  const [transit, setTransit] = useState<TransitPrefs>(DEFAULT_TRANSIT);
  const [transitOpen, setTransitOpen] = useState(false);
  const [bgoOpen, setBgoOpen] = useState(false);
  const [transitSel, setTransitSel] = useState<TransitSel | null>(null);
  const [journey, setJourney] = useState<{ from?: string } | null>(null);
  const [transitDraft, setTransitDraft] = useState<{ kind: LineKind; ref: string; stop: string } | null>(null);
  const [transitStatus, setTransitStatus] = useState<TransitStatus>({ timetable: false, realtime: false, error: null, built: null, trains: 0, stops: 0, zoomHint: false });
  const [tFavs, setTFavs] = useState<Fav[]>([]);
  const [carPrompt, setCarPrompt] = useState(false);
  const [cands, setCands] = useState<WumpRoute[]>([]);
  const [candIdx, setCandIdx] = useState(0);
  const [via, setVia] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [stops, setStops] = useState<WumpPoi[] | null>(null);
  const [stopsBusy, setStopsBusy] = useState(false);
  const carWait = useRef<(() => void) | null>(null);
  const carSkipped = useRef(false);
  const viaRef = useRef(via);
  viaRef.current = via;
  const signedIn = useApp((s) => !!s.userId);
  const spConnected = useSpotifyUser((s) => s.connected);
  selRef.current = sel;

  const theme = mapThemeById(prefs.theme);
  const style: WumpMapStyle = prefs.style ?? autoStyle(theme);
  const vars = useMemo(() => themeVars(theme), [theme]);
  const route = routes[mode] ?? null;
  const navOn = navState === "on";
  const units = prefs.units;

  const navStateRef = useRef(navState);
  navStateRef.current = navState;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const followRef = useRef(follow);
  followRef.current = follow;
  const hostRef = useRef(host);
  hostRef.current = host;
  const themeRef = useRef(vars);
  themeRef.current = vars;

  const setPrefs = (p: Partial<MapPrefs>) =>
    setPrefsState((cur) => {
      const next = { ...cur, ...p };
      savePrefs(next);
      return next;
    });

  const say = (t: string) => {
    setNote(t);
    window.setTimeout(() => setNote((n) => (n === t ? null : n)), 3500);
  };
  const mapx = () => map.current as unknown as MapX | null;

  // ---- size of the map area (the sheet and the rotated map both depend on it)
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    const measure = () => setHost({ w: r.clientWidth || 390, h: r.clientHeight || 760 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    return () => ro.disconnect();
  }, []);

  // ---- engine state (kept out of React so 60 fps animation doesn't re-render)
  const eng = useRef({
    path: null as Path | null,
    starts: [] as number[],
    route: null as WumpRoute | null,
    dist: 0,
    seg: 0,
    cur: [0, 0] as LL,
    from: [0, 0] as LL,
    to: [0, 0] as LL,
    t0: 0,
    dur: 0,
    vh: 0, // vehicle heading, unwrapped degrees
    mh: 0, // map heading, unwrapped degrees
    th: 0, // target heading
    last: null as { p: LL; t: number } | null,
    speed: 0,
    offCount: 0,
    lastReroute: 0,
    said: new Set<string>(),
    rerouting: false,
    raf: 0,
    watch: -1,
    simTimer: 0,
    simDist: 0,
    simMul: 1,
    infoAt: 0,
  });

  // ---- map setup
  useEffect(() => {
    setSaved(loadPlaces());
    const p = loadPrefs();
    setPrefsState(p);
    let dead = false;
    let removeMap: (() => void) | null = null;
    void loadLeaflet()
      .then((Lf) => {
        if (dead || !el.current) return;
        L.current = Lf;
        const st: WumpMapStyle = p.style ?? autoStyle(mapThemeById(p.theme));
        const { map: m, setStyle: ss } = newWumpMap(Lf, el.current, [47.4979, 19.0402], 13, st);
        map.current = m;
        styler.current = ss;
        removeMap = () => m.remove();
        m.on("click", (e) => {
          if (navStateRef.current === "on") return;
          void pick(e.latlng.lat, e.latlng.lng);
        });
        window.setTimeout(() => m.invalidateSize(), 250);
        setReady(true);
        const shared = parsePlaceParams(window.location.search);
        if (shared) void pick(shared.lat, shared.lng, shared.name || undefined);
        else locate(true);
      })
      .catch((e: Error) => say(e.message));
    return () => {
      dead = true;
      stopEngine();
      removeMap?.();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // map style follows the theme / the person's choice
  useEffect(() => {
    if (ready) styler.current?.(style);
  }, [ready, style]);

  useWakeLock(navOn);

  // ---- friends nearby (their car, with their name above it)
  const friends = useMapFriends(prefs.friends, prefs.shareLocation);
  useEffect(() => {
    if (!ready || !L.current || !map.current) return;
    const layer = new FriendsLayer(L.current, map.current, (p) => void pick(p.lat, p.lng, p.name, friendSub(p, prefsRef.current.units), false));
    friendLayer.current = layer;
    return () => {
      layer.destroy();
      friendLayer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    friendLayer.current?.set(friends.pins);
  }, [friends.pins, ready]);

  // ---- public transport: stops, stations and live-moving trains, trams, buses and ferries
  useEffect(() => {
    setTransit(loadTransit());
    setTFavs(loadFavs());
  }, []);
  const transitModes = transit.modes.join(",");
  useEffect(() => {
    if (!ready || !L.current || !map.current || !transit.on) {
      setTransitSel(null);
      return;
    }
    const ctl = new TransitController(L.current, map.current, transit.modes, { onPick: (x) => setTransitSel(x), onStatus: setTransitStatus });
    transitLayer.current = ctl;
    ctl.start();
    return () => {
      ctl.destroy();
      transitLayer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, transit.on]);
  useEffect(() => {
    transitLayer.current?.setModes(transitModes ? (transitModes.split(",") as TransitPrefs["modes"]) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transitModes]);
  useEffect(() => {
    transitLayer.current?.select(transitSel?.kind === "train" ? transitSel.train.id : null);
  }, [transitSel]);
  // favourite-line alerts: refresh what is scheduled when the map opens and every 30 minutes while it stays open
  useEffect(() => {
    if (!tFavs.length) return;
    void syncAlerts(tFavs);
    const id = window.setInterval(() => void syncAlerts(tFavs), 30 * 60_000);
    return () => window.clearInterval(id);
  }, [tFavs]);
  const setTransitPrefs = (p: TransitPrefs) => {
    setTransit(p);
    saveTransit(p);
  };
  const openTransitFor = (kind: string, ref: string, stop: string) => {
    setTransitDraft({ kind: isKind(kind) ? kind : "bus-day", ref, stop });
    setTransitOpen(true);
  };

  // while friends are on we keep a light location watch (navigation has its own, more exact one)
  useEffect(() => {
    if (!ready || navOn || !signedIn || !(prefs.friends || prefs.shareLocation) || typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        placeMe([pos.coords.latitude, pos.coords.longitude]);
        friends.reportFix({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null, heading: Number.isFinite(pos.coords.heading as number) ? pos.coords.heading : null, speed: Number.isFinite(pos.coords.speed as number) ? pos.coords.speed : null });
      },
      () => undefined,
      { enableHighAccuracy: false, maximumAge: 15_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, navOn, signedIn, prefs.friends, prefs.shareLocation]);

  // ---- my house (and my pet sitting there)
  useEffect(() => {
    setHome(loadHome());
    const h = () => setHome(loadHome());
    const pt = () => setPetTick((n) => n + 1);
    window.addEventListener("nx-home", h);
    window.addEventListener("nx-pet", pt);
    return () => {
      window.removeEventListener("nx-home", h);
      window.removeEventListener("nx-pet", pt);
    };
  }, []);
  useEffect(() => {
    homeMarker.current?.remove();
    homeMarker.current = null;
    const Lf = L.current;
    const m = map.current;
    if (!ready || !home || !Lf || !m) return;
    const badge = loadPetBadge();
    const icon = Lf.divIcon({ className: "", iconSize: [44, 44], iconAnchor: [22, 38], html: homeHtml(badge?.emoji) });
    const mk = Lf.marker([home.lat, home.lng], { icon, zIndexOffset: 300, keyboard: false }).addTo(m) as unknown as Mk;
    mk.on?.("click", () => void pick(home.lat, home.lng, home.name, badge ? `${badge.name} is waiting here` : "My house", false));
    homeMarker.current = mk;
    return () => {
      mk.remove();
      if (homeMarker.current === mk) homeMarker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home, ready, petTick]);

  // ---- Spotify: know when it is linked and what is playing (cheap; only while connected)
  useEffect(() => {
    if (signedIn) void refreshLink();
  }, [signedIn]);
  const sp = useSpotifyNow(false, spConnected && !spotifyOpen);

  // ---- helpers around the map
  const puck = (Lf: LeafletNS) =>
    Lf.divIcon({
      className: "",
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `<div style="position:relative;width:22px;height:22px"><span style="position:absolute;inset:-11px;border-radius:50%;background:rgba(59,130,246,.28);animation:nxpulse 2s ease-out infinite"></span><span style="position:absolute;inset:0;border-radius:50%;background:#3b82f6;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)"></span></div>`,
    });

  const placeMe = (me: LL) => {
    const Lf = L.current;
    const m = map.current;
    if (!Lf || !m) return;
    meRef.current = me;
    if (meMarker.current) meMarker.current.setLatLng(me);
    else meMarker.current = Lf.marker(me, { icon: puck(Lf), zIndexOffset: 800, interactive: false }).addTo(m) as unknown as Mk;
  };

  /** Move the map so a point sits in the visible part above the sheet. */
  const focusOn = (p: LL, zoom: number, snapTo: Snap = 1) => {
    const m = mapx();
    if (!m) return;
    const stops = sheetStops(hostRef.current.h);
    const shift = snapTo === 0 ? 0 : stops[snapTo] / 2;
    const px = m.project(p, zoom);
    const c = m.unproject([px.x, px.y + shift], zoom);
    m.flyTo([c.lat, c.lng], zoom, { duration: 0.6 });
  };

  const showPin = (p: Place) => {
    const Lf = L.current;
    const m = map.current;
    if (!Lf || !m) return;
    selMarker.current?.remove();
    selMarker.current = Lf.marker([p.lat, p.lng], { icon: pinIcon(Lf, "#ef4444"), zIndexOffset: 900 }).addTo(m) as unknown as Mk;
  };

  const clearLines = () => {
    if (!lines.current) return;
    lines.current.casing.remove();
    lines.current.line.remove();
    lines.current.done?.remove();
    lines.current = null;
  };
  const clearRoute = () => {
    clearLines();
    setRoutes({});
    setCands([]);
    setCandIdx(0);
    setVia(null);
    setStops(null);
    setStopsBusy(false);
    setStepsOpen(false);
  };

  /** Draw a route like Apple Maps: a dark casing under a bright line (plus a grey trail behind you while driving). */
  const drawRoute = (r: WumpRoute, fit: boolean) => {
    const Lf = L.current;
    const m = map.current;
    if (!Lf || !m || r.coords.length < 2) return;
    clearLines();
    const v = themeRef.current;
    const casing = Lf.polyline(r.coords, { color: v["--m-route-casing"], weight: 12, opacity: 0.95, lineCap: "round", lineJoin: "round" }).addTo(m);
    const line = Lf.polyline(r.coords, { color: v["--m-route"], weight: 7, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(m);
    const done = Lf.polyline([r.coords[0]], { color: "#8892a6", weight: 7, opacity: 0.8, lineCap: "round", lineJoin: "round" }).addTo(m);
    lines.current = { casing, line, done };
    if (fit) {
      const stops = sheetStops(hostRef.current.h);
      const sample = r.coords.filter((_, i) => i % 15 === 0);
      sample.push(r.coords[r.coords.length - 1]);
      (m as unknown as MapX).fitBounds(sample, { paddingTopLeft: [36, 90], paddingBottomRight: [36, stops[1] + 20] });
    }
  };

  // preview line follows the chosen mode
  useEffect(() => {
    if (!ready || navOn || navState === "arrived") return;
    if (route) drawRoute(route, true);
    else if (!goLine) clearLines();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, ready, navOn, vars, goLine]);

  useEffect(() => {
    if (!ready || navOn || !goLine) return;
    const Lf = L.current;
    const m = map.current;
    if (!Lf || !m) return;
    clearLines();
    const coords: LL[] = [[goLine.a.lat, goLine.a.lng], [goLine.b.lat, goLine.b.lng]];
    const casing = Lf.polyline(coords, { color: "#5b4b8a", weight: 10, opacity: 0.45, dashArray: "1 12", lineCap: "round" }).addTo(m);
    const line = Lf.polyline(coords, { color: "#c4b5fd", weight: 5, opacity: 0.95, dashArray: "2 10", lineCap: "round" }).addTo(m);
    lines.current = { casing, line, done: null };
    (m as unknown as { fitBounds?: (ll: LL[], o: object) => void }).fitBounds?.(coords, { paddingTopLeft: [40, 80], paddingBottomRight: [40, 80] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, navOn, goLine]);

  /** Drop a pin (tap, search result, shared link) and look up what is there. */
  const pick = useCallback(async (lat: number, lng: number, name?: string, address?: string | null, fly = true) => {
    clearRoute();
    const base: Place = { name: name || "Dropped pin", address: address ?? null, lat, lng };
    setSel(base);
    setResults([]);
    setQ("");
    setSnap(1);
    showPin(base);
    if (fly) focusOn([lat, lng], Math.max(mapx()?.getZoom() ?? 0, 16));
    if (!name) {
      try {
        const g = await getJson<{ name: string | null; display: string | null }>(`/api/wump/geocode?lat=${lat}&lng=${lng}`);
        if (selRef.current && selRef.current.lat === lat && selRef.current.lng === lng) setSel({ ...base, name: g.name || base.name, address: g.display });
      } catch {
        /* the pin is still useful without a name */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- search
  useEffect(() => {
    const v = q.trim();
    if (v.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = window.setTimeout(async () => {
      const c = mapx()?.getCenter();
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
  const getMe = (): Promise<LL | null> =>
    new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve([pos.coords.latitude, pos.coords.longitude]),
        () => resolve(meRef.current),
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
      );
    });
  const locate = (quiet = false) => {
    if (!navigator.geolocation) return quiet || say("This device can't share its location.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const me: LL = [pos.coords.latitude, pos.coords.longitude];
        placeMe(me);
        if (!selRef.current || !quiet) mapx()?.flyTo(me, 15, { duration: 0.6 });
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
    const c = mapx()?.getCenter();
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
          const mk = Lf.marker([p.lat, p.lng], { icon: pinIcon(Lf, "#0ea5e9"), title: p.name }).addTo(m) as unknown as Mk;
          mk.on?.("click", () => void pick(p.lat, p.lng, p.name, p.address, false));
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
  const fetchRoute = (from: LL, to: Place, m: Mode, alts = false, stop: { lat: number; lng: number } | null = null) =>
    getJson<WumpRoute>(`/api/wump/route?from=${from.join(",")}&to=${to.lat},${to.lng}&mode=${m}${alts ? "&alts=1" : ""}${stop ? `&via=${stop.lat},${stop.lng}` : ""}`);

  /** Car routes: ask for alternatives, then pick the one that suits the car (fuel or battery) and the person's route choice. */
  const loadDrive = async (from: LL, to: Place, stop: { lat: number; lng: number } | null = viaRef.current): Promise<WumpRoute> => {
    const pt = prefsRef.current.powertrain;
    const r = await fetchRoute(from, to, "drive", !!pt && !stop, stop);
    const all = dedupeRoutes([{ ...r, alts: undefined } as WumpRoute, ...(r.alts ?? []).map((a): WumpRoute => ({ mode: "drive", provider: r.provider, ...a }))]);
    const idx = pt ? pickRoute(all, pt, prefsRef.current.routeBias) : 0;
    setCands(all.length > 1 ? all : []);
    setCandIdx(Math.max(0, idx));
    return all[Math.max(0, idx)];
  };

  /** First car route: ask what the person drives (once; they can change it in settings). */
  const ensureCar = () =>
    new Promise<void>((resolve) => {
      if (prefsRef.current.powertrain || carSkipped.current) return resolve();
      carWait.current = resolve;
      setCarPrompt(true);
    });
  const closeCarPrompt = (v?: { powertrain: Powertrain; ev: EvPrefs; routeBias: RouteBias }) => {
    if (v) {
      prefsRef.current = { ...prefsRef.current, ...v };
      setPrefs(v);
    } else carSkipped.current = true;
    setCarPrompt(false);
    const waiting = carWait.current;
    carWait.current = null;
    if (waiting) waiting();
    else if (v && selRef.current && modeRef.current === "drive") void startDirections("drive"); // opened from the route card: reload with the car in mind
  };

  const startDirections = async (first: Mode = mode) => {
    const to = selRef.current;
    if (!to) return;
    setMode(first);
    setSnap(1);
    if (first === "drive") await ensureCar();
    setRouteBusy(true);
    const from = meRef.current ?? (await getMe());
    if (!from) {
      setRouteBusy(false);
      return say("Allow location access so Nexus Map can start from where you are.");
    }
    placeMe(from);
    try {
      const r = first === "drive" ? await loadDrive(from, to) : await fetchRoute(from, to, first);
      setRoutes({ [first]: r });
      setRouteBusy(false);
      // the other modes load quietly so their times show on the tabs
      for (const m of MODES.map((x) => x.id).filter((x) => x !== first)) {
        try {
          const same = () => selRef.current === to || (selRef.current && selRef.current.lat === to.lat && selRef.current.lng === to.lng);
          const o = m === "drive" ? (prefsRef.current.powertrain ? await loadDrive(from, to) : await fetchRoute(from, to, "drive")) : await fetchRoute(from, to, m);
          if (same()) setRoutes((cur) => ({ ...cur, [m]: o }));
        } catch {
          /* optional */
        }
      }
    } catch (e) {
      setRouteBusy(false);
      say(e instanceof Error ? e.message : "No route found");
    }
  };
  const chooseMode = (m: Mode) => {
    setMode(m);
    if (m === "drive" && !prefsRef.current.powertrain && !carSkipped.current) return void startDirections("drive");
    if (!routes[m]) void startDirections(m);
  };

  const chooseCand = (i: number) => {
    const c = cands[i];
    if (!c) return;
    setCandIdx(i);
    setRoutes((cur) => ({ ...cur, drive: c }));
  };
  // changing the car or the route choice in settings re-picks among the routes already loaded
  useEffect(() => {
    const pt = prefs.powertrain;
    if (!pt || cands.length < 2 || navOn) return;
    const i = pickRoute(cands, pt, prefs.routeBias);
    if (i >= 0 && i !== candIdx) chooseCand(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.powertrain, prefs.routeBias]);

  /** Chargers (electric) or fuel stations near the point of the trip where you'd want them. */
  const findStops = async () => {
    const pt = prefs.powertrain;
    const r = routes.drive;
    if (!pt || !r || r.coords.length < 2) return;
    setStopsBusy(true);
    try {
      const path = buildPath(r.coords);
      const en = routeEnergy(r, pt);
      const bat = pt === "electric" ? arrivalBattery(en, prefs.ev) : null;
      const wantM = bat && !bat.ok ? Math.min(bat.usableKm * 850, path.total * 0.9) : path.total / 2;
      const at = pointAt(path, Math.max(400, wantM)).point;
      const j = await getJson<{ places: WumpPoi[] }>(`/api/wump/nearby?at=${at[0].toFixed(5)},${at[1].toFixed(5)}&cat=${pt === "electric" ? "charging" : "fuel"}&r=6000`);
      setStops((j.places ?? []).slice(0, 8));
      if (!(j.places ?? []).length) say("None found near that part of the route.");
    } catch (e) {
      say(e instanceof Error ? e.message : "Search is busy");
    }
    setStopsBusy(false);
  };
  const setStop = async (p: { name: string; lat: number; lng: number } | null) => {
    const to = selRef.current;
    const from = meRef.current;
    if (!to || !from) return;
    viaRef.current = p;
    setVia(p);
    setStops(null);
    setRouteBusy(true);
    try {
      const r = await loadDrive(from, to, p);
      setRoutes((cur) => ({ ...cur, drive: r }));
    } catch (e) {
      say(e instanceof Error ? e.message : "No route found");
    }
    setRouteBusy(false);
  };

  // ============================================================ navigation engine
  const speak = (text: string) => {
    if (!prefsRef.current.voice || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = navigator.language || "en-US";
      u.rate = 1.03;
      window.speechSynthesis.speak(u);
    } catch {
      /* no voice on this device */
    }
  };

  const vehIcon = () => {
    const Lf = L.current!;
    const v = prefsRef.current.vehicle;
    const [w, h] = vehicleBox(v.id);
    return Lf.divIcon({ className: "", iconSize: [w, h], iconAnchor: [w / 2, h / 2], html: vehicleHtml(v.id, v.color) });
  };
  const vehEl = () => {
    const e = vehMarker.current?.getElement?.()?.querySelector<HTMLElement>(".nx-veh") ?? null;
    if (e) e.style.transition = "none";
    return e;
  };

  // put the chosen vehicle on the map (and swap it live when the person picks another)
  useEffect(() => {
    if (navOn && vehMarker.current?.setIcon && L.current) vehMarker.current.setIcon(vehIcon());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.vehicle.id, prefs.vehicle.color]);

  const stopEngine = () => {
    const e = eng.current;
    if (e.raf) cancelAnimationFrame(e.raf);
    e.raf = 0;
    if (e.watch >= 0) navigator.geolocation?.clearWatch(e.watch);
    e.watch = -1;
    if (e.simTimer) window.clearInterval(e.simTimer);
    e.simTimer = 0;
  };

  const redrawTrail = (seg: number, point: LL) => {
    const e = eng.current;
    const l = lines.current;
    const r = e.route;
    if (!l || !r) return;
    l.line.setLatLngs?.([point, ...r.coords.slice(seg + 1)]);
    l.done?.setLatLngs?.([...r.coords.slice(0, seg + 1), point]);
  };

  const reroute = async (from: LL) => {
    const e = eng.current;
    const to = selRef.current;
    if (!to || e.rerouting) return;
    e.rerouting = true;
    e.lastReroute = performance.now();
    setRerouting(true);
    speak("Rerouting");
    try {
      const r = await fetchRoute(from, to, modeRef.current);
      if (navStateRef.current !== "on") return;
      setCands([]);
      e.route = r;
      e.path = buildPath(r.coords);
      e.starts = stepStarts(r.steps, e.path.total);
      e.dist = 0;
      e.seg = 0;
      e.offCount = 0;
      e.said = new Set();
      drawRoute(r, false);
      setRoutes((cur) => ({ ...cur, [modeRef.current]: r }));
    } catch {
      say("Couldn't find a new route. Keep going and I'll try again.");
    } finally {
      e.rerouting = false;
      setRerouting(false);
    }
  };

  const arrive = () => {
    stopEngine();
    speak("You have arrived");
    vehMarker.current?.remove();
    vehMarker.current = null;
    placeMe(eng.current.cur);
    setDemo(null);
    setNavState("arrived");
    setFollow(false);
  };

  /** One position update (real GPS or the demo drive). */
  const onFix = (lat: number, lng: number, speedMps: number | null) => {
    const e = eng.current;
    const path = e.path;
    const r = e.route;
    if (!path || !r || navStateRef.current !== "on") return;
    const now = performance.now();
    const m = modeRef.current;
    const raw: LL = [lat, lng];
    friends.reportFix({ lat, lng, accuracy: null, heading: e.simTimer ? null : e.th, speed: speedMps });
    const pr = project(path, raw, e.seg);
    e.seg = pr.seg;

    // speed: from the device, else from how far we moved
    let sp = speedMps ?? 0;
    if (speedMps === null && e.last) {
      const dt = (now - e.last.t) / 1000;
      if (dt > 0.2) sp = Math.hypot((raw[0] - e.last.p[0]) * 110_540, (raw[1] - e.last.p[1]) * 111_320 * Math.cos((raw[0] * Math.PI) / 180)) / dt;
    }
    e.speed = e.speed * 0.5 + sp * 0.5;
    const moved = e.last ? Math.hypot((raw[0] - e.last.p[0]) * 110_540, (raw[1] - e.last.p[1]) * 111_320 * Math.cos((raw[0] * Math.PI) / 180)) : 99;
    const prevRaw = e.last?.p ?? null;
    e.last = { p: raw, t: now };

    const onRoute = pr.off <= OFF_ROUTE_M[m] * 0.7;
    let target: LL = raw;
    if (onRoute) {
      target = pr.point;
      e.dist = Math.max(e.dist, pr.dist);
      e.th = pointAt(path, e.dist + 10).heading;
      e.offCount = 0;
    } else if (prevRaw && moved > 3) {
      e.th = bearing(prevRaw, raw);
    }
    if (pr.off > OFF_ROUTE_M[m]) {
      e.offCount += 1;
      if (e.offCount >= 3 && now - e.lastReroute > 8000 && e.simTimer === 0) void reroute(raw);
    }

    // animate the vehicle from where it is to the new fix
    e.from = e.cur;
    e.to = target;
    e.t0 = now;
    e.dur = e.simTimer ? 280 : 950;

    redrawTrail(pr.seg, pr.point);

    const rem = remaining(r.distance, r.duration, e.dist);
    const u = upcoming(r.steps, e.starts, e.dist, path.total);
    let then: Upcoming | null = null;
    const after = r.steps[u.index + 1];
    if (after && u.index > 0 && r.steps[u.index].distance <= 250 && u.distance <= 400) {
      then = { index: u.index + 1, text: after.text, distance: r.steps[u.index].distance, kind: maneuverKind(after.text), arrive: /arrive/i.test(after.text) };
    }

    // voice
    const marks = ANNOUNCE_M[m] as readonly number[];
    const crossed = marks.filter((t) => u.distance <= t && !e.said.has(`${u.index}:${t}`));
    if (crossed.length && !(u.index === 0 && e.dist < 20)) {
      for (const t of crossed) e.said.add(`${u.index}:${t}`);
      speak(spoken(u.text, u.distance, prefsRef.current.units === "mi"));
    }

    // arrive
    const radius = m === "drive" ? 28 : 14;
    if (rem.meters <= radius || (u.arrive && u.distance <= radius)) {
      arrive();
      return;
    }

    if (now - e.infoAt > 400) {
      e.infoAt = now;
      setInfo({
        next: u,
        then,
        eta: arrivalClock(new Date(), rem.seconds),
        minutes: fmtDuration(rem.seconds),
        left: fmtDist(rem.meters, prefsRef.current.units),
        speed: e.speed,
        mapHeading: e.mh,
      });
    }
  };

  /** Per-frame: slide the vehicle, turn it, turn the map and keep the camera on it. */
  const frame = (now: number) => {
    const e = eng.current;
    const k = e.dur > 0 ? Math.min(1, (now - e.t0) / e.dur) : 1;
    const p: LL = [e.from[0] + (e.to[0] - e.from[0]) * k, e.from[1] + (e.to[1] - e.from[1]) * k];
    e.cur = p;
    vehMarker.current?.setLatLng(p);
    const headingUp = prefsRef.current.headingUp && followRef.current;
    e.vh += angleDiff(e.vh, e.th) * 0.14;
    e.mh += angleDiff(e.mh, headingUp ? e.th : 0) * 0.09;
    const ve = vehEl();
    // the vehicle sits inside the rotating map, so it only needs its own heading
    if (ve) ve.style.transform = `rotate(${e.vh.toFixed(1)}deg)`;
    if (wrap.current) {
      wrap.current.style.transform = headingUp || Math.abs(e.mh) > 0.5 ? `rotate(${(-e.mh).toFixed(2)}deg)` : "";
      wrap.current.style.setProperty("--nx-unrot", `${e.mh.toFixed(2)}deg`); // friends' name labels stay upright
    }
    const m = mapx();
    if (m && followRef.current) {
      const z = m.getZoom();
      const d = hostRef.current.h * 0.2;
      const h = (e.mh * Math.PI) / 180;
      const vp = m.project(p, z);
      const want = [vp.x - -d * Math.sin(h), vp.y - d * Math.cos(h)];
      const c = m.project([m.getCenter().lat, m.getCenter().lng], z);
      const dx = want[0] - c.x;
      const dy = want[1] - c.y;
      if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) m.panBy([dx, dy], { animate: false, noMoveStart: true });
    }
    e.raf = requestAnimationFrame(frame);
  };

  /** Start driving: real GPS, or the demo drive that plays the route back. */
  const beginNav = async (useDemo: boolean) => {
    const r = route;
    const to = sel;
    if (!r || !to || r.coords.length < 2) return;
    const Lf = L.current;
    const m = map.current;
    if (!Lf || !m) return;
    const e = eng.current;
    stopEngine();
    e.route = r;
    e.path = buildPath(r.coords);
    e.starts = stepStarts(r.steps, e.path.total);
    e.dist = 0;
    e.seg = 0;
    e.offCount = 0;
    e.said = new Set();
    e.last = null;
    e.speed = 0;
    e.rerouting = false;
    e.simDist = 0;
    e.simMul = 1;
    const start = useDemo ? r.coords[0] : (meRef.current ?? r.coords[0]);
    e.cur = e.from = e.to = start;
    e.th = e.vh = pointAt(e.path, 12).heading;
    e.mh = prefsRef.current.headingUp ? e.th : 0;
    meMarker.current?.remove();
    meMarker.current = null;
    vehMarker.current?.remove();
    vehMarker.current = Lf.marker(start, { icon: vehIcon(), zIndexOffset: 1000, interactive: false }).addTo(m) as unknown as Mk;
    setInfo({ next: upcoming(r.steps, e.starts, 0, e.path.total), then: null, eta: arrivalClock(new Date(), r.duration), minutes: fmtDuration(r.duration), left: fmtDist(r.distance, prefsRef.current.units), speed: 0, mapHeading: e.mh });
    setDemo(useDemo ? 1 : null);
    setFollow(true);
    setSnap(0);
    setNavState("on");
    const first = r.steps[0]?.text ?? "Follow the route";
    speak(`Starting route to ${to.name}. ${first}`);
  };

  // runs after the map container has been resized for the rotated view
  useEffect(() => {
    if (navState !== "on") return;
    const e = eng.current;
    const m = mapx();
    if (!m || !e.path) return;
    m.invalidateSize({ animate: false });
    m.setView(e.cur, NAV_ZOOM[modeRef.current], { animate: false });
    for (const h of [m.dragging, m.touchZoom, m.doubleClickZoom, m.scrollWheelZoom]) h?.disable();
    drawRoute(e.route!, false);
    e.raf = requestAnimationFrame(frame);
    if (demo !== null) {
      const path = e.path;
      e.simTimer = window.setInterval(() => {
        const sp = DEMO_SPEED[modeRef.current] * e.simMul;
        e.simDist = Math.min(path.total, e.simDist + sp * 0.25);
        const pt = pointAt(path, e.simDist);
        onFix(pt.point[0], pt.point[1], sp);
      }, 250);
    } else if (navigator.geolocation) {
      e.watch = navigator.geolocation.watchPosition(
        (pos) => {
          meRef.current = [pos.coords.latitude, pos.coords.longitude];
          onFix(pos.coords.latitude, pos.coords.longitude, pos.coords.speed ?? null);
        },
        () => say("Lost the GPS signal. Check location access."),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
      );
    }
    return () => stopEngine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navState === "on"]);

  // heading-up: the map container is oversized so rotating it never shows an edge
  const rotSize = navOn && prefs.headingUp && follow ? Math.ceil(Math.hypot(host.w, host.h)) + 60 : null;
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => mapx()?.invalidateSize({ animate: false }), 30);
    return () => window.clearTimeout(t);
  }, [rotSize, ready]);

  // overview vs following
  useEffect(() => {
    const m = mapx();
    if (!m || !navOn) return;
    const hs = [m.dragging, m.touchZoom, m.doubleClickZoom, m.scrollWheelZoom];
    if (follow) {
      for (const h of hs) h?.disable();
    } else {
      for (const h of hs) h?.enable();
      const r = eng.current.route;
      if (r) {
        const rest = r.coords.slice(Math.max(0, eng.current.seg));
        const sample = rest.filter((_, i) => i % 15 === 0);
        sample.push(eng.current.cur, r.coords[r.coords.length - 1]);
        window.setTimeout(() => m.fitBounds(sample, { padding: [60, 140] }), 60);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow]);

  const endNav = () => {
    stopEngine();
    window.speechSynthesis?.cancel?.();
    const m = mapx();
    for (const h of [m?.dragging, m?.touchZoom, m?.doubleClickZoom, m?.scrollWheelZoom]) h?.enable();
    vehMarker.current?.remove();
    vehMarker.current = null;
    placeMe(eng.current.cur);
    if (wrap.current) {
      wrap.current.style.transform = "";
      wrap.current.style.setProperty("--nx-unrot", "0deg");
    }
    setDemo(null);
    setFollow(true);
    setNavState("off");
    setSnap(1);
  };
  const finishArrived = () => {
    if (wrap.current) {
      wrap.current.style.transform = "";
      wrap.current.style.setProperty("--nx-unrot", "0deg");
    }
    setNavState("off");
    setFollow(true);
    closeSel();
  };
  const cycleDemo = () => {
    const e = eng.current;
    e.simMul = e.simMul >= 8 ? 1 : e.simMul * 2;
    setDemo(e.simMul);
  };

  // ============================================================ place actions
  const isSaved = sel ? saved.some((s) => s.id === placeId(sel.lat, sel.lng)) : false;
  const toggleSave = () => {
    if (!sel) return;
    const next = isSaved ? removePlace(saved, placeId(sel.lat, sel.lng)) : addPlace(saved, sel);
    setSaved(next);
    savePlaces(next);
    say(isSaved ? "Removed from saved places" : "Saved");
  };
  const share = async () => {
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
  const isHome = !!(home && sel && Math.abs(home.lat - sel.lat) < 2e-5 && Math.abs(home.lng - sel.lng) < 2e-5);
  const setHomeHere = async () => {
    const me = meRef.current ?? (await getMe());
    if (!me) return say("Allow location access, or tap your house on the map and choose “Set as my house”.");
    saveHome({ lat: me[0], lng: me[1], name: "Home" });
    mapx()?.flyTo(me, 17, { duration: 0.6 });
    say("House saved. Your pet will wait there.");
  };
  const setHomeFromSel = () => {
    if (!sel) return;
    const h = cleanHome({ lat: sel.lat, lng: sel.lng, name: "Home" });
    if (h) saveHome(h);
    say("Saved as my house");
  };
  const cycleStyle = () => {
    const order: (MapStyleId | null)[] = [null, "satellite", "hybrid"];
    const i = order.indexOf(prefs.style === "satellite" || prefs.style === "hybrid" ? prefs.style : null);
    const next = order[(i + 1) % order.length];
    setPrefs({ style: next });
    say(next === "satellite" ? "Satellite" : next === "hybrid" ? "Satellite with labels" : "Standard map");
  };
  function closeSel() {
    setSel(null);
    clearRoute();
    selMarker.current?.remove();
    selMarker.current = null;
    setSnap(0);
  }

  const links = sel ? otherMaps(sel.lat, sel.lng, sel.name) : null;
  const view: "home" | "place" | "route" = sel ? (route || routeBusy ? "route" : "place") : "home";
  const km = (m: number) => fmtDist(m, units);
  const veh = VEHICLES.find((v) => v.id === prefs.vehicle.id) ?? VEHICLES[1];
  const pt = prefs.powertrain;
  const ptInfo = POWERTRAINS.find((p) => p.id === pt) ?? null;
  const en = route && mode === "drive" && pt ? routeEnergy(route, pt) : null;
  const bat = en && pt === "electric" && !via ? arrivalBattery(en, prefs.ev) : null;
  const fastestIdx = cands.reduce((b, c, i) => (c.duration < cands[b].duration ? i : b), 0);
  const effIdx = pt ? cands.reduce((b, c, i) => (routeEnergy(c, pt).amount < routeEnergy(cands[b], pt).amount ? i : b), 0) : -1;
  const saved1 = en && cands.length > 1 && pt && candIdx !== fastestIdx ? routeEnergy(cands[fastestIdx], pt).amount - en.amount : 0;
  const nowTrack = sp.state?.track && spConnected ? sp.state : null;
  const tint = tileFilter(theme, style, WUMP_HD ? "dark" : "light");
  const wrapStyle: React.CSSProperties = rotSize
    ? { left: (host.w - rotSize) / 2, top: (host.h - rotSize) / 2, width: rotSize, height: rotSize, transformOrigin: "50% 50%" }
    : { inset: 0 };
  const glass = "bg-[var(--m-ctrl)] text-[var(--m-txt)] shadow-xl ring-1 ring-white/10 backdrop-blur-xl";

  return (
    <div ref={root} className={cn("nx-map relative h-full w-full overflow-hidden text-[var(--m-txt)]", navOn && "nx-nav", className)} style={{ ...(vars as React.CSSProperties), background: theme.colors.chat }}>
      <style>{`
        .nx-map .leaflet-tile-pane{filter:${tint}}
        .nx-map .leaflet-container{background:${theme.colors.chat};font-family:inherit;outline:none}
        .nx-map .leaflet-control-attribution{background:var(--m-ctrl)!important;color:var(--m-sub)!important;font-size:9px;line-height:1.4;border-radius:8px;padding:1px 6px;backdrop-filter:blur(8px)}
        .nx-map .leaflet-control-attribution a{color:var(--m-accent)!important}
        .nx-map .leaflet-bottom.leaflet-right{top:calc(env(safe-area-inset-top) + 6px);bottom:auto;right:auto;left:50%;transform:translateX(-50%)}
        .nx-map.nx-nav .leaflet-bottom.leaflet-right{top:auto;bottom:calc(env(safe-area-inset-bottom) + 92px);left:auto;right:6px;transform:none}
        .nx-map .leaflet-marker-icon{border:0;background:none}
        @keyframes nxpulse{0%{transform:scale(.55);opacity:.95}100%{transform:scale(1.5);opacity:0}}
      `}</style>

      <div className="absolute inset-0 overflow-hidden">
        <div ref={wrap} className="absolute" style={wrapStyle}>
          <div ref={el} className="absolute inset-0" />
        </div>
      </div>
      {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-[var(--m-sub)]">Loading map…</div>}

      {/* top-left back + right controls (hidden while driving) */}
      {!navOn && (
        <>
          {onBack && (
            <button type="button" onClick={onBack} aria-label="Back" className={cn("absolute left-3 z-[500] grid size-11 place-items-center rounded-full active:scale-95", glass)} style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}>
              <ChevronLeft className="size-6" />
            </button>
          )}
          <div className={cn("absolute right-3 z-[500] flex flex-col overflow-hidden rounded-2xl", glass)} style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}>
            <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Map settings and themes" className="grid size-11 place-items-center active:bg-white/10">
              <SlidersHorizontal className="size-5" />
            </button>
            <span className="mx-2 h-px bg-[var(--m-line)]" />
            <button type="button" onClick={cycleStyle} aria-label="Satellite view" aria-pressed={style === "satellite" || style === "hybrid"} className="grid size-11 place-items-center active:bg-white/10">
              <Layers className={cn("size-5", style === "satellite" || style === "hybrid" ? "text-[var(--m-accent)]" : "")} />
            </button>
            <span className="mx-2 h-px bg-[var(--m-line)]" />
            <button type="button" onClick={() => setTransitOpen(true)} aria-label={t("Transit")} aria-pressed={transit.on} className="grid size-11 place-items-center active:bg-white/10">
              <span className={cn("text-xl leading-none", transit.on ? "" : "opacity-70 grayscale")}>🚆</span>
            </button>
            <span className="mx-2 h-px bg-[var(--m-line)]" />
            <button type="button" onClick={() => setBgoOpen(true)} aria-label={t("Open Budapest GO")} className="grid size-11 place-items-center text-[11px] font-black active:bg-white/10">
              GO
            </button>
            <span className="mx-2 h-px bg-[var(--m-line)]" />
            <button type="button" onClick={() => setSpotifyOpen(true)} aria-label="Spotify" className="grid size-11 place-items-center active:bg-white/10">
              <Music className={cn("size-5", nowTrack?.playing ? "text-[#1db954]" : "")} />
            </button>
            <span className="mx-2 h-px bg-[var(--m-line)]" />
            <button type="button" onClick={() => locate()} aria-label="My location" className="grid size-11 place-items-center active:bg-white/10">
              <LocateFixed className="size-5 text-[var(--m-accent)]" />
            </button>
            <span className="mx-2 h-px bg-[var(--m-line)]" />
            <button
              type="button"
              onClick={() => {
                const me = meRef.current;
                setDeskAt(me ? { lat: me[0], lng: me[1] } : home ? { lat: home.lat, lng: home.lng } : null);
                setDeskOn(true);
              }}
              aria-label="Map desk"
              className="grid size-11 place-items-center active:bg-white/10"
            >
              <NotebookPen className="size-5" />
            </button>
          </div>
        </>
      )}

      {/* driving */}
      {navOn && info && (
        <NavHud
          next={info.next}
          then={info.then}
          distText={km}
          eta={info.eta}
          minutes={info.minutes}
          left={info.left}
          speed={fmtSpeed(info.speed, units)}
          voice={prefs.voice}
          following={follow}
          rerouting={rerouting}
          demo={demo}
          headingUp={prefs.headingUp}
          mapHeading={info.mapHeading}
          onEnd={endNav}
          onVoice={() => {
            if (prefs.voice) window.speechSynthesis?.cancel?.();
            setPrefs({ voice: !prefs.voice });
          }}
          onFollow={() => setFollow((f) => !f)}
          onCompass={() => setPrefs({ headingUp: !prefs.headingUp })}
          onDemoSpeed={cycleDemo}
        />
      )}

      {/* Spotify mini player while driving */}
      {navOn && nowTrack && (
        <div className={cn("absolute right-3 z-[620] flex items-center gap-1 rounded-full p-1.5", glass)} style={{ bottom: "calc(env(safe-area-inset-bottom) + 166px)" }}>
          <button type="button" onClick={() => setSpotifyOpen(true)} aria-label="Open Spotify" className="size-9 overflow-hidden rounded-full bg-[var(--m-card)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {nowTrack.track?.image ? <img src={nowTrack.track.image} alt="" className="size-9 object-cover" /> : <Music className="m-auto size-4" />}
          </button>
          <button type="button" aria-label={nowTrack.playing ? "Pause" : "Play"} onClick={() => void act(() => (nowTrack.playing ? spPause() : spPlay()))} className="grid size-9 place-items-center rounded-full active:bg-white/10">
            {nowTrack.playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4" fill="currentColor" />}
          </button>
          <button type="button" aria-label="Next song" onClick={() => void act(spNext)} className="grid size-9 place-items-center rounded-full active:bg-white/10">
            <SkipForward className="size-4" fill="currentColor" />
          </button>
        </div>
      )}

      {navState === "arrived" && sel && (
        <div className="absolute inset-x-3 z-[640]" style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
          <div className={cn("rounded-[28px] p-5 text-center", glass)}>
            <div className="mx-auto mb-2 grid size-14 place-items-center rounded-full bg-[#34c759] text-white">
              <ManeuverIcon kind="arrive" size={34} />
            </div>
            <h2 className="text-xl font-bold">You have arrived</h2>
            <p className="mt-1 line-clamp-2 text-sm text-[var(--m-sub)]">{sel.name}</p>
            <button type="button" onClick={finishArrived} className="mt-4 h-12 w-full rounded-2xl bg-[var(--m-accent)] text-base font-bold text-[var(--m-on-accent)] active:scale-[.98]">
              Done
            </button>
          </div>
        </div>
      )}

      {note && (
        <div role="status" className="absolute inset-x-6 z-[780] mx-auto w-fit max-w-full rounded-full bg-black/80 px-4 py-2 text-center text-sm text-white shadow-lg backdrop-blur" style={{ top: "calc(env(safe-area-inset-top) + 64px)" }}>
          {note}
        </div>
      )}

      {/* the sheet */}
      {navState !== "arrived" && (
        <MapSheet
          snap={snap}
          onSnap={setSnap}
          hostHeight={host.h}
          hidden={navOn}
          header={
            view === "home" ? (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-[var(--m-faint)]" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onFocus={() => setSnap(2)}
                  placeholder="Search Nexus Map"
                  enterKeyHint="search"
                  className="h-11 w-full rounded-xl bg-[var(--m-field)] pr-10 pl-10 text-[17px] text-[var(--m-txt)] outline-none placeholder:text-[var(--m-faint)] focus:ring-2 focus:ring-[var(--m-accent)]"
                />
                {q && (
                  <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-[var(--m-faint)]">
                    <X className="size-4" />
                  </button>
                )}
              </div>
            ) : (
              sel && (
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[22px] leading-tight font-bold">{sel.name}</h2>
                    {sel.address && <p className="truncate text-sm text-[var(--m-sub)]">{sel.address}</p>}
                  </div>
                  <button type="button" onClick={closeSel} aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
                    <X className="size-4" />
                  </button>
                </div>
              )
            )
          }
        >
          {/* HOME */}
          {view === "home" && (
            <div className="pt-1">
              {q.trim().length >= 2 ? (
                <ul className="divide-y divide-[var(--m-line)]">
                  {searching && results.length === 0 && <li className="py-3 text-sm text-[var(--m-sub)]">Searching…</li>}
                  {!searching && results.length === 0 && <li className="py-3 text-sm text-[var(--m-sub)]">No places found.</li>}
                  {disambiguate(results.map((r) => ({ name: r.name, area: r.address?.split(",")[0]?.trim() || null }))).map((hit, i) => {
                    const r = results[i];
                    return (
                    <li key={r.id}>
                      <button type="button" onClick={() => void pick(r.lat, r.lng, r.name, r.address)} className="flex w-full items-center gap-3 py-2.5 text-left active:opacity-70">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)]">
                          <Navigation className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold">{hit.label}</span>
                          {r.address && <span className="block truncate text-xs text-[var(--m-sub)]">{r.address}</span>}
                        </span>
                      </button>
                    </li>
                    );
                  })}
                </ul>
              ) : (
                <>
                  <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-3">
                    {CATS.map(([id, emoji, label, color]) => (
                      <button key={id} type="button" onClick={() => setCat((c) => (c === id ? null : id))} aria-pressed={cat === id} className="flex w-16 shrink-0 flex-col items-center gap-1 active:scale-95">
                        <span className={cn("grid size-14 place-items-center rounded-full text-2xl ring-2", cat === id ? "ring-[var(--m-accent)]" : "ring-transparent")} style={{ background: color }}>
                          {emoji}
                        </span>
                        <span className="text-[11px] font-semibold">{label}</span>
                      </button>
                    ))}
                  </div>
                  {pois.length > 0 && (
                    <ul className="mb-3 divide-y divide-[var(--m-line)] rounded-2xl bg-[var(--m-card)] px-3">
                      {pois.slice(0, 12).map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => void pick(p.lat, p.lng, p.name, p.address)} className="block w-full py-2.5 text-left active:opacity-70">
                            <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                            <span className="block truncate text-xs text-[var(--m-sub)]">{p.address || p.kind}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {home ? (
                    <button type="button" onClick={() => void pick(home.lat, home.lng, home.name, "My house", true)} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-[var(--m-card)] p-3 text-left active:scale-[.99]">
                      <span className="grid size-10 place-items-center rounded-full bg-[#ef4444] text-white"><House className="size-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold">Home</span>
                        <span className="block truncate text-xs text-[var(--m-sub)]">{loadPetBadge() ? `${loadPetBadge()!.emoji} ${loadPetBadge()!.name} is waiting` : home.name}</span>
                      </span>
                      <ChevronRight className="size-4 text-[var(--m-faint)]" />
                    </button>
                  ) : (
                    <button type="button" onClick={() => void setHomeHere()} className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-[var(--m-line)] p-3 text-left active:scale-[.99]">
                      <span className="grid size-10 place-items-center rounded-full bg-[var(--m-card)]"><House className="size-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold">Set your house</span>
                        <span className="block text-xs text-[var(--m-sub)]">Uses where you are now. Your pet will wait there.</span>
                      </span>
                    </button>
                  )}
                  {prefs.friends && friends.status !== "ok" && friends.status !== "off" && (
                    <div className="mb-3 rounded-2xl bg-[var(--m-card)] p-3 text-sm">
                      {friends.status === "signin" ? (
                        <>Sign in to see friends on the map. <button type="button" className="font-bold text-[var(--m-accent)]" onClick={() => (onSignIn ? onSignIn() : say("Sign in from the Nexus app first"))}>Sign in</button></>
                      ) : friends.status === "privacy" ? (
                        <>Location sharing is off in your Wump privacy settings, so friends can't see you (and you can't see them).</>
                      ) : (
                        <>You see friends once you share your own location. <button type="button" className="font-bold text-[var(--m-accent)]" onClick={() => setPrefs({ shareLocation: true })}>Show me to friends</button></>
                      )}
                    </div>
                  )}
                  {friends.pins.length > 0 && (
                    <div className="mb-3">
                      <h3 className="mb-2 text-sm font-bold">Friends nearby</h3>
                      <ul className="divide-y divide-[var(--m-line)] rounded-2xl bg-[var(--m-card)] px-3">
                        {friends.pins.slice(0, 6).map((f) => (
                          <li key={f.id}>
                            <button type="button" onClick={() => void pick(f.lat, f.lng, f.name, friendSub(f, units), true)} className="flex w-full items-center gap-3 py-2.5 text-left active:opacity-70">
                              <span className="grid h-9 w-6 shrink-0 place-items-center" dangerouslySetInnerHTML={{ __html: vehicleHtml(f.vehicle, f.color, 0.4).replace("transition:transform .35s linear;", "") }} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[15px] font-semibold">{f.name}</span>
                                <span className="block truncate text-xs text-[var(--m-sub)]">{friendSub(f, units)}</span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <h3 className="mb-2 text-sm font-bold">Favourites</h3>
                  {saved.length === 0 ? (
                    <p className="rounded-2xl bg-[var(--m-card)] px-4 py-5 text-center text-sm text-[var(--m-sub)]">Nothing saved yet. Tap a place, then the bookmark.</p>
                  ) : (
                    <ul className="divide-y divide-[var(--m-line)] rounded-2xl bg-[var(--m-card)] px-3">
                      {saved.map((s) => (
                        <li key={s.id} className="flex items-center gap-2">
                          <button type="button" onClick={() => void pick(s.lat, s.lng, s.name, s.address)} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left active:opacity-70">
                            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#ff9f0a] text-white">
                              <Bookmark className="size-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                              {s.address && <span className="block truncate text-xs text-[var(--m-sub)]">{s.address}</span>}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const n = removePlace(saved, s.id);
                              setSaved(n);
                              savePlaces(n);
                            }}
                            aria-label={`Remove ${s.name}`}
                            className="grid size-8 place-items-center rounded-full text-[var(--m-faint)] active:bg-white/10"
                          >
                            <X className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}

          {/* PLACE */}
          {view === "place" && sel && links && (
            <div className="pt-1">
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => void startDirections("drive")} className="col-span-1 flex h-14 flex-col items-center justify-center rounded-2xl bg-[var(--m-accent)] text-[var(--m-on-accent)] active:scale-[.97]">
                  <Navigation className="size-5" />
                  <span className="text-xs font-bold">Directions</span>
                </button>
                <button type="button" onClick={toggleSave} aria-pressed={isSaved} className="flex h-14 flex-col items-center justify-center rounded-2xl bg-[var(--m-card)] active:scale-[.97]">
                  {isSaved ? <BookmarkCheck className="size-5 text-[var(--m-accent)]" /> : <Bookmark className="size-5 text-[var(--m-accent)]" />}
                  <span className="text-xs font-bold">{isSaved ? "Saved" : "Save"}</span>
                </button>
                <button type="button" onClick={() => void share()} className="flex h-14 flex-col items-center justify-center rounded-2xl bg-[var(--m-card)] active:scale-[.97]">
                  <Share2 className="size-5 text-[var(--m-accent)]" />
                  <span className="text-xs font-bold">Share</span>
                </button>
              </div>
              <button type="button" onClick={isHome ? undefined : setHomeFromSel} disabled={isHome} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--m-card)] text-sm font-bold active:scale-[.98] disabled:opacity-70">
                <House className="size-4 text-[var(--m-accent)]" /> {isHome ? "This is my house" : "Set as my house"}
              </button>
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-[var(--m-card)] p-3 text-sm">
                <div>
                  <div className="text-xs font-bold tracking-wide text-[var(--m-sub)] uppercase">Coordinates</div>
                  <div className="mt-0.5 tabular-nums">
                    {sel.lat.toFixed(5)}, {sel.lng.toFixed(5)}
                  </div>
                </div>
                <button
                  type="button"
                  className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold"
                  onClick={() => {
                    const text = `${sel.lat.toFixed(5)}, ${sel.lng.toFixed(5)}`;
                    void navigator.clipboard?.writeText(text).then(() => say("Coordinates copied")).catch(() => say(text));
                  }}
                >
                  Copy
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {([["Apple Maps", links.apple], ["Google Maps", links.google], ["OpenStreetMap", links.osm]] as const).map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--m-card)] px-3.5 text-sm font-semibold active:scale-95">
                    <ExternalLink className="size-3.5" /> {label}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* ROUTE */}
          {view === "route" && sel && (
            <div className="pt-1">
              <div className="flex gap-1 rounded-2xl bg-[var(--m-card)] p-1">
                {MODES.map(({ id, label, Icon }) => {
                  const r = routes[id];
                  const on = mode === id;
                  return (
                    <button key={id} type="button" onClick={() => chooseMode(id)} aria-pressed={on} className={cn("flex min-w-0 flex-1 flex-col items-center rounded-xl py-1.5 active:scale-[.98]", on && "bg-[var(--m-accent)] text-[var(--m-on-accent)]")}>
                      <Icon className="size-4" />
                      <span className="text-[11px] leading-tight font-semibold">{label}</span>
                      <span className={cn("text-[11px] leading-tight tabular-nums", on ? "opacity-90" : "text-[var(--m-sub)]")}>{r ? fmtDuration(r.duration) : "…"}</span>
                    </button>
                  );
                })}
              </div>
              {routeBusy && !route && <p className="py-5 text-center text-sm text-[var(--m-sub)]">Finding the best way…</p>}
              {route && (
                <>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <div className="text-[32px] leading-none font-bold tabular-nums">{fmtDuration(route.duration)}</div>
                      <div className="mt-1 text-sm text-[var(--m-sub)]">
                        {km(route.distance)} · arrive {arrivalClock(new Date(), route.duration)}
                      </div>
                    </div>
                    <button type="button" onClick={() => void beginNav(false)} className="h-14 min-w-28 rounded-full bg-[#34c759] px-8 text-xl font-extrabold tracking-wide text-white shadow-lg active:scale-95">
                      GO
                    </button>
                  </div>
                  {mode === "drive" && cands.length > 1 && (
                    <div className="mt-3 space-y-2">
                      {cands.map((c, i) => {
                        const e = pt ? routeEnergy(c, pt) : null;
                        const tags = [i === fastestIdx ? "Fastest" : null, i === effIdx && effIdx !== fastestIdx ? "Most efficient" : null].filter(Boolean).join(" · ");
                        const on = i === candIdx;
                        return (
                          <button key={i} type="button" onClick={() => chooseCand(i)} aria-pressed={on} className={cn("flex w-full items-center gap-3 rounded-2xl bg-[var(--m-card)] px-3.5 py-2.5 text-left ring-2 active:scale-[.99]", on ? "ring-[var(--m-accent)]" : "ring-transparent")}>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-bold">{tags || `Route ${i + 1}`}{on && pt && prefs.routeBias !== "fastest" && i === pickRoute(cands, pt, prefs.routeBias) ? " · best for your car" : ""}</span>
                              <span className="block text-xs text-[var(--m-sub)]">{km(c.distance)}{e ? ` · ${fmtEnergy(e)}` : ""}</span>
                            </span>
                            <span className="text-[15px] font-bold tabular-nums">{fmtDuration(c.duration)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {mode === "drive" && en && ptInfo && (
                    <div className="mt-3 rounded-2xl bg-[var(--m-card)] p-3.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{ptInfo.emoji} {ptInfo.label}: about {fmtEnergy(en)}</span>
                        <button type="button" onClick={() => setSettingsOpen(true)} className="text-xs font-bold text-[var(--m-accent)]">Change</button>
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--m-sub)]">
                        {fmtPer100(en, units)} · {fmtCo2(en.co2Kg)}
                        {saved1 > 0.05 ? ` · saves ${saved1 < 10 ? saved1.toFixed(1) : Math.round(saved1)} ${en.unit} vs fastest` : ""}
                      </div>
                      {bat && (
                        <div className="mt-2.5">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{bat.ok ? "Battery on arrival" : "Not enough battery for this trip"}</span>
                            <span className={bat.ok ? "" : "text-[#ff6b60]"}>{Math.max(0, Math.round(bat.pct))}%</span>
                          </div>
                          <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/25">
                            <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, bat.pct))}%`, background: bat.ok ? "#34c759" : "#ff453a" }} />
                          </div>
                        </div>
                      )}
                      {via && (
                        <div className="mt-2.5 flex items-center justify-between rounded-xl bg-black/20 px-3 py-2 text-xs font-semibold">
                          <span className="truncate">{pt === "electric" ? "⚡" : "⛽"} Stop: {via.name}</span>
                          <button type="button" onClick={() => void setStop(null)} aria-label="Remove stop" className="ml-2"><X className="size-3.5" /></button>
                        </div>
                      )}
                      {!via && (
                        <button type="button" onClick={() => void findStops()} disabled={stopsBusy} className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-black/20 text-xs font-bold active:scale-[.98] disabled:opacity-60">
                          {pt === "electric" ? <Zap className="size-3.5" /> : <span>⛽</span>} {stopsBusy ? "Looking…" : pt === "electric" ? "Charging stations on the way" : "Fuel stations on the way"}
                        </button>
                      )}
                      {stops && stops.length > 0 && (
                        <ul className="mt-2 divide-y divide-[var(--m-line)]">
                          {stops.map((p) => (
                            <li key={p.id}>
                              <button type="button" onClick={() => void setStop({ name: p.name, lat: p.lat, lng: p.lng })} className="flex w-full items-center justify-between gap-2 py-2 text-left active:opacity-70">
                                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{p.name}</span>{p.address && <span className="block truncate text-[11px] text-[var(--m-sub)]">{p.address}</span>}</span>
                                <span className="text-xs font-bold text-[var(--m-accent)]">Add stop</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {mode === "drive" && !pt && (
                    <button type="button" onClick={() => setCarPrompt(true)} className="mt-3 w-full rounded-2xl bg-[var(--m-card)] px-3.5 py-3 text-left text-sm active:scale-[.99]">
                      <span className="font-bold">⚡ Routes tuned to your car</span>
                      <span className="block text-xs text-[var(--m-sub)]">Tell Nexus Map if you drive electric, hybrid, diesel or petrol.</span>
                    </button>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => void beginNav(true)} className="h-10 flex-1 rounded-xl bg-[var(--m-card)] text-sm font-bold active:scale-[.98]">
                      ▶ Demo drive
                    </button>
                    <button type="button" onClick={() => setSettingsOpen(true)} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--m-card)] px-3 text-sm font-bold active:scale-[.98]">
                      <span className="grid h-7 w-4 place-items-center" dangerouslySetInnerHTML={{ __html: vehicleHtml(veh.id, prefs.vehicle.color, 0.42).replace("transition:transform .35s linear;", "") }} />
                      {veh.label}
                      <ChevronRight className="size-4 text-[var(--m-faint)]" />
                    </button>
                  </div>
                  <button type="button" onClick={() => setStepsOpen((v) => !v)} className="mt-3 text-sm font-bold text-[var(--m-accent)]">
                    {stepsOpen ? "Hide steps" : `Show ${route.steps.length} steps`}
                  </button>
                  {stepsOpen && (
                    <ol className="mt-1 divide-y divide-[var(--m-line)]">
                      {route.steps.map((s, i) => (
                        <li key={i} className="flex items-center gap-3 py-2">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--m-card)]">
                            <ManeuverIcon kind={maneuverKind(s.text)} size={22} />
                          </span>
                          <span className="min-w-0 flex-1 text-[15px] leading-tight">{s.text}</span>
                          <span className="shrink-0 text-sm text-[var(--m-sub)] tabular-nums">{km(s.distance)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </>
              )}
            </div>
          )}
        </MapSheet>
      )}

      {deskOn && (
        <MapDesk
          place={sel ?? (home ? { name: home.name, lat: home.lat, lng: home.lng } : { name: "Budapest", lat: 47.4979, lng: 19.0402 })}
          origin={deskAt}
          steps={route?.steps.map((step) => step.text) ?? []}
          onClose={() => setDeskOn(false)}
        />
      )}
      {settingsOpen && (
        <MapSettings
          prefs={prefs}
          effectiveStyle={style}
          set={setPrefs}
          onClose={() => setSettingsOpen(false)}
          signedIn={signedIn}
          home={home}
          onSetHomeHere={() => void setHomeHere()}
          onClearHome={() => saveHome(null)}
          onSignIn={() => (onSignIn ? onSignIn() : say("Sign in from the Nexus app first"))}
        />
      )}
      {transitOpen && (
        <TransitPanel
          prefs={transit}
          onPrefs={setTransitPrefs}
          status={transitStatus}
          favs={tFavs}
          onFavs={setTFavs}
          draft={transitDraft}
          onJourney={() => {
            setTransitOpen(false);
            setTransitDraft(null);
            setJourney({});
          }}
          onBudapestGo={() => {
            setTransitOpen(false);
            setBgoOpen(true);
          }}
          onClose={() => {
            setTransitOpen(false);
            setTransitDraft(null);
          }}
        />
      )}
      {journey && <JourneyPanel initialFrom={journey.from} onClose={() => setJourney(null)} />}
      {bgoOpen && (
        <BudapestGo
          here={meRef.current ? { lat: meRef.current[0], lng: meRef.current[1] } : null}
          onClose={() => setBgoOpen(false)}
          onOpenTransit={() => {
            setBgoOpen(false);
            setTransitOpen(true);
          }}
          onOpenSettings={() => {
            setBgoOpen(false);
            setSettingsOpen(true);
          }}
          onShowMap={(a, b) => {
            const Lf = L.current;
            const m = map.current;
            if (!Lf || !m) return;
            clearLines();
            const coords: LL[] = [[a.lat, a.lng], [b.lat, b.lng]];
            const casing = Lf.polyline(coords, { color: "#5b4b8a", weight: 10, opacity: 0.45, dashArray: "1 12", lineCap: "round" }).addTo(m);
            const line = Lf.polyline(coords, { color: "#c4b5fd", weight: 5, opacity: 0.95, dashArray: "2 10", lineCap: "round" }).addTo(m);
            lines.current = { casing, line, done: null };
            (m as unknown as { fitBounds?: (ll: LL[], o: object) => void }).fitBounds?.(coords, { paddingTopLeft: [40, 80], paddingBottomRight: [40, 80] });
            setBgoOpen(false);
          }}
        />
      )}
      {transit.on && transitSel && !navOn && !transitOpen && (
        <div className={cn("absolute inset-x-3 z-[650] max-h-[78vh] overflow-y-auto rounded-3xl p-4", glass)} style={{ bottom: "calc(env(safe-area-inset-bottom) + 16px)" }}>
          <button type="button" onClick={() => setTransitSel(null)} aria-label={t("Close")} className="sticky top-0 z-10 float-right grid size-8 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
            <X className="size-4" />
          </button>
          {transitSel.kind === "train" ? (
            <>
              <div className="flex items-center gap-3 pr-9">
                <span className="grid h-10 min-w-10 place-items-center rounded-xl px-2 text-sm font-extrabold text-white" style={{ background: transitSel.train.color }}>{transitSel.train.ref}</span>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-bold">{MODE_EMOJI[transitSel.train.mode]} {isKind(transitSel.train.kind) ? t(KIND_INFO[transitSel.train.kind].label) : transitSel.train.kind}{transitSel.train.headsign ? ` → ${transitSel.train.headsign}` : ""}</div>
                  <div className="truncate text-xs text-[var(--m-sub)]">
                    {transitSel.train.phase === "stopped" ? t("Stopped at {name}", { name: transitSel.train.from ?? "—" }) : transitSel.train.phase === "before" ? t("Waiting to depart from {name}", { name: transitSel.train.from ?? "—" }) : t("Moving") + (transitSel.train.next ? ` · ${t("next {name} {time}", { name: transitSel.train.next.name, time: transitSel.train.next.at })}` : "")}
                    {transitSel.train.delay != null && transitSel.train.delay >= 3 ? ` · ${t("{min} min late", { min: transitSel.train.delay })}` : ""}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => openTransitFor(transitSel.train.kind, transitSel.train.ref, "")} className="flex-1 rounded-full bg-[var(--m-accent)] py-2.5 text-sm font-bold text-[var(--m-on-accent)] active:scale-[.98]">★ {t("Favourite this line")}</button>
                <button
                  type="button"
                  onClick={() => {
                    const p = transitLayer.current?.position(transitSel.train.id);
                    if (p) (map.current as unknown as { flyTo?: (c: [number, number], z?: number) => void })?.flyTo?.(p, Math.max(15, (map.current as unknown as { getZoom?: () => number })?.getZoom?.() ?? 15));
                  }}
                  className="rounded-full bg-[var(--m-card)] px-4 py-2.5 text-sm font-bold active:scale-[.98]"
                >
                  {t("Find")}
                </button>
              </div>
            </>
          ) : (
            <StopBoard
              stop={transitSel.stop}
              from={meRef.current}
              onAlert={() => openTransitFor("bus-day", transitSel.stop.refs[0] ?? "", transitSel.stop.name)}
              onDirections={() => void pick(transitSel.stop.lat, transitSel.stop.lng, transitSel.stop.name, "", false)}
              onJourneys={() => setJourney({ from: transitSel.stop.name })}
            />
          )}
        </div>
      )}
      {carPrompt && <CarPrompt bias={prefs.routeBias} ev={prefs.ev} onDone={closeCarPrompt} onSkip={() => closeCarPrompt()} />}
      {spotifyOpen && <SpotifyPanel signedIn={signedIn} onNeedSignIn={() => (onSignIn ? onSignIn() : say("Sign in from the Nexus app first"))} onClose={() => setSpotifyOpen(false)} />}
    </div>
  );
}
