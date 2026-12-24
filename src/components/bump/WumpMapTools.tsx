"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Bike, Bookmark, Car, ChevronDown, Flag, Footprints, Loader2, LocateFixed, MapPin, Maximize2, Music2, Navigation, RotateCcw, Search, User, Volume2, VolumeX, X } from "lucide-react";
import type { LMap, LeafletNS } from "@/lib/geo";
import { NEARBY_CATS, externalMapsUrl, fmtDistance, fmtDuration, getRoute, nearbyPlaces, searchPlaces, type NearbyCat, type WumpPoi, type WumpRoute, type WumpSearchResult } from "@/lib/wumpMapApi";
import { wumpGeocode, wumpPlaceShort } from "@/lib/wumpGeocode";
import { loadRecents, rememberSearch, type RecentSearch } from "@/lib/wumpRecent";
import { wumpCardMessage, type WumpCard } from "@/lib/wumpCard";
import { sendMessage } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { startHeading, pingHeading, addCheckin, myCheckins, type CheckIn } from "@/lib/wumpLive";
import { wumpCreateMeetup, wumpRsvp, wumpSetPlaceWatch } from "@/lib/wumpTogether";
import { useApp, toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { useCarMode } from "@/lib/useCarMode";
import { arrivalCharge, arrivalMessage, chargerRadiusMeters } from "@/lib/wumpTesla";
import { bumpGroupMembers, bumpListGroups, bumpSearchPeople, bumpSearchSongs, bumpSetSong, type BumpPerson, type BumpSong, type WumpGroup } from "@/lib/bump";
import type { WumpSavedPlace } from "@/lib/wumpPlaces";
import { etaMinutes, haversineMeters, placeBusyHint } from "@/lib/wumpCyber";
import { loadPlaceNote, placeNoteKey, savePlaceNote } from "@/lib/wumpPlaceNotes";
import Avatar from "@/components/ui/Avatar";
import { WumpTrackPlayer } from "./WumpProfileBits";
import { CyberCatIcon, catMarkerSvg } from "./WumpCyberIcons";
import { OFF_ROUTE_M, buildPath, hasArrived, offRouteDue, offRouteSince, pointAt, project, remaining, routeProgress, stepStarts, upcoming, type Path } from "@/lib/navCore";
import { NAV_VIEW_OPTIONS, applyNavCamera, loadNavView, navCamera, saveNavView, smoothBearing, type NavView } from "@/lib/navCamera";
import { searchNearbyExpanding } from "@/lib/wumpNearbySearch";
import { loadRecentRoutes, rememberRecentRoute, type RecentRouteEntry } from "@/lib/wumpRecentRoutes";
import { openStatus } from "@/lib/wumpHours";
import { stepArrow } from "@/lib/wumpMega";

type Scope = "places" | "people" | "songs";
const SCOPES: { id: Scope; label: string }[] = [
  { id: "places", label: "Places" },
  { id: "people", label: "People" },
  { id: "songs", label: "Songs" },
];

type Removable = { remove: () => void; setLatLngs?: (c: [number, number][]) => void };
export type MapPlace = { id: string; name: string; address: string | null; kind: string | null; lat: number; lng: number; open?: string | null; website?: string | null };
type Mode = WumpRoute["mode"];

const dot = (L: LeafletNS, emoji: string, active = false) =>
  L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="width:34px;height:34px;border-radius:999px;display:grid;place-items:center;font-size:16px;background:${active ? "#0ea5e9" : "#fff"};box-shadow:0 4px 14px rgba(0,0,0,.25);border:2px solid ${active ? "#fff" : "rgba(15,23,42,.08)"}">${emoji}</div>`,
  });

/** Neon SVG category marker (v1.65.0) — designed icons instead of emoji. */
const catDot = (L: LeafletNS, cat: string) =>
  L.divIcon({
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: catMarkerSvg(cat),
  });

/** Search, nearby places and directions layered on the Wump map. */
export default function WumpMapTools({
  mapRef,
  LRef,
  ready,
  me,
  tesla = null,
  tap,
  onClearTap,
  onSavePlace,
  onOpenPerson,
  onFocusFriend,
  liveIds = "",
  savedPlaces = [],
}: {
  mapRef: React.RefObject<LMap | null>;
  LRef: React.RefObject<LeafletNS | null>;
  ready: boolean;
  me: [number, number] | null;
  /** Linked car, when it has a location. Drive routes can start here. */
  tesla?: { name: string; lat: number; lng: number; rangeKm: number | null; battery: number | null } | null;
  tap: { lat: number; lng: number; name: string; locality: string | null } | null;
  onClearTap: () => void;
  onSavePlace?: (place: { name: string; lat: number; lng: number; locality?: string | null; source: "map" | "live" | "tap" }) => void | Promise<void>;
  onOpenPerson?: (id: string) => void;
  onFocusFriend?: (id: string) => void;
  /** comma-joined ids of people whose pin is on the map */
  liveIds?: string;
  /** My saved places (for Home/Work chips, place notes and busy hints). */
  savedPlaces?: WumpSavedPlace[];
}) {
  const [scope, setScope] = useState<Scope>("places");
  const [people, setPeople] = useState<BumpPerson[]>([]);
  const [songs, setSongs] = useState<BumpSong[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [songBusy, setSongBusy] = useState<string | null>(null);
  const onMap = new Set(liveIds ? liveIds.split(",") : []);
  const car = useCarMode();
  const [findOpen, setFindOpen] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<WumpSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [cat, setCat] = useState<NearbyCat | null>(null);
  const [pois, setPois] = useState<WumpPoi[]>([]);
  const [catBusy, setCatBusy] = useState(false);
  // v1.85.0: how the category search went (radius note + per-place distances).
  const [catNote, setCatNote] = useState<string | null>(null);
  const [catDistances, setCatDistances] = useState<Record<string, number>>({});
  // v1.85.0: navigation camera view — POV follow by default, persisted.
  const [navView, setNavView] = useState<NavView>(() => loadNavView());
  const [sel, setSel] = useState<MapPlace | null>(null);
  // v1.67.0: the travel mode defaults to DRIVE and persists. It used to
  // default to "walk", so a first tap on Directions silently sent mode=walk
  // to the router and a 20 km drive came back as a 4½-hour walk.
  const [mode, setMode] = useState<Mode>(() => {
    try {
      const v = localStorage.getItem("nexus.wump.navmode");
      return v === "walk" || v === "bike" || v === "drive" ? v : "drive";
    } catch {
      return "drive";
    }
  });
  const [fromCar, setFromCar] = useState(false);
  const [route, setRoute] = useState<WumpRoute | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  // v1.67.0 sheet snap state: collapsed while navigating, expanded to plan.
  const [expanded, setExpanded] = useState(true);
  const [arrived, setArrived] = useState(false);
  const [rerouting, setRerouting] = useState(false);
  const [previewStep, setPreviewStep] = useState<number | null>(null);
  const [followPaused, setFollowPaused] = useState(false);
  const [recentRoutes, setRecentRoutes] = useState<RecentRouteEntry[]>(() => loadRecentRoutes());
  const [guide, setGuide] = useState<{ text: string; distance: number; remainM: number; remainS: number; index: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [stops, setStops] = useState<MapPlace[]>([]);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const [shareOpen, setShareOpen] = useState<"chat" | "meetup" | "eta" | "group" | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [shareBusy, setShareBusy] = useState(false);
  // v1.66.0: voice prompts, avoid options, place notes, busy hint, groups
  const [voiceOn, setVoiceOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem("nexus.wump.voiceprompts") === "1";
    } catch {
      return false;
    }
  });
  const [avoid, setAvoid] = useState<("tolls" | "highways")[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("nexus.wump.avoid") || "[]") as ("tolls" | "highways")[];
    } catch {
      return [];
    }
  });
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [noteTick, setNoteTick] = useState(0);
  const [myCheckinRows, setMyCheckinRows] = useState<CheckIn[]>([]);
  const [groups, setGroups] = useState<WumpGroup[] | null>(null);
  const spokenStep = useRef(-1);
  const spokenArrival = useRef(false);
  const meId = useApp((s) => s.userId);
  const friendships = useApp((s) => s.friendships);
  const profiles = useApp((s) => s.profiles);
  const friends = friendships
    .filter((f) => f.status === "accepted" && meId && (f.requester_id === meId || f.addressee_id === meId))
    .map((f) => (f.requester_id === meId ? f.addressee_id : f.requester_id));
  const poiMarkers = useRef<Removable[]>([]);
  const selMarker = useRef<Removable | null>(null);
  const routeLine = useRef<Removable[]>([]);
  const stepMarks = useRef<Removable[]>([]);
  const pathRef = useRef<Path | null>(null);
  const hintRef = useRef(0);
  const navDrag = useRef(false);
  const rerouteAt = useRef(0);
  const offSinceRef = useRef<number | null>(null);
  const dragYRef = useRef<number | null>(null);
  const navStartRef = useRef<number | null>(null);
  const lastRouteRef = useRef<{ coords: [number, number][]; mode: Mode; steps: WumpRoute["steps"] } | null>(null);
  const expandedRef = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navViewRef = useRef<NavView>(navView);
  const navBearingRef = useRef<number | null>(null);
  const navCamOnRef = useRef(false);

  /** Move the map to the navigation camera for the current view (v1.85.0). */
  const engageNavCamera = (pos: [number, number], headingDeg: number | null, fly = false) => {
    const cam = navCamera({ view: navViewRef.current, pos, headingDeg });
    if (!cam) return;
    navCamOnRef.current = true;
    applyNavCamera(mapRef.current, cam, { fly });
  };

  /** Undo the nav camera when a trip ends: back to north-up and flat. */
  const releaseNavCamera = () => {
    if (!navCamOnRef.current) return;
    navCamOnRef.current = false;
    navBearingRef.current = null;
    mapRef.current?.resetNorth?.();
  };

  /** Switch the nav view — persisted, and applied immediately mid-trip. */
  const changeNavView = (v: NavView) => {
    setNavView(v);
    navViewRef.current = v;
    saveNavView(v);
    if (!route) return;
    if (v === "overview") {
      showOverview();
      return;
    }
    navDrag.current = false;
    setFollowPaused(false);
    setPreviewStep(null);
    if (me) {
      const path = pathRef.current;
      const here = path ? project(path, me, hintRef.current) : null;
      const heading = v === "pov" && path && here ? pointAt(path, Math.min(here.dist + 55, path.total)).heading : navBearingRef.current;
      navBearingRef.current = heading;
      engageNavCamera(me, heading, true);
    }
  };

  const center = (): [number, number] | null => {
    const c = mapRef.current?.getCenter?.();
    return c ? [c.lat, c.lng] : me;
  };

  // debounced search
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const v = q.trim();
    if (v.length < 2) {
      setResults([]);
      setPeople([]);
      setSongs([]);
      return;
    }
    timer.current = setTimeout(() => {
      setSearching(true);
      setErr(null);
      const job =
        scope === "people"
          ? bumpSearchPeople(v).then(setPeople)
          : scope === "songs"
            ? bumpSearchSongs(v).then(setSongs)
            : searchPlaces(v, center()).then(setResults);
      void job.catch((e: Error) => setErr(e.message)).finally(() => setSearching(false));
    }, 420);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, scope]);

  const setSong = async (t: BumpSong) => {
    setSongBusy(t.id);
    await bumpSetSong(t.url);
    setSongBusy(null);
  };
  const hasResults = scope === "places" ? results.length > 0 : scope === "people" ? people.length > 0 : songs.length > 0;

  useEffect(() => {
    void loadRecents().then(setRecent);
  }, []);

  useEffect(() => {
    expandedRef.current = expanded;
    paintStepMarks(expanded);
    // paintStepMarks reads refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  // v1.67.0: tell the rest of the HUD when this place/route sheet is open, so
  // the cyber rail + radar get out of its way instead of painting over it
  // (they live in a sibling overlay with a higher stacking order).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("wump-sheet", { detail: { open: !!sel } }));
  }, [sel]);
  useEffect(
    () => () => {
      window.dispatchEvent(new CustomEvent("wump-sheet", { detail: { open: false } }));
      window.dispatchEvent(new CustomEvent("wump-route-active", { detail: { active: false } }));
    },
    [],
  );
  // …and when a route is live, so the map can declutter its pins.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("wump-route-active", { detail: { active: !!route } }));
  }, [route]);

  // tap on the map → becomes the selected place. A later name for the same point must not clear the route.
  const lastTap = useRef("");
  useEffect(() => {
    if (!tap) return;
    const key = `${tap.lat.toFixed(5)},${tap.lng.toFixed(5)}`;
    if (lastTap.current === key) {
      setSel((cur) => (cur && cur.id.startsWith("tap-") ? { ...cur, name: tap.name, address: tap.locality ?? cur.address } : cur));
      return;
    }
    lastTap.current = key;
    select({ id: `tap-${tap.lat},${tap.lng}`, name: tap.name, address: tap.locality, kind: null, lat: tap.lat, lng: tap.lng }, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tap]);

  const clearRoute = () => {
    routeLine.current.forEach((l) => l.remove());
    routeLine.current = [];
    stepMarks.current.forEach((m) => m.remove());
    stepMarks.current = [];
    pathRef.current = null;
    lastRouteRef.current = null;
    hintRef.current = 0;
    offSinceRef.current = null;
    navStartRef.current = null;
    setGuide(null);
    setRoute(null);
    setArrived(false);
    setRerouting(false);
    setPreviewStep(null);
    setFollowPaused(false);
    setExpanded(true);
    releaseNavCamera();
    window.dispatchEvent(new CustomEvent("wump-route-camera", { detail: { follow: true } }));
  };

  /**
   * Numbered maneuver markers (v1.67.0): only while the sheet is expanded.
   * During navigation they were pure clutter — a picket fence of numbered
   * pins marching across the map and under the HUD.
   */
  function paintStepMarks(show: boolean) {
    stepMarks.current.forEach((mark) => mark.remove());
    stepMarks.current = [];
    const last = lastRouteRef.current;
    const L = LRef.current;
    const map = mapRef.current;
    const path = pathRef.current;
    if (!show || !last || !L || !map || !path) return;
    const color = last.mode === "drive" ? "#00e5ff" : last.mode === "bike" ? "#ffe56a" : "#ff2bd6";
    const starts = stepStarts(last.steps, path.total);
    stepMarks.current = last.steps.slice(0, 24).map((step, i) => {
      const at = typeof step.lat === "number" && typeof step.lng === "number" ? ([step.lat, step.lng] as [number, number]) : pointAt(path, starts[i] ?? 0).point;
      return L.marker(at, {
        icon: L.divIcon({
          className: "",
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          html: `<div style="width:22px;height:22px;border-radius:999px;background:#07060f;color:#fff;border:2px solid ${color};font:800 11px system-ui;display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.45)">${i + 1}</div>`,
        }),
      }).addTo(map);
    });
  }

  function paintRoute(coords: [number, number][], m: Mode, stepsList: WumpRoute["steps"]) {
    const L = LRef.current;
    const map = mapRef.current;
    routeLine.current.forEach((l) => l.remove());
    routeLine.current = [];
    if (!L || !map || coords.length < 2) return;
    const color = m === "drive" ? "#00e5ff" : m === "bike" ? "#ffe56a" : "#ff2bd6";
    routeLine.current = [
      L.polyline(coords, { color: "#ffffff", weight: 14, opacity: 0.95, lineCap: "round" }).addTo(map),
      L.polyline(coords, { color, weight: 7, opacity: 1, lineCap: "round" }).addTo(map),
    ];
    pathRef.current = buildPath(coords);
    lastRouteRef.current = { coords, mode: m, steps: stepsList };
    paintStepMarks(expandedRef.current);
  }
  const clearPois = () => {
    poiMarkers.current.forEach((m) => m.remove());
    poiMarkers.current = [];
    setPois([]);
    setCatDistances({});
  };

  function select(p: MapPlace, fly = true) {
    const L = LRef.current;
    const map = mapRef.current;
    setSel(p);
    setOpen(false);
    clearRoute();
    setErr(null);
    selMarker.current?.remove();
    selMarker.current = null;
    if (!L || !map) return;
    const marker = L.marker([p.lat, p.lng], { icon: dot(L, "📍", true), zIndexOffset: 900, draggable: true }).addTo(map);
    marker.on("dragend", () => {
      const ll = marker.getLatLng();
      void wumpGeocode(ll.lat, ll.lng).then((geo) => {
        const name = wumpPlaceShort(geo) || geo?.display || p.name;
        setSel((cur) => (cur ? { ...cur, lat: ll.lat, lng: ll.lng, name, address: geo?.display || cur.address } : cur));
      });
    });
    selMarker.current = marker;
    if (fly) (map.flyTo ? map.flyTo([p.lat, p.lng], Math.max(map.getZoom?.() ?? 15, 16), { duration: 0.6 }) : map.setView([p.lat, p.lng], 16));
    if (!p.id.startsWith("tap-")) void rememberSearch({ query: p.name, name: p.name, lat: p.lat, lng: p.lng }).then(setRecent);
  }
  const close = () => {
    setSel(null);
    setStops([]);
    clearRoute();
    selMarker.current?.remove();
    selMarker.current = null;
    onClearTap();
  };

  const paintPois = (list: WumpPoi[], c: NearbyCat) => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    poiMarkers.current = list.map((p) => {
      const m = L.marker([p.lat, p.lng], { icon: catDot(L, c), title: p.name }).addTo(map);
      m.on("click", () => select({ ...p }, false));
      return m;
    });
  };

  const framePois = (at: [number, number], list: WumpPoi[]) => {
    if (!list.length) return;
    mapRef.current?.fitBounds([at, ...list.map((p) => [p.lat, p.lng] as [number, number])], { padding: [40, 40], maxZoom: 16 });
  };

  const showCat = async (c: NearbyCat) => {
    if (cat === c) {
      setCat(null);
      setCatNote(null);
      clearPois();
      return;
    }
    const fromTesla = (c === "charging" || c === "fuel") && tesla != null;
    // Categories mean "near me": search around the GPS position, not wherever
    // the map happens to be centred (v1.85.0 — the old code searched the map
    // centre, so a panned-away map silently searched the wrong place).
    const at = fromTesla ? ([tesla.lat, tesla.lng] as [number, number]) : (me ?? center());
    if (!at) {
      setErr("Turn on location to search around you");
      return;
    }
    setCat(c);
    setCatBusy(true);
    setErr(null);
    setCatNote(null);
    clearPois();
    try {
      if (fromTesla) {
        const radius = chargerRadiusMeters(tesla.rangeKm);
        const list = await nearbyPlaces(at, c, radius);
        setPois(list);
        paintPois(list, c);
        if (list.length) {
          setCatNote(`Within ${(radius / 1000).toFixed(1)} km of the car`);
          framePois(at, list);
        } else setErr(`Nothing like that within ${(radius / 1000).toFixed(1)} km of the car`);
      } else {
        // Widen 1.2 → 5 → 15 km until something turns up. A search that
        // could not be reached is a failure state of its own — it must
        // never read as "nothing nearby".
        const res = await searchNearbyExpanding(at, (r) => nearbyPlaces(at, c, r));
        if (res.status === "failed") {
          setErr("Nearby search couldn't be reached — check your connection and try again");
        } else if (res.status === "empty") {
          setErr(`Nothing like that within ${(res.radius / 1000).toFixed(0)} km of you`);
        } else {
          const list = res.places.map(({ distanceM: _distanceM, ...p }) => p);
          setPois(list);
          setCatDistances(Object.fromEntries(res.places.map((p) => [p.id, p.distanceM])));
          paintPois(list, c);
          setCatNote(res.radius > 1200 ? `Nothing within 1.2 km — widened the search to ${(res.radius / 1000).toFixed(0)} km` : "Within 1.2 km of you");
          framePois(at, list);
        }
      }
    } catch {
      setErr("Nearby search couldn't be reached — check your connection and try again");
    }
    setCatBusy(false);
  };
  const showCatRef = useRef(showCat);
  showCatRef.current = showCat;
  useEffect(() => {
    const onWifi = () => void showCatRef.current("wifi");
    window.addEventListener("wump-show-wifi", onWifi);
    return () => window.removeEventListener("wump-show-wifi", onWifi);
  }, []);

  const carOrigin = (): [number, number] | null => (fromCar && tesla ? [tesla.lat, tesla.lng] : null);

  /** Voice prompts (v1.66.0): spoken turn cues via speechSynthesis, off by default. */
  const speak = (text: string) => {
    try {
      if (!voiceOn || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
    } catch {
      /* speech unavailable — stay silent */
    }
  };

  /** Paint a route + reset the guide. Shared by directions() and alternative-route picks. */
  const applyRoute = (r: WumpRoute, m: Mode, collapse = true) => {
    hintRef.current = 0;
    navDrag.current = false;
    offSinceRef.current = null;
    navStartRef.current = Date.now();
    rerouteAt.current = Date.now();
    spokenStep.current = -1;
    spokenArrival.current = false;
    setArrived(false);
    setRerouting(false);
    setPreviewStep(null);
    setFollowPaused(false);
    if (collapse) setExpanded(false);
    paintRoute(r.coords, m, r.steps);
    const path = pathRef.current;
    if (path) {
      const starts = stepStarts(r.steps, path.total);
      const next = upcoming(r.steps, starts, 0, path.total);
      const left = remaining(r.distance, r.duration, 0);
      setGuide({ text: next.text, distance: next.distance, remainM: left.meters, remainS: left.seconds, index: next.index });
    }
    setRoute(r);
  };

  const persistMode = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem("nexus.wump.navmode", m);
    } catch {
      /* ignore */
    }
  };

  /** Mode switch: remember it, and re-plan immediately if a place is open. */
  const changeMode = (m: Mode) => {
    persistMode(m);
    if (sel) void directions(m, carOrigin() ?? me ?? center(), stops);
  };

  const directions = async (m: Mode = mode, origin = carOrigin() ?? me ?? center(), viaOverride?: MapPlace[], targetOverride?: MapPlace) => {
    const target = targetOverride ?? sel;
    if (!target) return;
    const from = origin;
    if (!from) return setErr(tesla ? "Choose From car, or allow location for directions" : "Allow location for directions — no need to go Live");
    persistMode(m);
    setRouteBusy(true);
    setErr(null);
    try {
      const viaPlaces = viaOverride ?? stops;
      const via = viaPlaces.map((s) => [s.lat, s.lng] as [number, number]);
      const r = await getRoute(from, [target.lat, target.lng], m, via, {
        alts: m === "drive" && via.length === 0,
        avoid: m === "drive" ? avoid : [],
      });
      const map = mapRef.current;
      applyRoute(r, m);
      // Declutter for the trip: category POIs off the map while routing.
      clearPois();
      setCat(null);
      setRecentRoutes(
        rememberRecentRoute({
          fromName: fromCar && tesla ? tesla.name : "Current location",
          toName: target.name,
          from,
          to: [target.lat, target.lng],
          mode: m,
          at: Date.now(),
        }),
      );
      window.dispatchEvent(new CustomEvent("wump-route-camera", { detail: { follow: false } }));
      // Start Trip camera (v1.85.0): fly to the driver in the chosen nav
      // view — POV (tilted, road ahead up) by default — instead of framing
      // the whole route. The Overview view keeps the fit-the-route framing.
      if (navViewRef.current !== "overview" && from) {
        navDrag.current = false;
        setFollowPaused(false);
        const pathNow = pathRef.current;
        const ahead = pathNow ? pointAt(pathNow, Math.min(60, Math.max(10, pathNow.total / 4))).heading : null;
        navBearingRef.current = ahead;
        engageNavCamera(from, ahead, true);
      } else if (map) {
        map.fitBounds(r.coords, { padding: { top: 168, bottom: 264, left: 36, right: 56 }, maxZoom: 16 });
      }
      speak(`Route to ${target.name}. ${fmtDuration(r.duration)}, ${fmtDistance(r.distance)}.`);
    } catch (e) {
      setErr((e as Error).message);
    }
    setRouteBusy(false);
  };

  /** Swap the active route for one of its alternatives (v1.66.0). */
  const pickAlt = (i: number) => {
    if (!route?.alts?.length) return;
    const alt = route.alts[i];
    if (!alt) return;
    const mainAsAlt = { distance: route.distance, duration: route.duration, coords: route.coords, steps: route.steps };
    applyRoute(
      { ...route, distance: alt.distance, duration: alt.duration, coords: alt.coords, steps: alt.steps, alts: [mainAsAlt, ...route.alts.filter((_, j) => j !== i)] },
      route.mode,
      false,
    );
  };

  /** Step preview (v1.67.0): tap a step to look at its maneuver; tap again to come back. */
  const previewStepAt = (i: number) => {
    const path = pathRef.current;
    const map = mapRef.current;
    if (!route || !path || !map) return;
    if (previewStep === i) {
      setPreviewStep(null);
      navDrag.current = false;
      setFollowPaused(false);
      if (me) {
        if (navViewRef.current !== "overview") engageNavCamera(me, navBearingRef.current, true);
        else if (map.flyTo) map.flyTo(me, Math.max(map.getZoom?.() ?? 15, 16), { duration: 0.5 });
        else map.setView(me, 16);
      }
      return;
    }
    setPreviewStep(i);
    navDrag.current = true;
    setFollowPaused(true);
    const step = route.steps[i];
    const starts = stepStarts(route.steps, path.total);
    const at = typeof step?.lat === "number" && typeof step?.lng === "number" ? ([step.lat, step.lng] as [number, number]) : pointAt(path, starts[i] ?? 0).point;
    if (map.flyTo) map.flyTo(at, 17, { duration: 0.55 });
    else map.setView(at, 17);
  };

  /** Route overview (v1.67.0): fit the whole route; follow pauses until recenter. */
  const showOverview = () => {
    const map = mapRef.current;
    if (!map || !route) return;
    navDrag.current = true;
    setFollowPaused(true);
    setPreviewStep(null);
    map.fitBounds(route.coords, { padding: { top: 168, bottom: 264, left: 36, right: 56 }, maxZoom: 16 });
  };

  /** Manual reroute (v1.67.0): re-plan from where I actually am. */
  const rerouteNow = () => {
    if (!route || !me || rerouting) return;
    setRerouting(true);
    void directions(route.mode, me).finally(() => setRerouting(false));
  };

  /** Recent routes (v1.67.0): one tap re-plans to a recent destination. */
  const replayRecent = (entry: RecentRouteEntry) => {
    const target: MapPlace = { id: `recent-route-${entry.at}`, name: entry.toName, address: null, kind: null, lat: entry.to[0], lng: entry.to[1] };
    setOpen(false);
    select(target, false);
    persistMode(entry.mode);
    void directions(entry.mode, carOrigin() ?? me ?? center(), [], target);
  };

  const toggleAvoid = (a: "tolls" | "highways") => {
    const next = avoid.includes(a) ? avoid.filter((x) => x !== a) : [...avoid, a];
    setAvoid(next);
    try {
      localStorage.setItem("nexus.wump.avoid", JSON.stringify(next));
    } catch {
      /* ignore */
    }
    if (route?.mode === "drive") void directions("drive", carOrigin() ?? me ?? center(), stops);
  };

  /** Reorder a multi-stop plan and re-route (v1.66.0). */
  const moveStop = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= stops.length) return;
    const next = [...stops];
    [next[i], next[j]] = [next[j], next[i]];
    setStops(next);
    if (route) void directions(mode, carOrigin() ?? me ?? center(), next);
  };

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    try {
      localStorage.setItem("nexus.wump.voiceprompts", next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (!next) {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
    }
  };

  // Spoken turn cues while navigating (v1.66.0).
  useEffect(() => {
    if (!voiceOn || !route || !guide) return;
    if (guide.index !== spokenStep.current) {
      spokenStep.current = guide.index;
      speak(`In ${fmtDistance(guide.distance)}, ${guide.text.charAt(0).toLowerCase()}${guide.text.slice(1)}`);
    }
    if (guide.remainM < 20 && !spokenArrival.current) {
      spokenArrival.current = true;
      speak("You have arrived");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide, voiceOn, route]);

  // My check-ins, loaded once, for the place busy hint (v1.66.0).
  const checkinsLoaded = useRef(false);
  useEffect(() => {
    if (!sel || checkinsLoaded.current) return;
    checkinsLoaded.current = true;
    void myCheckins().then(setMyCheckinRows).catch(() => setMyCheckinRows([]));
  }, [sel]);

  const matchedSaved = sel ? (savedPlaces.find((p) => p.id === sel.id) ?? savedPlaces.find((p) => haversineMeters(p.lat, p.lng, sel.lat, sel.lng) < 40) ?? null) : null;
  const noteKey = sel ? placeNoteKey(matchedSaved ?? { id: sel.id, lat: sel.lat, lng: sel.lng }) : "";
  const placeNote = noteKey ? loadPlaceNote(noteKey) : "";
  void noteTick; // re-read the note after a save bumps the tick
  const busyHint = sel && myCheckinRows.length ? placeBusyHint(myCheckinRows, sel.lat, sel.lng) : null;
  const [roleState, setRoleState] = useState<{ id: string; role: "home" | "work" | "school" | null } | null>(null);
  const matchedRole = matchedSaved ? (roleState?.id === matchedSaved.id ? roleState.role : (matchedSaved.role ?? null)) : null;
  const setMatchedRole = async (role: "home" | "work" | "school" | null) => {
    if (!matchedSaved) return;
    const row = await wumpSetPlaceWatch({
      placeId: matchedSaved.id,
      role,
      arrive: matchedSaved.alert_arrive ?? false,
      leave: matchedSaved.alert_leave ?? false,
      share: matchedSaved.share_moves ?? false,
      radiusM: matchedSaved.alert_radius_m ?? 150,
    });
    if (row) {
      setRoleState({ id: matchedSaved.id, role });
      toast(role ? `Saved as your ${role} place` : "Place role cleared", "success");
    } else {
      toast("Couldn't update that place", "error");
    }
  };

  // Live navigation (v1.67.0): every GPS fix re-projects onto the route,
  // trims the line behind me, advances the guide, follows with the camera,
  // detects arrival, and reroutes only after a SUSTAINED detour.
  useEffect(() => {
    const path = pathRef.current;
    if (!route || !me || !path) return;
    const here = project(path, me, hintRef.current);
    hintRef.current = here.seg;
    const rest: [number, number][] = [here.point, ...path.pts.slice(here.seg + 1)];
    if (rest.length >= 2) routeLine.current[1]?.setLatLngs?.(rest);
    const starts = stepStarts(route.steps, path.total);
    const next = upcoming(route.steps, starts, here.dist, path.total);
    const left = remaining(route.distance, route.duration, here.dist);
    setGuide({ text: next.text, distance: next.distance, remainM: left.meters, remainS: left.seconds, index: next.index });
    if (hasArrived(left.meters, here.dist)) {
      if (!arrived) {
        setArrived(true);
        setExpanded(true);
        offSinceRef.current = null;
        releaseNavCamera();
        window.dispatchEvent(new CustomEvent("wump-route-camera", { detail: { follow: false } }));
      }
      return;
    }
    const map = mapRef.current;
    if (map && !navDrag.current && previewStep == null && navViewRef.current !== "overview") {
      // Follow with the nav camera (v1.85.0): POV turns and tilts with the
      // road ahead (bearing read ~55 m up the route, smoothed so corners
      // ease round); north-up follows flat. Before this, the camera only
      // nudged north-up after 25 m travelled.
      const aheadHeading = pointAt(path, Math.min(here.dist + 55, path.total)).heading;
      navBearingRef.current = navViewRef.current === "pov" ? smoothBearing(navBearingRef.current, aheadHeading) : 0;
      engageNavCamera(me, navBearingRef.current);
    }
    const limit = OFF_ROUTE_M[route.mode];
    const now = Date.now();
    offSinceRef.current = here.dist > 30 ? offRouteSince(offSinceRef.current, here.off, limit, now) : null;
    if (offRouteDue(offSinceRef.current, now) && now - rerouteAt.current > 12_000) {
      rerouteAt.current = now;
      offSinceRef.current = null;
      setRerouting(true);
      void directions(route.mode, me).finally(() => setRerouting(false));
    }
    // directions is stable enough for an off-route retry; me is the movement trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, route, arrived, previewStep]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const mark = () => {
      navDrag.current = true;
      if (route) setFollowPaused(true);
    };
    map.on("dragstart", mark);
    return () => map.off?.("dragstart", mark);
  }, [ready, route]);

  // Recenter = resume follow (v1.67.0). It used to re-fetch the whole route;
  // now it just hands the camera back to the navigator.
  useEffect(() => {
    const onRecenter = () => {
      navDrag.current = false;
      setFollowPaused(false);
      setPreviewStep(null);
    };
    window.addEventListener("wump-recenter", onRecenter);
    return () => window.removeEventListener("wump-recenter", onRecenter);
  }, []);

  useEffect(
    () => () => {
      poiMarkers.current.forEach((m) => m.remove());
      selMarker.current?.remove();
      routeLine.current.forEach((l) => l.remove());
      stepMarks.current.forEach((m) => m.remove());
    },
    [],
  );

  const save = async () => {
    if (!sel || !onSavePlace) return;
    setSaving(true);
    await onSavePlace({ name: sel.name, lat: sel.lat, lng: sel.lng, locality: sel.address, source: sel.id.startsWith("tap-") ? "tap" : "map" });
    setSaving(false);
  };

  const cardOf = (): WumpCard | null => {
    if (!sel) return null;
    if (route) {
      const points: [number, number][] = [];
      const from = me ?? center();
      if (from) points.push(from);
      for (const stop of stops) points.push([stop.lat, stop.lng]);
      points.push([sel.lat, sel.lng]);
      if (points.length > 1) return { kind: "route", mode: route.mode, name: sel.name, points };
    }
    return { kind: "place", lat: sel.lat, lng: sel.lng, name: sel.name };
  };

  async function shareHeading() {
    if (!sel || !route) return;
    const from = me ?? center();
    if (!from) return setErr("Allow location to share your heading — no need to go Live");
    try {
      const row = await startHeading({ title: `Heading to ${sel.name}`, lat: sel.lat, lng: sel.lng, name: sel.name });
      await pingHeading(row.id, from[0], from[1], null, Math.max(1, Math.round(route.duration / 60)));
      await navigator.clipboard.writeText(`${window.location.origin}/wump/go/${row.token}`);
      toast("Heading link copied with your ETA", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't start heading", "error");
    }
  }

  async function sendCard() {
    const card = cardOf();
    if (!card) return;
    setShareBusy(true);
    let n = 0;
    for (const id of picked) {
      const { data: conv, error } = await supabase.rpc("get_or_create_dm", { p_user: id });
      if (error || !conv) continue;
      try {
        await sendMessage(conv as string, wumpCardMessage(card));
        n += 1;
      } catch {
        /* this friend is skipped */
      }
    }
    setShareBusy(false);
    setShareOpen(null);
    toast(n ? `Sent to ${n} chat${n === 1 ? "" : "s"}` : "Couldn't send", n ? "success" : "error");
  }

  async function makeMeetup() {
    if (!sel) return;
    setShareBusy(true);
    const row = await wumpCreateMeetup({
      title: sel.name,
      lat: sel.lat,
      lng: sel.lng,
      placeName: sel.address || sel.name,
      invite: [...picked],
    });
    if (row && route) await wumpRsvp(row.id, "going", Math.max(1, Math.round(route.duration / 60)));
    setShareBusy(false);
    setShareOpen(null);
  }

  /** ETA share card (v1.66.0): a plain ETA text into the picked chats, via the normal send path. */
  async function sendEta() {
    if (!sel || !route) return;
    const etaClock = new Date(Date.now() + route.duration * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const text = `🚗 Heading to ${sel.name} — ETA ${etaClock} (${fmtDuration(route.duration)} · ${fmtDistance(route.distance)}${stops.length ? ` · via ${stops.length} stop${stops.length > 1 ? "s" : ""}` : ""})`;
    setShareBusy(true);
    let n = 0;
    for (const id of picked) {
      const { data: conv, error } = await supabase.rpc("get_or_create_dm", { p_user: id });
      if (error || !conv) continue;
      try {
        await sendMessage(conv as string, text);
        n += 1;
      } catch {
        /* this friend is skipped */
      }
    }
    setShareBusy(false);
    setShareOpen(null);
    toast(n ? `ETA sent to ${n} chat${n === 1 ? "" : "s"}` : "Couldn't send", n ? "success" : "error");
  }

  /** Group destination pin (v1.66.0): a meetup at this place, inviting a whole Wump group. */
  async function makeGroupDestination(g: WumpGroup) {
    if (!sel) return;
    setShareBusy(true);
    const members = await bumpGroupMembers(g.id).catch(() => [] as { user_id: string }[]);
    const invite = members.map((m) => m.user_id).filter((id) => id !== meId);
    const row = await wumpCreateMeetup({
      title: sel.name,
      lat: sel.lat,
      lng: sel.lng,
      placeName: sel.address || sel.name,
      invite,
    });
    setShareBusy(false);
    setShareOpen(null);
    toast(row ? `Destination shared with ${g.name} — it lands as a meetup pin for the group` : "Couldn't share the destination", row ? "success" : "error");
  }

  useEffect(() => {
    if (shareOpen === "group" && groups === null) {
      void bumpListGroups().then(setGroups).catch(() => setGroups([]));
    }
  }, [shareOpen, groups]);

  if (!ready) return null;
  return (
    <>
      {/* Walking nav banner (v1.73.0): while you're on foot with the sheet
          collapsed, the next turn floats over the map — no sheet needed. */}
      {route && guide && route.mode === "walk" && !arrived && !expanded && (
        <div className="pointer-events-none absolute inset-x-0 top-[6.4rem] z-30 flex justify-center px-3">
          <div className="flex max-w-md items-center gap-2.5 rounded-2xl bg-[#04140a]/92 px-3.5 py-2.5 text-white shadow-2xl ring-1 ring-emerald-300/40 backdrop-blur">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-400 text-xl text-[#04140a]" aria-hidden>{stepArrow(guide.text).glyph}</span>
            <div className="min-w-0">
              <div className="truncate text-sm font-black">{guide.text}</div>
              <div className="text-[11px] font-semibold text-emerald-200">
                in {fmtDistance(guide.distance)} · {fmtDistance(guide.remainM)} left · {fmtDuration(guide.remainS)}
              </div>
            </div>
            <Footprints className="size-4 shrink-0 text-emerald-300" />
          </div>
        </div>
      )}
      {/* search + categories */}
      <div className={cn("wump-search absolute right-14 left-3 z-20", car ? "top-16" : "top-[3.4rem]")}>
        <div className="relative z-10">
          {car && !findOpen ? (
            <button type="button" onClick={() => setFindOpen(true)} className="inline-flex min-h-14 items-center gap-2 rounded-full bg-white px-5 text-base font-bold text-slate-900 shadow-lg">
              <Search className="size-5" /> Search
            </button>
          ) : (
          <>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={scope === "people" ? "Search friends & people" : scope === "songs" ? "Search Spotify songs" : "Search places"}
            enterKeyHint="search"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            className="h-10 w-full rounded-2xl bg-[#100c18] pr-9 pl-9 text-[16px] text-white shadow-lg ring-1 ring-white/10 outline-none backdrop-blur placeholder:text-white/50 focus:ring-[#00e5ff] sm:text-sm"
          />
          {(q || searching) && (
            <button onClick={() => (setQ(""), setResults([]), setPeople([]), setSongs([]), setPreview(null))} className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:text-slate-600" aria-label="Clear search">
              {searching ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
            </button>
          )}
          {open && (
            <div className="wump-results absolute inset-x-0 top-11 z-10 overflow-hidden rounded-2xl bg-[#100c18] text-white shadow-2xl ring-1 ring-white/10">
              <div className="flex gap-1 border-b border-slate-100 p-1.5">
                {SCOPES.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setScope(sc.id);
                      setPreview(null);
                    }}
                    className={cn("flex flex-1 items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition", scope === sc.id ? "bg-sky-500 text-white" : "text-slate-500 hover:bg-slate-50")}
                  >
                    {sc.id === "places" ? <MapPin className="size-3" /> : sc.id === "people" ? <User className="size-3" /> : <Music2 className="size-3" />} {sc.label}
                  </button>
                ))}
                <button type="button" onClick={() => setOpen(false)} className="grid w-7 place-items-center rounded-xl text-slate-400 hover:bg-slate-50" aria-label="Close results">
                  <X className="size-3.5" />
                </button>
              </div>
              {!hasResults ? (
                <div className="px-3 py-2.5 text-[11px] text-slate-400">
                  {q.trim().length < 2 ? (
                    scope === "places" && (recent.length || recentRoutes.length) ? (
                      <>
                        {recent.length > 0 && (
                          <ul className="-mx-3">
                            <li className="px-3 pb-1 text-[10px] font-bold tracking-wide uppercase">Recent</li>
                            {recent.map((r) => (
                              <li key={`${r.query}-${r.at}`}>
                                <button
                                  type="button"
                                  className="block w-full truncate px-3 py-1.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50"
                                  onClick={() => {
                                    if (r.lat != null && r.lng != null) select({ id: `recent-${r.at}`, name: r.name || r.query, address: null, kind: null, lat: r.lat, lng: r.lng });
                                    else setQ(r.query);
                                  }}
                                >
                                  {r.name || r.query}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        {recentRoutes.length > 0 && (
                          <ul className="-mx-3 mt-1">
                            <li className="px-3 pb-1 text-[10px] font-bold tracking-wide uppercase">Recent routes</li>
                            {recentRoutes.map((r) => (
                              <li key={`rr-${r.at}-${r.to[0]}`}>
                                <button type="button" className="block w-full truncate px-3 py-1.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => replayRecent(r)}>
                                  {r.mode === "drive" ? "🚗" : r.mode === "bike" ? "🚲" : "🚶"} {r.fromName} → <span className="text-white">{r.toName}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    ) : (
                      <p>{scope === "songs" ? "Type a song or artist — tap Set to put it on your profile" : scope === "people" ? "Type a name or @username" : "Type a place, address or category"}</p>
                    )
                  ) : searching ? (
                    "Searching…"
                  ) : (
                    "No results"
                  )}
                </div>
              ) : (
                <ul className="max-h-72 overflow-y-auto py-1">
                  {scope === "places" &&
                    results.map((r) => (
                      <li key={r.id}>
                        <button onClick={() => select(r)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50">
                          <span className="mt-0.5 text-base">📍</span>
                          <span className="min-w-0">
                            <span className="wump-loc block truncate text-sm font-semibold text-white">{r.name}</span>
                            <span className="block truncate text-[11px] text-white/70">{[r.kind, r.address].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  {scope === "people" &&
                    people.map((u) => (
                      <li key={u.user_id} className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-slate-50">
                        <button type="button" onClick={() => (setOpen(false), onOpenPerson?.(u.user_id))} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                          <Avatar userId={u.user_id} size={32} />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-slate-800">
                              {u.display_name || u.username}
                              {u.is_friend && <span className="ml-1.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">Friend</span>}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500">@{u.username}</span>
                          </span>
                        </button>
                        {onMap.has(u.user_id) && onFocusFriend && (
                          <button type="button" onClick={() => (setOpen(false), onFocusFriend(u.user_id))} className="shrink-0 rounded-full bg-sky-500 px-2.5 py-1 text-[10px] font-bold text-white">
                            On map
                          </button>
                        )}
                      </li>
                    ))}
                  {scope === "songs" &&
                    songs.map((t) => (
                      <li key={t.id} className="px-2 py-1">
                        <div className="flex items-center gap-2.5 rounded-xl px-1 py-1 hover:bg-slate-50">
                          <button type="button" onClick={() => setPreview(preview === t.id ? null : t.id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                            {t.image ? <img src={t.image} alt="" className="size-10 shrink-0 rounded-md object-cover" /> : <span className="grid size-10 shrink-0 place-items-center rounded-md bg-slate-100">🎵</span>}
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-slate-800">{t.name}</span>
                              <span className="block truncate text-[11px] text-slate-500">{t.artists}</span>
                            </span>
                          </button>
                          <button type="button" disabled={songBusy === t.id} onClick={() => void setSong(t)} className="shrink-0 rounded-full bg-[#1DB954] px-2.5 py-1 text-[10px] font-bold text-black disabled:opacity-50">
                            {songBusy === t.id ? "…" : "Set"}
                          </button>
                        </div>
                        {preview === t.id && <WumpTrackPlayer url={t.url} className="mt-1" />}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
          </>
          )}
        </div>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pr-1 pb-1 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent_100%)]">
          {NEARBY_CATS.map((c) => (
            <button
              key={c.id}
              onClick={() => void showCat(c.id)}
              className={cn("car-chip flex shrink-0 items-center gap-1 rounded-full font-bold shadow ring-1 backdrop-blur transition", car ? "min-h-12 px-4 text-base" : "px-2.5 py-1 text-[11px]", cat === c.id ? "bg-sky-500 text-white ring-sky-400" : "bg-white/92 text-slate-700 ring-black/5")}
            >
              {catBusy && cat === c.id ? <Loader2 className="size-3 animate-spin" /> : <CyberCatIcon id={c.id} className="size-3.5" />} {c.label}
              {cat === c.id && pois.length > 0 && <span className="opacity-80">· {pois.length}</span>}
            </button>
          ))}
        </div>
        {err && <div className="mt-1 inline-block rounded-xl bg-slate-950/80 px-2.5 py-1 text-[11px] font-semibold text-white">{err}</div>}
        {/* Category results (v1.85.0): the radius the search reached, and the
            places themselves with real distances — not just pins on the map. */}
        {cat && !err && catNote && <div className="mt-1 inline-block rounded-xl bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white/85">{catNote}</div>}
        {cat && pois.length > 0 && (
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pr-1 pb-1 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent_100%)]">
            {pois.slice(0, 12).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => select({ ...p })}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow ring-1 ring-black/5 backdrop-blur"
              >
                <span className="max-w-32 truncate">{p.name}</span>
                {catDistances[p.id] != null && <span className="font-semibold whitespace-nowrap text-sky-600">{fmtDistance(catDistances[p.id])}</span>}
              </button>
            ))}
          </div>
        )}
        {/* Home / Work one-tap directions + recent places (v1.66.0) */}
        {(savedPlaces.some((p) => p.role === "home" || p.role === "work") || recent.some((r) => r.lat != null && r.lng != null)) && (
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pr-1 pb-1 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent_100%)]">
            {savedPlaces
              .filter((p) => p.role === "home" || p.role === "work")
              .map((p) => {
                const d = me ? haversineMeters(me[0], me[1], p.lat, p.lng) : null;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      const target: MapPlace = { id: p.id, name: p.name, address: p.locality, kind: null, lat: p.lat, lng: p.lng };
                      select(target);
                      void directions(mode, carOrigin() ?? me ?? center(), stops, target);
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-[#100c18]/90 px-2.5 py-1 text-[11px] font-bold text-white shadow ring-1 ring-white/15 backdrop-blur"
                  >
                    {p.role === "home" ? "🏠" : "💼"} {p.role === "home" ? "Home" : "Work"}
                    {d != null && <span className="font-semibold text-[#7af6ff]">~{etaMinutes(d)} min est.</span>}
                  </button>
                );
              })}
            {recent
              .filter((r) => r.lat != null && r.lng != null)
              .slice(0, 6)
              .map((r) => (
                <button
                  key={`recent-${r.at}`}
                  type="button"
                  onClick={() => select({ id: `recent-${r.at}`, name: r.name || r.query, address: null, kind: null, lat: r.lat as number, lng: r.lng as number })}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow ring-1 ring-black/5 backdrop-blur"
                >
                  🕘 <span className="max-w-28 truncate">{r.name || r.query}</span>
                </button>
              ))}
          </div>
        )}
      </div>

      {/* selected place / route card */}
      {sel && (
        <div className="wump-place wump-bottom-card absolute inset-x-3 bottom-[7.75rem] z-30 overflow-hidden rounded-2xl bg-[#100c18]/95 text-white shadow-2xl ring-1 ring-white/15 backdrop-blur-md">
          {/* Snap handle (v1.67.0): tap or flick to collapse/expand the sheet. */}
          <div
            role="button"
            aria-label={expanded ? "Collapse panel" : "Expand panel"}
            className="flex w-full cursor-grab touch-none justify-center pt-2 pb-0.5"
            onClick={() => route && setExpanded((v) => !v)}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
              dragYRef.current = e.clientY;
            }}
            onPointerMove={(e) => {
              if (dragYRef.current == null || !route) return;
              const dy = e.clientY - dragYRef.current;
              if (dy < -44) {
                setExpanded(true);
                dragYRef.current = null;
              } else if (dy > 44) {
                setExpanded(false);
                dragYRef.current = null;
              }
            }}
            onPointerUp={() => {
              dragYRef.current = null;
            }}
          >
            <span className="h-1 w-10 rounded-full bg-white/30" />
          </div>
          <div className="flex items-start gap-3 px-3.5 pt-1 pb-3.5">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-lg">📍</div>
            <div className="min-w-0 flex-1">
              <div className="wump-loc truncate text-sm font-bold text-white">{sel.name}</div>
              <div className="mt-0.5 truncate text-[11px] text-white/75">{[sel.kind, sel.address || `${sel.lat.toFixed(4)}, ${sel.lng.toFixed(4)}`].filter(Boolean).join(" · ")}</div>
              {sel.open &&
                (() => {
                  const status = openStatus(sel.open);
                  return status ? (
                    <div className={cn("mt-0.5 truncate text-[11px] font-semibold", status.open ? "text-emerald-300" : "text-rose-300")}>
                      🕑 {status.label} <span className="font-normal text-white/45">· {sel.open}</span>
                    </div>
                  ) : (
                    <div className="mt-0.5 truncate text-[11px] text-emerald-700">🕑 {sel.open}</div>
                  );
                })()}
            </div>
            <button onClick={close} className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>

          {/* Travel mode (v1.67.0): prominent, labelled, persisted. Drive is
              the default — this control is what the router actually gets. */}
          <div className="mx-3.5 mb-2.5 flex rounded-xl bg-white/10 p-1 ring-1 ring-white/10" role="group" aria-label="Travel mode">
            {(
              [
                ["drive", Car, "Drive"],
                ["walk", Footprints, "Walk"],
                ["bike", Bike, "Bike"],
              ] as [Mode, typeof Car, string][]
            ).map(([m, I, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => changeMode(m)}
                aria-pressed={mode === m}
                className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black transition", mode === m ? "bg-[#00e5ff] text-[#041018] shadow" : "text-white/60 hover:text-white")}
              >
                <I className="size-4" /> {label}
              </button>
            ))}
          </div>

          {/* Place details: busy hint, private note, Home/Work role (v1.66.0).
              Hidden while the sheet is collapsed for navigation (v1.67.0). */}
          {(!route || expanded) && (busyHint || matchedSaved || placeNote || noteDraft !== null) && (
            <div className="space-y-1.5 px-3.5 pb-2">
              {busyHint && (
                <p className="rounded-lg bg-violet-400/15 px-2 py-1 text-[11px] font-semibold text-violet-200 ring-1 ring-violet-300/20">
                  🕐 From your check-ins: {busyHint.visits} visit{busyHint.visits === 1 ? "" : "s"} here
                  {busyHint.peakHour != null ? ` · you usually go around ${String(busyHint.peakHour).padStart(2, "0")}:00` : ""}
                </p>
              )}
              {noteDraft === null ? (
                <button type="button" onClick={() => setNoteDraft(placeNote)} className="block w-full rounded-lg bg-white/5 px-2 py-1 text-left text-[11px] font-semibold text-white/75 ring-1 ring-white/10">
                  {placeNote ? `📝 ${placeNote}` : "📝 Add a private note (only on this device)"}
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    autoFocus
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value.slice(0, 280))}
                    placeholder="Gate code, best table, parking tip…"
                    className="min-w-0 flex-1 rounded-lg bg-white/10 px-2 py-1.5 text-[11px] font-semibold text-white outline-none ring-1 ring-white/20 placeholder:text-white/40"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      savePlaceNote(noteKey, noteDraft);
                      setNoteDraft(null);
                      setNoteTick((t) => t + 1);
                    }}
                    className="rounded-lg bg-[#00e5ff] px-2.5 py-1.5 text-[11px] font-black text-[#041018]"
                  >
                    Save
                  </button>
                  <button type="button" onClick={() => setNoteDraft(null)} className="rounded-lg bg-white/10 px-2 py-1.5 text-[11px] font-bold text-white/70">
                    Cancel
                  </button>
                </div>
              )}
              {matchedSaved && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold tracking-wide text-white/45 uppercase">This place is my</span>
                  {(["home", "work", "school"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => void setMatchedRole(matchedRole === r ? null : r)}
                      className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", matchedRole === r ? "bg-[#00e5ff] text-[#041018]" : "bg-white/10 text-white/70")}
                    >
                      {r === "home" ? "🏠 Home" : r === "work" ? "💼 Work" : "🎓 School"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {route && arrived ? (
            /* Arrival (v1.67.0): summary + the three ways to wrap up. */
            <div className="border-t border-white/10 px-3.5 py-2.5">
              <div className="rounded-xl bg-emerald-400 px-3 py-2.5 text-[#04140a]">
                <div className="flex items-center gap-1.5 text-sm font-black">
                  <Flag className="size-4" /> You&rsquo;ve arrived
                </div>
                <div className="mt-0.5 text-[11px] font-semibold">
                  {sel.name} · {fmtDistance(route.distance)}
                  {navStartRef.current ? ` · ${fmtDuration(Math.max(0, Math.round((Date.now() - navStartRef.current) / 1000)))} on the road` : ""}
                </div>
              </div>
              <div className="mt-2 flex gap-1.5">
                {onSavePlace && (
                  <button type="button" disabled={saving} onClick={() => void save()} className="flex-1 rounded-xl bg-white/10 py-2 text-xs font-bold text-white ring-1 ring-white/15 disabled:opacity-60">
                    {saving ? "Saving…" : "Save place"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void addCheckin({ name: sel.name, lat: sel.lat, lng: sel.lng, note: sel.address })
                      .then(() => {
                        toast("Checked in", "success");
                        window.dispatchEvent(new Event("wump-checkins"));
                      })
                      .catch((e: Error) => toast(e.message, "error"));
                  }}
                  className="flex-1 rounded-xl bg-white/10 py-2 text-xs font-bold text-white ring-1 ring-white/15"
                >
                  Check in
                </button>
                <button type="button" onClick={clearRoute} className="flex-1 rounded-xl bg-[#00e5ff] py-2 text-xs font-black text-[#041018]">
                  Done
                </button>
              </div>
            </div>
          ) : route ? (
            <div className="border-t border-white/10 px-3.5 py-2.5">
              {rerouting && (
                <div className="mb-2 flex items-center gap-1.5 rounded-xl bg-amber-300/20 px-3 py-1.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-200/30">
                  <Loader2 className="size-3.5 animate-spin" /> Rerouting…
                </div>
              )}
              {guide && (
                <div className="mb-2 rounded-xl bg-[#00e5ff] px-3 py-2 text-[#041018]">
                  <div className="text-[11px] font-bold uppercase tracking-wide">Next · {fmtDistance(guide.distance)}</div>
                  <div className="flex items-center gap-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#041018]/15 text-xl" aria-hidden>{stepArrow(guide.text).glyph}</span>
                    <div className="text-sm font-black leading-snug">{guide.text}</div>
                  </div>
                  <div className="text-[11px] font-semibold">{fmtDistance(guide.remainM)} left · {fmtDuration(guide.remainS)}</div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-black/20">
                    <div className="h-full rounded-full bg-[#041018]/70 transition-all" style={{ width: `${Math.round(routeProgress(route.distance - guide.remainM, route.distance) * 100)}%` }} />
                  </div>
                </div>
              )}
              {/* Navigation view (v1.85.0): POV follow / north-up follow / free
                  overview — switchable mid-trip, remembered per user. */}
              <div className="mb-2 flex flex-wrap items-center gap-1" role="group" aria-label="Navigation view">
                <span className="mr-0.5 text-[10px] font-bold tracking-wide text-white/45 uppercase">View</span>
                {NAV_VIEW_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={navView === o.id}
                    onClick={() => changeNavView(o.id)}
                    className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 transition", navView === o.id ? "bg-[#00e5ff] text-[#041018] ring-[#00e5ff]" : "bg-white/5 text-white/60 ring-white/15")}
                  >
                    {o.label}
                  </button>
                ))}
                <span className="text-[10px] font-semibold text-white/40">{navView === "pov" ? "Tilted — road ahead points up" : navView === "north" ? "Following with north up" : "Whole route — camera is yours"}</span>
              </div>
              {!me && <p className="mb-2 text-[11px] font-semibold text-white/55">Waiting for GPS… the plan is ready — live guidance starts when your location lands.</p>}
              <div className="flex items-center gap-2">
                <span className="text-lg font-black text-white">{fmtDuration(guide?.remainS ?? route.duration)}</span>
                <span className="text-xs font-semibold text-white/70">{fmtDistance(guide?.remainM ?? route.distance)}</span>
                <span className="text-[11px] font-semibold text-white/55">
                  arrive {new Date(Date.now() + (guide?.remainS ?? route.duration) * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white/70">
                  {route.mode === "walk" ? "🚶 Walking" : route.mode === "bike" ? "🚲 Cycling" : "🚗 Driving"} · {route.steps.length} steps
                </span>
                {route.provider && <span className="text-[10px] font-bold tracking-wide text-white/45 uppercase">{route.provider}</span>}
                <div className="ml-auto flex items-center gap-1">
                  <button type="button" onClick={rerouteNow} disabled={!me || rerouting} title="Reroute from here" aria-label="Reroute from here" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/75 transition hover:bg-white/15 disabled:opacity-40">
                    <RotateCcw className="size-3.5" />
                  </button>
                  <button type="button" onClick={showOverview} title="See the whole route" aria-label="See the whole route" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/75 transition hover:bg-white/15">
                    <Maximize2 className="size-3.5" />
                  </button>
                  {followPaused && (
                    <button type="button" onClick={() => window.dispatchEvent(new Event("wump-recenter"))} title="Follow me again" aria-label="Follow me again" className="grid size-7 place-items-center rounded-full bg-[#00e5ff] text-[#041018]">
                      <LocateFixed className="size-3.5" />
                    </button>
                  )}
                  <button onClick={() => setExpanded((v) => !v)} className="flex items-center gap-0.5 px-1 text-[11px] font-bold text-[#7af6ff]">
                    Steps <ChevronDown className={cn("size-3.5 transition", expanded && "rotate-180")} />
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoice}
                    aria-pressed={voiceOn}
                    title={voiceOn ? "Voice prompts on — tap to mute" : "Voice prompts (spoken turn cues)"}
                    className={cn("grid size-6 shrink-0 place-items-center rounded-full", voiceOn ? "bg-[#00e5ff] text-[#041018]" : "bg-white/10 text-white/70")}
                  >
                    {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                  </button>
                </div>
              </div>
              {/* alternative routes (v1.66.0) — chips stay visible in both snap states (v1.67.0) */}
              {route.alts && route.alts.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white">This route · {fmtDuration(route.duration)}</span>
                  {route.alts.map((alt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => pickAlt(i)}
                      className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-bold text-[#7af6ff] ring-1 ring-white/15 transition hover:bg-white/10"
                    >
                      Alt {i + 1} · {fmtDuration(alt.duration)} · {fmtDistance(alt.distance)}
                      {alt.duration < route.duration ? " · faster" : alt.duration > route.duration ? " · slower" : ""}
                    </button>
                  ))}
                </div>
              )}
              {/* avoid options, drive only (v1.66.0) — expanded sheet only, to keep the collapsed card short */}
              {expanded && route.mode === "drive" && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(["tolls", "highways"] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={avoid.includes(a)}
                      onClick={() => toggleAvoid(a)}
                      className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 transition", avoid.includes(a) ? "bg-[#ff2bd6]/25 text-[#ffd7f6] ring-[#ff2bd6]/50" : "bg-white/5 text-white/60 ring-white/15")}
                    >
                      Avoid {a}
                    </button>
                  ))}
                  {route.avoidNote && <span className="text-[10px] leading-snug text-amber-200/90">{route.avoidNote}</span>}
                </div>
              )}
              {fromCar && tesla ? <p className={cn("mt-1 font-bold text-white/80", car ? "text-base" : "text-xs")}>{arrivalMessage(arrivalCharge(tesla.rangeKm, tesla.battery, route.distance))}</p> : null}
              {expanded && (
                <ol className="mt-2 max-h-36 space-y-0.5 overflow-y-auto text-[12px] text-white/85">
                  {route.steps.map((s, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => previewStepAt(i)}
                        aria-pressed={previewStep === i}
                        className={cn("flex w-full gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-white/5", guide?.index === i && "font-bold text-[#7af6ff]", previewStep === i && "bg-white/10 ring-1 ring-[#00e5ff]/50")}
                      >
                        <span className="w-5 shrink-0 text-center" aria-hidden>{stepArrow(s.text).glyph}</span>
                        <span className="flex-1">{s.text}</span>
                        {s.distance > 0 && <span className="shrink-0 text-white/45">{fmtDistance(s.distance)}</span>}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}

          <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-2.5">
            {/* Travel mode lives in the labelled control under the header now (v1.67.0). */}
            {tesla ? (
              <button
                type="button"
                aria-pressed={fromCar}
                onClick={() => {
                  const next = !fromCar;
                  setFromCar(next);
                  if (next) void directions("drive", [tesla.lat, tesla.lng]);
                  else void directions(mode, me ?? center());
                }}
                className={cn("rounded-xl px-3 font-bold", car ? "min-h-12 text-base" : "h-8 text-[11px]", fromCar ? "bg-[#e11d2e] text-white" : "bg-slate-100 text-slate-700")}
              >
                From car
              </button>
            ) : null}
            <button disabled={routeBusy} onClick={() => void directions()} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60">
              {routeBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Navigation className="size-3.5" />} {route ? "Update" : "Directions"}
            </button>
            {onSavePlace && (
              <button disabled={saving} onClick={() => void save()} className="grid size-10 place-items-center rounded-xl bg-sky-50 text-sky-700 transition hover:bg-sky-100 disabled:opacity-60" aria-label="Save place" title="Save place">
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Bookmark className="size-4" />}
              </button>
            )}
            <a href={externalMapsUrl([sel.lat, sel.lng], sel.name, route?.mode ?? mode, me, stops.map((s) => [s.lat, s.lng] as [number, number]))} target="_blank" rel="noreferrer" className="grid size-10 place-items-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200" aria-label="Open in Apple Maps or Google Maps" title="Open in Maps">
              <ArrowUpRight className="size-4" />
            </a>
          </div>
          {stops.length > 0 && (!route || expanded) && (
            <ul className="space-y-1 border-t border-slate-100 px-3 py-2">
              {stops.map((s, i) => (
                <li key={`${s.id}-${i}`} className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <span className="grid size-4 shrink-0 place-items-center rounded-full bg-sky-100 text-[9px] font-black text-sky-700">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <button type="button" aria-label="Move stop up" disabled={i === 0} onClick={() => moveStop(i, -1)} className="p-0.5 text-slate-400 disabled:opacity-25">
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button type="button" aria-label="Move stop down" disabled={i === stops.length - 1} onClick={() => moveStop(i, 1)} className="p-0.5 text-slate-400 disabled:opacity-25">
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove stop"
                    onClick={() => {
                      const next = stops.filter((_, j) => j !== i);
                      setStops(next);
                      if (route) void directions(mode, carOrigin() ?? me ?? center(), next);
                    }}
                    className="p-0.5 text-slate-400"
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-3 py-2">
            <button
              type="button"
              onClick={() => setStops((cur) => (cur.some((s) => s.id === sel.id) || cur.length >= 4 ? cur : [...cur, sel]))}
              className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700"
            >
              Add stop{stops.length ? ` · ${stops.length}/4` : ""}
            </button>
            {stops.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStops([]);
                  if (route) void directions(mode, carOrigin() ?? me ?? center(), []);
                }}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500"
              >
                Clear stops
              </button>
            )}
            <button type="button" disabled={!route} onClick={() => void shareHeading()} className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 disabled:opacity-40">
              Heading link
            </button>
            <button type="button" onClick={() => setShareOpen(shareOpen === "chat" ? null : "chat")} className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-700">
              Send to chat
            </button>
            <button type="button" onClick={() => setShareOpen(shareOpen === "meetup" ? null : "meetup")} className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
              Meetup
            </button>
            <button type="button" disabled={!route} onClick={() => setShareOpen(shareOpen === "eta" ? null : "eta")} className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 disabled:opacity-40">
              Share ETA
            </button>
            <button type="button" onClick={() => setShareOpen(shareOpen === "group" ? null : "group")} className="rounded-full bg-fuchsia-50 px-2.5 py-1 text-[11px] font-bold text-fuchsia-700">
              Group destination
            </button>
            <button
              type="button"
              onClick={() => {
                void addCheckin({ name: sel.name, lat: sel.lat, lng: sel.lng, note: sel.address })
                  .then(() => {
                    toast("Checked in", "success");
                    window.dispatchEvent(new Event("wump-checkins"));
                  })
                  .catch((e: Error) => toast(e.message, "error"));
              }}
              className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700"
            >
              Check in
            </button>
          </div>
          {shareOpen === "group" && (
            <div className="border-t border-slate-100 px-3 py-2">
              <div className="mb-1 text-[10px] font-bold tracking-wide text-slate-400 uppercase">Share this destination with a group</div>
              {groups === null ? (
                <p className="text-[11px] text-slate-500">Loading groups…</p>
              ) : !groups.length ? (
                <p className="text-[11px] text-slate-500">No Wump groups yet — create one from the Groups tab first.</p>
              ) : (
                <ul className="max-h-28 space-y-1 overflow-y-auto">
                  {groups.map((g) => (
                    <li key={g.id}>
                      <button type="button" disabled={shareBusy} onClick={() => void makeGroupDestination(g)} className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        <span className="truncate">{g.name}</span>
                        <span className="text-slate-400">pin it →</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[10px] text-slate-400">The destination lands as a meetup pin for everyone in the group.</p>
            </div>
          )}
          {shareOpen && shareOpen !== "group" && (
            <div className="border-t border-slate-100 px-3 py-2">
              <div className="mb-1 text-[10px] font-bold tracking-wide text-slate-400 uppercase">
                {shareOpen === "chat" ? "Send this card to a friend" : shareOpen === "eta" ? "Send your ETA to a friend" : "Invite friends to this meetup"}
              </div>
              {!friends.length ? (
                <p className="text-[11px] text-slate-500">Add friends first. Only people you already share with can be invited.</p>
              ) : (
                <ul className="max-h-28 space-y-1 overflow-y-auto">
                  {friends.map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() =>
                          setPicked((cur) => {
                            const next = new Set(cur);
                            if (next.has(id)) next.delete(id);
                            else next.add(id);
                            return next;
                          })
                        }
                        className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <span className="truncate">{profiles[id]?.display_name || profiles[id]?.username || "Friend"}</span>
                        <span>{picked.has(id) ? "✓" : ""}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={shareBusy || !picked.size}
                onClick={() => void (shareOpen === "chat" ? sendCard() : shareOpen === "eta" ? sendEta() : makeMeetup())}
                className="mt-2 w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                {shareBusy ? "Sending…" : shareOpen === "chat" ? "Send card" : shareOpen === "eta" ? "Send ETA" : "Create meetup"}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
