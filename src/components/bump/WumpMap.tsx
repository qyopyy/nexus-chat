"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  BookmarkPlus,
  Car,
  Compass,
  Crown,
  Crosshair,
  Gamepad2,
  Layers,
  LogOut,
  Lock,
  Wifi,
  LocateFixed,
  Minus,
  Pause,
  Play,
  Plus,
  MessageCircle,
  MapPin,
  Radio,
  Ruler,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { watchBattery, type BumpNearby } from "@/lib/bump";
import {
  wumpAvatarIcon,
  wumpPlaceIcon,
  type LCircle,
  type LMap,
  type LeafletNS,
  type WumpMapStyle,
  WUMP_STYLE_LABEL,
} from "@/lib/geo";
import { loadWumpGl, newWumpGlMap } from "@/lib/wumpGl";
import { pinAgeSeconds, pinIsLive, wumpBasemapCredit } from "@/lib/wumpMapStyle";
import { cameraMovedEnough, closestNearby, nearbyMeetLine, nearbyWalkMinutes, presenceBubble } from "@/lib/wumpPresence";
import WumpMapTools from "./WumpMapTools";
import WumpLiveWith from "./WumpLiveWith";
import { useWumpPlus, wumpPlusStyles, PLUS_GOLD, type WumpPlusStyle } from "@/lib/wumpPlus";
import { effectiveLook, useWumpLook, wumpTheme } from "@/lib/wumpLook";
import { formatMeters } from "@/lib/location";
import { CAR_MODE_EVENT } from "@/lib/carMode";
import { useCarMode } from "@/lib/useCarMode";
import { useTeslaMapPins, useTeslaVehicles } from "@/components/tesla/TeslaMapPins";
import { modelChoices, pickCars, readTeslaChoice, writeTeslaChoice, type TeslaModelId } from "@/lib/teslaFleet";
import WumpTeslaCard from "@/components/tesla/WumpTeslaCard";
import { pathMeters, tripFitMessage, tripFitsRange } from "@/lib/wumpTesla";
import { wumpGeocode, wumpPlaceShort } from "@/lib/wumpGeocode";
import type { WumpSavedPlace } from "@/lib/wumpPlaces";
import { wumpProfileUrl } from "@/lib/wumpPlaces";
import { NUDGE_EMOJI, NUDGE_LABEL, wumpCreateMeetup, wumpFriendTrail, wumpListMeetups, wumpMyTrail, wumpRoleEmoji, wumpRsvp, wumpShareEta, type WumpMeetup, type WumpNudgeKind } from "@/lib/wumpTogether";
import { addCheckin, myCheckins, startLiveShare, type CheckIn } from "@/lib/wumpLive";
import { cyberToMapStyle, effectiveCyberStyle, formatArea, haversineMeters, loadCyberSettings, newBeacon, polygonAreaM2, shareViewText, type CyberStyle } from "@/lib/wumpCyber";
import { getRoute, nearbyPlaces, type WumpPoi } from "@/lib/wumpMapApi";
import { clearParked, loadParked, saveParked, type ParkedPin } from "@/lib/wumpParked";
import { addPhotoPin } from "@/lib/wumpPhotoPins";
import { metersPerPixel, scaleBar } from "@/lib/wumpMega";
import { freshPin, motionClass, prefersReducedMotion, shortPlace, trailEventName } from "@/lib/hundred";
import { hangoutGroup, hangoutTitle, knownBatteryPct, metersBetween, type WumpShareMode } from "@/lib/wumpEdge";
import { formatWumpSpeed, wumpDistanceLabel } from "@/lib/wumpUnits";
import { accuracyLabel, fixQuality, fixQualityLabel, splitTrail, trailShouldBreak } from "@/lib/wumpFix";
import { loadMyMoji, mojiFromId, mojiSvg, saveMyMoji, MOJI_HAIRS, MOJI_SKINS, type WumpMoji } from "@/lib/wumpMoji";
import { WALKER_OUTFITS, buyOutfit, loadWalker, nextRank, noteWalk, rankForXp, saveWalker, type WalkerState } from "@/lib/wumpWalker";
import WumpArcade from "./WumpArcade";
import WumpCarDesk from "./WumpCarDesk";
import WumpFindPanel from "./WumpFindPanel";
import { myDevices } from "@/lib/locator";
import { listItems } from "@/lib/nexusItems";
import { collectFindPins, findPinColor, type FindPin } from "@/lib/wumpFind";
import WumpAlertToggles from "./WumpAlertToggles";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";

type MarkerHandle = {
  remove: () => void;
  setLatLng?: (c: [number, number]) => void;
  getLatLng?: () => { lat: number; lng: number };
  setIcon?: (icon: unknown) => void;
  on?: (ev: string, fn: () => void) => void;
};

type TapSave = {
  lat: number;
  lng: number;
  name: string;
  locality: string | null;
};

function ageLabel(ageSec?: number | null) {
  if (ageSec == null || !Number.isFinite(ageSec)) return null;
  if (ageSec < 20) return "now";
  if (ageSec < 60) return `${Math.round(ageSec)}s`;
  if (ageSec < 3600) return `${Math.round(ageSec / 60)}m`;
  return `${Math.round(ageSec / 3600)}h`;
}

/** Live OpenStreetMap / CARTO map with real friend pins (Zenly-style chrome on top). */
export default function WumpMap({
  me,
  myLat,
  myLng,
  myHeading,
  mySpeed,
  myAccuracy,
  myPlaceName,
  myUsername,
  nearby,
  live,
  viewsToday,
  placesCount,
  savedPlaces = [],
  explorePercent = 0,
  exploreLocal = 0,
  exploreTotal = 0,
  exploreAll = 0,
  playing,
  onTogglePlay,
  onOpenPerson,
  onOpenProfilePage,
  onSearch,
  onFriends,
  onScratch,
  onPlaces,
  onGoLive,
  onSavePlace,
  onMessagePerson,
  onQuickChat,
  onFocusChange,
  onUpgradePlus,
  onEditProfile,
  onQuit,
  onNudge,
  nudgeBurst,
  openPin,
  locationNote,
  edge = false,
  shareMode = "precise",
  onShareMode,
  focusRequest = null,
  hiddenFriends = [],
  onToggleFriendHide,
}: {
  me: string | null;
  myLat: number | null;
  myLng: number | null;
  myHeading?: number | null;
  mySpeed?: number | null;
  myAccuracy?: number | null;
  myPlaceName?: string | null;
  myUsername?: string | null;
  nearby: BumpNearby[];
  live: boolean;
  viewsToday: number;
  placesCount: number;
  savedPlaces?: WumpSavedPlace[];
  explorePercent?: number;
  exploreLocal?: number;
  exploreTotal?: number;
  exploreAll?: number;
  playing: boolean;
  onTogglePlay: () => void;
  onOpenPerson: (id: string) => void;
  onOpenProfilePage?: (username: string) => void;
  onSearch: () => void;
  onFriends?: () => void;
  onScratch: () => void;
  onPlaces: () => void;
  onGoLive?: () => void;
  onSavePlace?: (place: { name: string; lat: number; lng: number; locality?: string | null; source: "map" | "live" | "tap" }) => void | Promise<void>;
  onMessagePerson?: (id: string) => void;
  onQuickChat?: (id: string, text: string) => void;
  /** "Live with" a friend started / stopped — lets the hub poll faster */
  onFocusChange?: (id: string | null) => void;
  onUpgradePlus?: () => void;
  onEditProfile?: () => void;
  onQuit?: () => void;
  onNudge?: (id: string, kind: WumpNudgeKind) => void;
  /** Latest incoming nudge, shown as a floating emoji. */
  nudgeBurst?: { id: number; emoji: string; fromId?: string } | null;
  /** Opened from a chat card or ?pin=lat,lng. */
  openPin?: { lat: number; lng: number; name?: string | null } | null;
  /** Shown on the map when the car browser cannot share a position. */
  locationNote?: string | null;
  /** Standalone shell: the map is the whole screen and the dock floats on top. */
  edge?: boolean;
  shareMode?: WumpShareMode;
  onShareMode?: (mode: WumpShareMode) => void;
  focusRequest?: string | null;
  hiddenFriends?: string[];
  onToggleFriendHide?: (id: string, hide: boolean) => void;
}) {
  const car = useCarMode();
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const LRef = useRef<LeafletNS | null>(null);
  const setStyleRef = useRef<((s: WumpMapStyle) => void) | null>(null);
  const markersRef = useRef<Map<string, MarkerHandle>>(new Map());
  const placeMarkersRef = useRef<Map<string, MarkerHandle>>(new Map());
  const savedMarkersRef = useRef<Map<string, MarkerHandle>>(new Map());
  const findMarkersRef = useRef<Map<string, MarkerHandle>>(new Map());
  const accuracyRef = useRef<LCircle | null>(null);
  const trailRef = useRef<{ remove: () => void; setLatLngs?: (c: [number, number][]) => void } | null>(null);
  const trailPts = useRef<[number, number][]>([]);
  const histSegs = useRef<{ remove: () => void }[]>([]);
  const friendSegs = useRef<{ remove: () => void }[]>([]);
  const histRef = useRef<{ remove: () => void; setLatLngs?: (c: [number, number][]) => void } | null>(null);
  const friendTrailRef = useRef<{ remove: () => void; setLatLngs?: (c: [number, number][]) => void } | null>(null);
  const meetupMarks = useRef<MarkerHandle[]>([]);
  const followRef = useRef(true);
  const userPannedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [, setUnitsTick] = useState(0);
  useEffect(() => {
    const bump = () => setUnitsTick((n) => n + 1);
    window.addEventListener("wump-units", bump);
    return () => window.removeEventListener("wump-units", bump);
  }, []);
  const teslaCars = useTeslaVehicles(ready);
  const [teslaChoice, setTeslaChoice] = useState<{ type: TeslaModelId | "all"; id: string }>({ type: "all", id: "" });
  useEffect(() => {
    const read = () => setTeslaChoice(readTeslaChoice());
    read();
    window.addEventListener("storage", read);
    window.addEventListener("nx-tesla-choice", read);
    return () => {
      window.removeEventListener("storage", read);
      window.removeEventListener("nx-tesla-choice", read);
    };
  }, []);
  const teslaGarage = useMemo(() => pickCars(teslaCars, teslaChoice.type, teslaChoice.id), [teslaCars, teslaChoice]);
  const teslaType = teslaChoice.type !== "all" && teslaCars.some((item) => item.model === teslaChoice.type) ? teslaChoice.type : "all";
  useTeslaMapPins(mapRef, LRef, ready, car, teslaGarage.cars, teslaGarage.selected?.id || "");
  const teslaOnMap = teslaChoice.id
    ? teslaGarage.selected
    : teslaGarage.cars.find((item) => item.lat != null && item.lng != null) || teslaGarage.selected;
  function chooseTeslaType(next: TeslaModelId | "all") {
    const id = pickCars(teslaCars, next, teslaChoice.id).selected?.id || "";
    writeTeslaChoice(next, id);
    setTeslaChoice({ type: next, id });
  }
  function chooseTeslaCar(id: string) {
    writeTeslaChoice(teslaType, id);
    setTeslaChoice({ type: teslaType, id });
  }
  const [mapEpoch, setMapEpoch] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  // A route is live in the tools sheet (v1.67.0): declutter the pins.
  const [routeActive, setRouteActive] = useState(false);
  useEffect(() => {
    const onRoute = (e: Event) => setRouteActive(!!(e as CustomEvent<{ active?: boolean }>).detail?.active);
    window.addEventListener("wump-route-active", onRoute);
    return () => window.removeEventListener("wump-route-active", onRoute);
  }, []);
  useEffect(() => {
    const onStyle = (ev: Event) => {
      const next = (ev as CustomEvent).detail as WumpMapStyle;
      if (next && next in WUMP_STYLE_LABEL) setMapStyle(next);
    };
    window.addEventListener("wump-map-style", onStyle);
    return () => window.removeEventListener("wump-map-style", onStyle);
  }, []);
  const [mapStyle, setMapStyle] = useState<WumpMapStyle>(() => {
    try {
      // v1.65.2: back to the white map by default. Two persisted sources can
      // hold a dark style the user never explicitly picked:
      //  - a saved cyber-settings record is the current settings system and
      //    wins (loadCyberSettings migrates untouched v1.65.0 defaults to
      //    Daylight itself);
      //  - the legacy "wump-map-style" key was auto-written by the v1.65.0
      //    cyber bridge on every style application ("dark"/"hybrid"), so a
      //    one-time reset drops exactly those two values; an explicit legacy
      //    pick (streets/satellite/outdoors) is respected.
      if (localStorage.getItem("nexus.wump.cyber.v1") != null) {
        return cyberToMapStyle(effectiveCyberStyle(loadCyberSettings()));
      }
      let v = localStorage.getItem("wump-map-style") as WumpMapStyle | null;
      if (!localStorage.getItem("nexus.wump.style-reset.v1")) {
        localStorage.setItem("nexus.wump.style-reset.v1", "1");
        if (v === "dark" || v === "hybrid") {
          localStorage.removeItem("wump-map-style");
          v = null;
        }
      }
      if (v && v in WUMP_STYLE_LABEL) return v;
    } catch {
      /* fall through to the cyber default */
    }
    // Default (v1.65.2): the white Daylight streets map. The neon presets
    // stay one tap away in the Wump settings sheet.
    return cyberToMapStyle(effectiveCyberStyle(loadCyberSettings()));
  });
  const [cyberStyle, setCyberStyle] = useState<CyberStyle>(() => effectiveCyberStyle(loadCyberSettings()));
  // Accessibility (v1.66.0): larger pins + high-contrast labels from the cyber settings sheet.
  const [cyberA11y, setCyberA11y] = useState(() => {
    const s = loadCyberSettings();
    return { large: !!s.largePins, contrast: !!s.contrastLabels };
  });
  useEffect(() => {
    const onSettings = () => {
      const s = loadCyberSettings();
      setCyberA11y({ large: !!s.largePins, contrast: !!s.contrastLabels });
    };
    window.addEventListener("wump-cyber-settings", onSettings);
    return () => window.removeEventListener("wump-cyber-settings", onSettings);
  }, []);
  const [quickMenu, setQuickMenu] = useState<{ lat: number; lng: number } | null>(null);
  const beaconMark = useRef<MarkerHandle | null>(null);
  const beaconTimerRef = useRef<number | null>(null);
  const heatMarks = useRef<{ remove: () => void }[]>([]);
  const [styleMenu, setStyleMenu] = useState(false);
  const [layers, setLayers] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("wump-map-layers") || "") as { friends?: boolean; checkins?: boolean; saved?: boolean; find?: boolean; transit?: boolean };
      return { friends: raw.friends !== false, checkins: raw.checkins !== false, saved: raw.saved !== false, find: raw.find !== false, transit: raw.transit === true };
    } catch {
      return { friends: true, checkins: true, saved: true, find: true, transit: false };
    }
  });
  const [measuring, setMeasuring] = useState(false);
  const measureRef = useRef(false);
  const [measurePts, setMeasurePts] = useState<[number, number][]>([]);
  const measureLine = useRef<{ remove: () => void } | null>(null);
  const [bearing, setBearing] = useState(0);
  // Transit layer (v1.73.0): stops around the map center from the existing
  // nearby endpoint, refreshed as the camera settles.
  const [transitStops, setTransitStops] = useState<WumpPoi[]>([]);
  const transitMarks = useRef<Map<string, MarkerHandle>>(new Map());
  const transitFetchRef = useRef<{ lat: number; lng: number } | null>(null);
  // Parked-here pin (v1.73.0): device-local, from the wumpParked store.
  const [parked, setParked] = useState<ParkedPin | null>(() => loadParked());
  const parkedMark = useRef<MarkerHandle | null>(null);
  const [checkins, setCheckins] = useState<CheckIn[]>([]);
  const checkinMarks = useRef<MarkerHandle[]>([]);
  const [shownPath, setShownPath] = useState<[number, number][] | null>(null);
  const tripNote = !teslaOnMap || !shownPath || shownPath.length < 2 ? null : tripFitMessage(tripFitsRange(pathMeters(shownPath), teslaOnMap.rangeKm), teslaOnMap.name);
  const shownLine = useRef<{ remove: () => void } | null>(null);
  const [meetups, setMeetups] = useState<WumpMeetup[]>([]);
  const [activeMeetup, setActiveMeetup] = useState<string | null>(null);
  const appliedPin = useRef("");
  const [, setTapPlace] = useState<string | null>(null);
  const [tapSave, setTapSave] = useState<TapSave | null>(null);
  const [saving, setSaving] = useState(false);
  const [resolvedMine, setResolvedMine] = useState<string | null>(null);
  const profiles = useApp((s) => s.profiles);
  const plus = useWumpPlus();
  const look = effectiveLook(useWumpLook(), !!plus?.active);
  const theme = wumpTheme(look.theme);
  const iconKeys = useRef<Map<string, string>>(new Map());
  const anims = useRef<Map<string, number>>(new Map());
  const [plusStyles, setPlusStyles] = useState<Record<string, WumpPlusStyle>>({});
  const [withId, setWithId] = useState<string | null>(null);
  const [myBattery, setMyBattery] = useState<number | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [fogOn, setFogOn] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [burst, setBurst] = useState<{ id: number; emoji: string } | null>(null);
  const [reactId, setReactId] = useState<string | null>(null);
  const [clusterIds, setClusterIds] = useState<string[]>([]);
  const [basemapFallback, setBasemapFallback] = useState(false);
  const [meetBusy, setMeetBusy] = useState(false);
  const [arcade, setArcade] = useState(false);
  const [carDesk, setCarDesk] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findPins, setFindPins] = useState<FindPin[]>([]);
  const [mojiOpen, setMojiOpen] = useState(false);
  const [myMoji, setMyMoji] = useState<WumpMoji | null>(null);
  const [walker, setWalker] = useState<WalkerState | null>(null);
  useEffect(() => {
    if (me) setMyMoji(loadMyMoji(me));
    setWalker(loadWalker());
    const reload = () => {
      if (me) setMyMoji(loadMyMoji(me));
      setWalker(loadWalker());
    };
    window.addEventListener("wump-moji", reload);
    return () => window.removeEventListener("wump-moji", reload);
  }, [me]);
  useEffect(() => {
    if (!live || myLat == null || myLng == null) return;
    const result = noteWalk({ lat: myLat, lng: myLng, at: Date.now() });
    if (result.xp > 0 || result.rankUp) {
      setWalker(result.state);
      if (result.rankUp) toast(`${result.rankUp.name} · +${result.coins} coins`, "success");
    }
  }, [live, myLat, myLng]);
  const PLUS_STYLES: WumpMapStyle[] = ["satellite", "hybrid", "outdoors", "cycling", "terrain"];
  const visibleNearby = nearby.filter((n) => !hiddenFriends.includes(n.user_id));

  const focusFriend = (id: string | null) => {
    setWithId(id);
    if (id) {
      followRef.current = false;
      setFollow(false);
      const map = mapRef.current;
      const row = nearby.find((n) => n.user_id === id);
      if (map && row) {
        const zoom = Math.max(map.getZoom?.() ?? 16, 16);
        if (!prefersReducedMotion() && map.flyTo) map.flyTo([row.lat, row.lng], zoom, { duration: 0.75 });
        else map.setView([row.lat, row.lng], zoom);
      }
    }
  };
  const focusFriendRef = useRef(focusFriend);
  focusFriendRef.current = focusFriend;
  const reactFriendRef = useRef<(id: string) => void>(() => {});
  reactFriendRef.current = (id: string) => {
    setReactId(id);
    setClusterIds([]);
  };
  const openPersonRef = useRef(onOpenPerson);
  openPersonRef.current = onOpenPerson;
  const openProfileRef = useRef(onOpenProfilePage);
  openProfileRef.current = onOpenProfilePage;
  useEffect(() => {
    onFocusChange?.(withId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withId]);

  useEffect(() => {
    if (focusRequest) focusFriend(focusRequest);
    // focusFriend closes over the latest map; the id is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  useEffect(() => watchBattery((n) => setMyBattery(knownBatteryPct(n))), []);

  useEffect(() => {
    if (!me) {
      setFindPins([]);
      return;
    }
    let off = false;
    const load = () => {
      void Promise.all([myDevices().catch(() => []), listItems().catch(() => [])]).then(([devices, items]) => {
        if (!off) setFindPins(collectFindPins(devices, items));
      });
    };
    load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      load();
    }, 45_000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      off = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [me, findOpen]);

  // Wump Plus cosmetics (emoji pins, colors) for everyone on the map
  const nearbyKey = nearby.map((n) => n.user_id).sort().join(",");
  useEffect(() => {
    const ids = nearbyKey ? nearbyKey.split(",") : [];
    if (!ids.length) return;
    let off = false;
    void wumpPlusStyles(ids).then((r) => {
      if (!off) setPlusStyles(r);
    });
    return () => {
      off = true;
    };
  }, [nearbyKey]);

  // Opt-in server trail (fuzzed pin history) + friend trail while Live-with + meetup pins.
  useEffect(() => {
    if (!ready) return;
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    let off = false;
    const drawSegments = (
      bucket: typeof histSegs,
      pts: [number, number][],
      style: Record<string, unknown>,
    ) => {
      bucket.current.forEach((line) => line.remove());
      bucket.current = splitTrail(pts).map((seg) => L.polyline(seg, style).addTo(map) as { remove: () => void });
    };
    const pullMine = async () => {
      if (!live) {
        histSegs.current.forEach((line) => line.remove());
        histSegs.current = [];
        histRef.current?.remove();
        histRef.current = null;
        return;
      }
      const rows = await wumpMyTrail(24);
      if (off) return;
      drawSegments(
        histSegs,
        rows.map((p) => [p.lat, p.lng] as [number, number]),
        { color: "#0284c7", weight: 3, opacity: 0.45, dashArray: "6 8", lineCap: "round" },
      );
    };
    const pullFriend = async () => {
      if (!withId) {
        friendSegs.current.forEach((line) => line.remove());
        friendSegs.current = [];
        friendTrailRef.current?.remove();
        friendTrailRef.current = null;
        return;
      }
      const rows = await wumpFriendTrail(withId, 6);
      if (off) return;
      drawSegments(
        friendSegs,
        rows.map((p) => [p.lat, p.lng] as [number, number]),
        { color: "#facc15", weight: 3, opacity: 0.8, lineCap: "round" },
      );
    };
    const pullMeetups = async () => {
      const rows = await wumpListMeetups();
      if (off) return;
      meetupMarks.current.forEach((m) => m.remove());
        meetupMarks.current = rows.map((m) => {
          const marker = L.marker([m.lat, m.lng], {
            icon: L.divIcon({
              className: "",
              iconSize: [28, 28],
              iconAnchor: [14, 28],
              html: `<div style="line-height:0;text-align:center;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))" title="${m.title.replace(/[&<>"']/g, "")}"><svg width="26" height="26" viewBox="0 0 24 24" fill="#f43f5e" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3" fill="#fff" stroke="none"/></svg>${m.my_eta_min ? `<div style="margin-top:-2px;font:700 10px system-ui;color:#fff;text-shadow:0 1px 2px #000">${m.my_eta_min}m</div>` : ""}</div>`,
            }),
          }).addTo(map);
          marker.on?.("click", () => setActiveMeetup(m.id));
          return marker;
        });
        setMeetups(rows);
    };
    void pullMine();
    void pullFriend();
    void pullMeetups();
    const onMeet = () => void pullMeetups();
    const onTrail = () => void pullMine();
    window.addEventListener("wump-meetups", onMeet);
    window.addEventListener(trailEventName(), onTrail);
    const t = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void pullMine();
      void pullFriend();
      void pullMeetups();
    }, 60_000);
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      void pullMine();
      void pullFriend();
      void pullMeetups();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      off = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("wump-meetups", onMeet);
      window.removeEventListener(trailEventName(), onTrail);
      histRef.current?.remove();
      histRef.current = null;
      friendTrailRef.current?.remove();
      friendTrailRef.current = null;
      histSegs.current.forEach((line) => line.remove());
      histSegs.current = [];
      friendSegs.current.forEach((line) => line.remove());
      friendSegs.current = [];
      meetupMarks.current.forEach((m) => m.remove());
      meetupMarks.current = [];
    };
  }, [ready, live, withId, LRef, mapRef]);

  // Plus-only map styles fall back when Plus isn't active
  useEffect(() => {
    if (plus && !plus.active && PLUS_STYLES.includes(mapStyle)) setMapStyle("streets");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plus?.active, mapStyle]);

  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  useEffect(() => {
    const bump = () => setMapEpoch((n) => n + 1);
    window.addEventListener(CAR_MODE_EVENT, bump);
    return () => window.removeEventListener(CAR_MODE_EVENT, bump);
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let cancelled = false;
    void (async () => {
      try {
        const L = await loadWumpGl();
        if (cancelled || !wrapRef.current) return;
        LRef.current = L;
        const center: [number, number] = myLat != null && myLng != null ? [myLat, myLng] : [47.4979, 19.0402];
        const { map, setStyle } = await newWumpGlMap(wrapRef.current, center, myLat != null ? 15 : 12, mapStyle);
        if (cancelled) {
          map.remove();
          return;
        }
        mapRef.current = map;
        setStyleRef.current = setStyle;
        const markPanned = () => {
          userPannedRef.current = true;
          followRef.current = false;
          setFollow(false);
        };
        const placeAt = (lat: number, lng: number) => {
          if (measureRef.current) {
            setMeasurePts((pts) => [...pts, [lat, lng] as [number, number]].slice(-24));
            return;
          }
          setTapPlace("Looking up…");
          setTapSave(null);
          void wumpGeocode(lat, lng).then((p) => {
            const name = wumpPlaceShort(p) || p?.display || "Unknown place";
            setTapPlace(name);
            setTapSave({
              lat,
              lng,
              name,
              locality: p?.locality || p?.city || null,
            });
          });
        };
        map.on("dragstart", markPanned);
        map.on("zoomstart", markPanned);
        map.on("click", (e) => placeAt(e.latlng.lat, e.latlng.lng));
        map.on("longpress", (e) => setQuickMenu({ lat: e.latlng.lat, lng: e.latlng.lng }));
        map.on("rotate", () => setBearing(map.getBearing?.() ?? 0));
        setReady(true);
        requestAnimationFrame(() => map.invalidateSize());
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Map failed to load");
      }
    })();
    return () => {
      cancelled = true;
      for (const m of markersRef.current.values()) m.remove();
      markersRef.current.clear();
      for (const m of placeMarkersRef.current.values()) m.remove();
      placeMarkersRef.current.clear();
      for (const m of savedMarkersRef.current.values()) m.remove();
      savedMarkersRef.current.clear();
      for (const m of findMarkersRef.current.values()) m.remove();
      findMarkersRef.current.clear();
      accuracyRef.current?.remove();
      accuracyRef.current = null;
      trailRef.current?.remove();
      trailRef.current = null;
      histSegs.current.forEach((line) => line.remove());
      histSegs.current = [];
      friendSegs.current.forEach((line) => line.remove());
      friendSegs.current = [];
      for (const a of anims.current.values()) cancelAnimationFrame(a);
      anims.current.clear();
      iconKeys.current.clear();
      try {
        mapRef.current?.remove();
      } catch {
        /* already torn down */
      }
      mapRef.current = null;
    };
    // Recreate only when car layout toggles so one-finger pan replaces ctrl+scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapEpoch]);

  useEffect(() => {
    if (!ready || !setStyleRef.current) return;
    setStyleRef.current(mapStyle);
    try {
      localStorage.setItem("wump-map-style", mapStyle);
    } catch {
      /* private mode */
    }
  }, [ready, mapStyle]);

  // Resize when container settles
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const t = setTimeout(() => mapRef.current?.invalidateSize(), 80);
    return () => clearTimeout(t);
  }, [ready, live, nearby.length, savedPlaces.length]);

  // Sync pins + accuracy + trail
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L || !ready) return;

    // The map's own rotation, in the same 6° steps the icon keys use. DOM
    // markers don't rotate with a GL map, so heading cones are drawn in
    // screen space and must be corrected by this (v1.85.0) — otherwise a
    // heading-up navigation camera makes every arrow point the wrong way.
    const mapBearing = ((Math.round(bearing / 6) * 6) % 360 + 360) % 360;

    const want = new Set<string>();
    const upsert = (
      id: string,
      lat: number,
      lng: number,
      opts: {
        color: string;
        initial: string;
        me?: boolean;
        label?: string;
        place?: string | null;
        username?: string | null;
        heading?: number | null;
        stale?: boolean;
        emoji?: string | null;
        plus?: boolean;
        focus?: boolean;
        arrow?: "classic" | "arrow" | "beam" | "orb" | "ghost" | "comet";
        large?: boolean;
        badges?: string[];
        face?: string | null;
        bubble?: string | null;
        title?: string;
      },
    ) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
      want.add(id);
      // Heading jitter → only re-render the icon when it turns ≥ 6°. The
      // heading is first corrected by the map bearing (see above).
      const rawHeading = opts.heading != null && Number.isFinite(opts.heading) ? opts.heading : null;
      const effHeading = rawHeading != null ? (((rawHeading - mapBearing) % 360) + 360) % 360 : null;
      const heading = effHeading != null ? Math.round(effHeading / 6) * 6 : null;
      const o = { ...opts, heading, large: opts.large || cyberA11y.large, contrast: cyberA11y.contrast };
      const key = JSON.stringify(o);
      const existing = markersRef.current.get(id);
      if (existing?.setLatLng) {
        if (iconKeys.current.get(id) !== key) {
          existing.setIcon?.(wumpAvatarIcon(L, o));
          iconKeys.current.set(id, key);
        }
        const marker = existing;
        const cur = marker.getLatLng?.();
        const prev = anims.current.get(id);
        if (prev) cancelAnimationFrame(prev);
        const far = cur ? Math.abs(cur.lat - lat) + Math.abs(cur.lng - lng) > 0.05 : true;
        if (cur && !far) {
          const t0 = performance.now();
          const dur = 650;
          const from = { lat: cur.lat, lng: cur.lng };
          const tick = (t: number) => {
            const k = Math.min(1, (t - t0) / dur);
            const e = 1 - (1 - k) ** 3;
            marker.setLatLng?.([from.lat + (lat - from.lat) * e, from.lng + (lng - from.lng) * e]);
            if (k < 1) anims.current.set(id, requestAnimationFrame(tick));
            else anims.current.delete(id);
          };
          anims.current.set(id, requestAnimationFrame(tick));
        } else {
          existing.setLatLng([lat, lng]);
        }
        return;
      }
      existing?.remove();
      iconKeys.current.set(id, key);
      const marker = L.marker([lat, lng], { icon: wumpAvatarIcon(L, o), cluster: !opts.me, wumpId: id, title: opts.title || opts.initial }).addTo(map) as unknown as MarkerHandle;
      marker.on?.("click", () => {
        if (opts.me) {
          if (opts.username) openProfileRef.current?.(opts.username);
          return;
        }
        setReactId(null);
        focusFriendRef.current(id);
      });
      if (!opts.me) {
        marker.on?.("longpress", () => reactFriendRef.current(id));
      }
      markersRef.current.set(id, marker);
    };

    if (live && myLat != null && myLng != null && me) {
      const name = profiles[me]?.display_name || profiles[me]?.username || "You";
      const place = shortPlace(myPlaceName || resolvedMine, 28);
      const mineBattery = knownBatteryPct(myBattery);
      upsert(me, myLat, myLng, {
        color: plus?.active && plus.pin_color ? plus.pin_color : theme.pin,
        emoji: plus?.active ? plus.pin_emoji : null,
        plus: !!plus?.active,
        arrow: shareMode === "ghost" ? "ghost" : look.arrow,
        initial: name.slice(0, 1),
        me: true,
        place,
        username: null,
        heading: myHeading ?? null,
        large: car,
        face: plus?.pin_emoji ? null : mojiSvg(myMoji || mojiFromId(me)),
        badges: [
          mineBattery != null ? `${mineBattery}%` : "",
          formatWumpSpeed(mySpeed) ?? "",
          shareMode === "ghost" ? "Ghost" : shareMode === "frozen" ? "Frozen" : shareMode === "blurred" ? "Blurred" : "",
        ].filter(Boolean),
      });

      // Accuracy ring uses the real GPS radius so a weak fix is visible.
      const quality = fixQuality(myAccuracy);
      const r =
        shareMode === "ghost"
          ? 0
          : shareMode === "blurred"
            ? 1000
            : Math.max(8, Math.min(myAccuracy ?? 28, 420));
      const circleMode = `${shareMode}:${quality}`;
      if (accuracyRef.current && (accuracyRef.current as { mode?: string }).mode !== circleMode) {
        accuracyRef.current.remove();
        accuracyRef.current = null;
      }
      if (r <= 0) {
        accuracyRef.current?.remove();
        accuracyRef.current = null;
      } else if (accuracyRef.current) {
        accuracyRef.current.setLatLng([myLat, myLng]);
        accuracyRef.current.setRadius(r);
      } else if (L.circle) {
        const color = shareMode === "blurred" ? "#ff2bd6" : quality === "weak" ? "#fb7185" : quality === "fair" ? "#fbbf24" : "#00e5ff";
        accuracyRef.current = L.circle([myLat, myLng], {
          radius: r,
          color,
          weight: 1.5,
          fillColor: color,
          fillOpacity: shareMode === "blurred" ? 0.08 : 0.14,
          interactive: false,
        }).addTo(map);
        (accuracyRef.current as { mode?: string }).mode = circleMode;
      }

      // Breadcrumb trail (last ~40 samples). A GPS jump starts a new line instead of a straight slash.
      const last = trailPts.current[trailPts.current.length - 1];
      if (!last) {
        trailPts.current = [[myLat, myLng]];
      } else if (trailShouldBreak({ lat: last[0], lng: last[1] }, { lat: myLat, lng: myLng })) {
        trailPts.current = [[myLat, myLng]];
        trailRef.current?.remove();
        trailRef.current = null;
      } else if (Math.hypot(last[0] - myLat, last[1] - myLng) > 0.00005) {
        trailPts.current = [...trailPts.current.slice(-39), [myLat, myLng] as [number, number]];
      }
      if (trailPts.current.length >= 2) {
        if (trailRef.current?.setLatLngs) {
          trailRef.current.setLatLngs(trailPts.current);
        } else {
          trailRef.current?.remove();
          trailRef.current = L.polyline(trailPts.current, {
            color: "#38bdf8",
            weight: 3,
            opacity: 0.55,
            lineCap: "round",
          }).addTo(map) as { remove: () => void; setLatLngs?: (c: [number, number][]) => void };
        }
      }
    } else {
      accuracyRef.current?.remove();
      accuracyRef.current = null;
      trailRef.current?.remove();
      trailRef.current = null;
      trailPts.current = [];
    }

    for (const n of layers.friends ? visibleNearby : []) {
      const p = profiles[n.user_id];
      const username = n.username || p?.username || null;
      const name = n.display_name || p?.display_name || username || "?";
      const age = pinAgeSeconds(n);
      const stale = age != null && age > 90;
      const dist = formatMeters(n.meters);
      const ageTxt = ageLabel(age);
      const place = n.place_name || n.place_locality || null;
      const ps = plusStyles[n.user_id];
      const np = p?.now_playing;
      const music = !!np?.title && !!np.at && Date.now() - Date.parse(np.at) < 10 * 60_000;
      const speed = n.speed_mps != null && n.speed_mps > 0.8 ? formatWumpSpeed(n.speed_mps) : null;
      const role = wumpRoleEmoji(n.place_status);
      const bat = knownBatteryPct(n.battery_pct);
      const badges = [
        role === "🏠" ? "Home" : role === "🎓" ? "School" : role === "💼" ? "Work" : "",
        speed ?? (n.activity === "still" && age != null && age >= 90 ? `${Math.max(1, Math.round(age / 60))}m` : ""),
        bat != null ? `${bat}%` : "",
        (n.accuracy_m ?? 0) >= 400 ? "Blurred" : "",
        music ? "♪" : "",
      ].filter(Boolean);
      upsert(n.user_id, n.lat, n.lng, {
        color: ps ? ps.pin_color || PLUS_GOLD : p?.avatar_color || "#22c55a",
        emoji: ps?.pin_emoji ?? null,
        plus: !!ps,
        focus: n.user_id === withId,
        initial: name.slice(0, 1),
        label: (() => {
          const walk = nearbyWalkMinutes(n.meters);
          const distLabel = wumpDistanceLabel(n.meters) || (ageTxt ? `${dist} · ${ageTxt}` : dist);
          return walk && n.meters > 80 ? `${distLabel} · ${walk} min` : distLabel;
        })(),
        face: ps?.pin_emoji ? null : mojiSvg(mojiFromId(n.user_id)),
        place: role ? null : place,
        username,
        heading: n.heading ?? null,
        stale,
        large: car,
        badges,
        bubble: presenceBubble(n),
        title: name,
      });
    }

    for (const [id, m] of [...markersRef.current.entries()]) {
      if (!want.has(id)) {
        m.remove();
        markersRef.current.delete(id);
        iconKeys.current.delete(id);
        const a = anims.current.get(id);
        if (a) cancelAnimationFrame(a);
        anims.current.delete(id);
      }
    }

    // Profile-pinned places (Apple Maps / saved spots) — hidden while routing
    const wantPlaces = new Set<string>();
    for (const n of layers.friends && !routeActive ? visibleNearby : []) {
      if (n.profile_place_lat == null || n.profile_place_lng == null || !n.profile_place_name) continue;
      if (metersBetween({ lat: n.lat, lng: n.lng }, { lat: n.profile_place_lat, lng: n.profile_place_lng }) < 45) continue;
      const id = `place:${n.user_id}`;
      wantPlaces.add(id);
      const existing = placeMarkersRef.current.get(id);
      const placeIcon = wumpPlaceIcon(L, { title: n.profile_place_name, color: profiles[n.user_id]?.avatar_color || "#f59e0b", large: car });
      if (existing?.setLatLng) {
        existing.setLatLng([n.profile_place_lat, n.profile_place_lng]);
        existing.setIcon?.(placeIcon);
        continue;
      }
      existing?.remove();
      const marker = L.marker([n.profile_place_lat, n.profile_place_lng], {
        icon: placeIcon,
      }).addTo(map) as unknown as MarkerHandle;
      marker.on?.("click", () => openPersonRef.current(n.user_id));
      placeMarkersRef.current.set(id, marker);
    }
    for (const [id, m] of [...placeMarkersRef.current.entries()]) {
      if (!wantPlaces.has(id)) {
        m.remove();
        placeMarkersRef.current.delete(id);
      }
    }

    // User-saved places
    const wantSaved = new Set<string>();
    for (const s of layers.saved ? savedPlaces : []) {
      if (live && myLat != null && myLng != null && metersBetween({ lat: myLat, lng: myLng }, s) < 45) continue;
      const id = `saved:${s.id}`;
      wantSaved.add(id);
      const existing = savedMarkersRef.current.get(id);
      const savedIcon = wumpPlaceIcon(L, { title: s.name, color: "#38bdf8", large: car });
      if (existing?.setLatLng) {
        existing.setLatLng([s.lat, s.lng]);
        existing.setIcon?.(savedIcon);
        continue;
      }
      existing?.remove();
      const marker = L.marker([s.lat, s.lng], {
        icon: savedIcon,
      }).addTo(map) as unknown as MarkerHandle;
      savedMarkersRef.current.set(id, marker);
    }
    for (const [id, m] of [...savedMarkersRef.current.entries()]) {
      if (!wantSaved.has(id)) {
        m.remove();
        savedMarkersRef.current.delete(id);
      }
    }

    const wantFind = new Set<string>();
    for (const pin of layers.find && !routeActive ? findPins : []) {
      if (live && myLat != null && myLng != null && pin.kind === "device" && metersBetween({ lat: myLat, lng: myLng }, pin) < 35) continue;
      wantFind.add(pin.id);
      const existing = findMarkersRef.current.get(pin.id);
      const icon = wumpPlaceIcon(L, { title: pin.lost ? `${pin.name} · lost` : pin.name, color: findPinColor(pin), large: car });
      if (existing?.setLatLng) {
        existing.setLatLng([pin.lat, pin.lng]);
        existing.setIcon?.(icon);
        continue;
      }
      existing?.remove();
      const marker = L.marker([pin.lat, pin.lng], { icon }).addTo(map) as unknown as MarkerHandle;
      marker.on?.("click", () => {
        followRef.current = false;
        setFollow(false);
        userPannedRef.current = true;
        setFindOpen(true);
        if (map.flyTo) map.flyTo([pin.lat, pin.lng], 16, { duration: 0.55 });
        else map.setView([pin.lat, pin.lng], 16);
      });
      findMarkersRef.current.set(pin.id, marker);
    }
    for (const [id, m] of [...findMarkersRef.current.entries()]) {
      if (!wantFind.has(id)) {
        m.remove();
        findMarkersRef.current.delete(id);
      }
    }

    // Camera: follow me OR one-shot fit when first going live (not after user pans)
    if (followRef.current && live && myLat != null && myLng != null) {
      const zoom = Math.max(map.getZoom?.() ?? 15, 15);
      const center = map.getCenter?.() ?? null;
      if (cameraMovedEnough(center, { lat: myLat, lng: myLng }, map.getZoom?.() ?? null, zoom)) {
        if (!prefersReducedMotion() && map.easeTo) map.easeTo([myLat, myLng], zoom, { duration: 0.45 });
        else map.setView([myLat, myLng], zoom);
      }
    }     else if (!withId && !userPannedRef.current && live && myLat != null && myLng != null && visibleNearby.length) {
      const pts: [number, number][] = [[myLat, myLng], ...visibleNearby.map((n) => [n.lat, n.lng] as [number, number])];
      try {
        map.fitBounds(pts, { padding: [56, 56], maxZoom: 16 });
      } catch {
        /* empty */
      }
    }
  }, [
    ready,
    live,
    myLat,
    myLng,
    myHeading,
    mySpeed,
    myAccuracy,
    myPlaceName,
    myUsername,
    resolvedMine,
    me,
    nearby,
    profiles,
    savedPlaces,
    onOpenPerson,
    onOpenProfilePage,
    follow,
    plus,
    plusStyles,
    withId,
    look.arrow,
    theme.pin,
    cyberA11y,
    layers.friends,
    layers.saved,
    layers.find,
    findPins,
    routeActive,
    car,
    myBattery,
    myMoji,
    shareMode,
    hiddenFriends,
    bearing,
  ]);

  // Transit layer: fetch stops near the camera centre, refetch after the
  // camera settles 350 m+ away from the last fetch point.
  useEffect(() => {
    if (!layers.transit || !ready) return;
    const map = mapRef.current;
    if (!map?.getCenter) return;
    let cancelled = false;
    let timer = 0;
    const fetchNow = () => {
      const c = mapRef.current?.getCenter?.();
      if (!c) return;
      const last = transitFetchRef.current;
      if (last && haversineMeters(last.lat, last.lng, c.lat, c.lng) < 350) return;
      transitFetchRef.current = { lat: c.lat, lng: c.lng };
      void nearbyPlaces([c.lat, c.lng], "transit")
        .then((places) => {
          if (!cancelled) setTransitStops(places);
        })
        .catch(() => {
          /* the layer simply stays empty until the next settle */
        });
    };
    fetchNow();
    const onMoveEnd = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fetchNow, 500);
    };
    map.on("moveend", onMoveEnd);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      map.off?.("moveend", onMoveEnd);
    };
  }, [layers.transit, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!ready || !map || !L) return;
    const want = new Set<string>();
    for (const s of layers.transit && !routeActive ? transitStops : []) {
      want.add(s.id);
      const existing = transitMarks.current.get(s.id);
      const icon = wumpPlaceIcon(L, { title: `🚉 ${s.name}`, color: "#8b5cf6", large: car });
      if (existing?.setLatLng) {
        existing.setLatLng([s.lat, s.lng]);
        existing.setIcon?.(icon);
        continue;
      }
      existing?.remove();
      const marker = L.marker([s.lat, s.lng], { icon }).addTo(map) as unknown as MarkerHandle;
      marker.on?.("click", () => setTapSave({ lat: s.lat, lng: s.lng, name: s.name, locality: s.kind || "Transit stop" }));
      transitMarks.current.set(s.id, marker);
    }
    for (const [id, m] of [...transitMarks.current.entries()]) {
      if (!want.has(id)) {
        m.remove();
        transitMarks.current.delete(id);
      }
    }
  }, [ready, layers.transit, transitStops, car, routeActive]);

  // Parked pin: keep local state in step with the store's events, and keep
  // exactly one marker on the map for it.
  useEffect(() => {
    const onParked = (e: Event) => setParked((e as CustomEvent<ParkedPin | null>).detail ?? loadParked());
    window.addEventListener("wump-parked", onParked);
    return () => window.removeEventListener("wump-parked", onParked);
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!ready || !map || !L) return;
    parkedMark.current?.remove();
    parkedMark.current = null;
    if (!parked) return;
    const marker = L.marker([parked.lat, parked.lng], {
      icon: wumpPlaceIcon(L, { title: "🚗 Parked car", color: "#fb7185", large: car }),
    }).addTo(map) as unknown as MarkerHandle;
    marker.on?.("click", () => setTapSave({ lat: parked.lat, lng: parked.lng, name: "Parked car", locality: parked.note }));
    parkedMark.current = marker;
  }, [ready, parked, car]);

  useEffect(() => {
    measureRef.current = measuring;
    if (!measuring) setMeasurePts([]);
  }, [measuring]);

  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    measureLine.current?.remove();
    measureLine.current = null;
    if (!ready || !L || !map || measurePts.length < 2) return;
    measureLine.current = L.polyline(measurePts, { color: "#f97316", weight: 3, opacity: 0.95, dashArray: "4 6" }).addTo(map);
    return () => {
      measureLine.current?.remove();
      measureLine.current = null;
    };
  }, [ready, measurePts]);

  useEffect(() => {
    const onPath = (ev: Event) => {
      const pts = (ev as CustomEvent<{ lat: number; lng: number }[]>).detail;
      if (!Array.isArray(pts)) return;
      const line = pts.filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng)).map((p) => [p.lat, p.lng] as [number, number]);
      setShownPath(line.length > 1 ? line : null);
      if (line.length > 1) mapRef.current?.fitBounds(line, { padding: [48, 48], maxZoom: 16 });
    };
    window.addEventListener("wump-show-path", onPath);
    return () => window.removeEventListener("wump-show-path", onPath);
  }, []);

  // Cyberpunk HUD bridge (v1.65.0): style presets, fit-friends, beacons,
  // heatmap, fog, trip replay and centering — driven by WumpCyberHud events.
  useEffect(() => {
    if (!ready) return;
    const appliedCyberRef = { current: null as CyberStyle | null };
    const onStyleEv = (ev: Event) => {
      const next = (ev as CustomEvent).detail as CyberStyle;
      if (next !== "daylight" && next !== "neon-night" && next !== "vice-sunset" && next !== "satellite-neon") return;
      // The HUD re-fires the current style on mount; re-applying the same
      // basemap makes the GL map reload its tiles for nothing.
      if (appliedCyberRef.current === next) return;
      appliedCyberRef.current = next;
      setCyberStyle(next);
      setMapStyle(cyberToMapStyle(next));
    };
    const onFit = () => {
      const map = mapRef.current;
      if (!map) return;
      const pts: [number, number][] = [];
      for (const m of markersRef.current.values()) {
        const c = m.getLatLng?.();
        if (c) pts.push([c.lat, c.lng]);
      }
      if (myLat != null && myLng != null) pts.push([myLat, myLng]);
      if (pts.length > 1) map.fitBounds(pts, { padding: [56, 56], maxZoom: 16 });
      else if (pts.length === 1) (map.flyTo ?? map.setView)?.call(map, pts[0], 15);
    };
    const drawBeacon = (lat: number, lng: number, expiresAt: number) => {
      const L = LRef.current;
      const map = mapRef.current;
      if (!L || !map) return;
      if (beaconTimerRef.current != null) window.clearTimeout(beaconTimerRef.current);
      beaconMark.current?.remove();
      const marker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: "",
          iconSize: [72, 72],
          iconAnchor: [36, 36],
          html: `<div class="wump-beacon"><span></span></div>`,
        }),
      }).addTo(map) as unknown as MarkerHandle;
      beaconMark.current = marker;
      const ms = Math.max(0, expiresAt - Date.now());
      beaconTimerRef.current = window.setTimeout(() => {
        if (beaconMark.current === marker) {
          marker.remove();
          beaconMark.current = null;
        }
      }, ms);
    };
    const onBeacon = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { lat: number; lng: number; expiresAt: number } | undefined;
      if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) drawBeacon(d.lat, d.lng, d.expiresAt);
    };
    const onHeat = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { on: boolean; points: [number, number][] } | undefined;
      heatMarks.current.forEach((m) => m.remove());
      heatMarks.current = [];
      if (!d?.on || !Array.isArray(d.points)) return;
      const L = LRef.current;
      const map = mapRef.current;
      if (!L || !map || !L.circle) return;
      heatMarks.current = d.points.slice(0, 120).map((p) =>
        L.circle(p, { radius: 260, color: "transparent", weight: 0, fillColor: "#ff2bd6", fillOpacity: 0.16 }).addTo(map) as unknown as { remove: () => void },
      );
    };
    const onFog = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { on: boolean } | undefined;
      if (d) setFogOn(!!d.on);
    };
    const onReplay = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { points: [number, number][] } | undefined;
      if (!d || !Array.isArray(d.points) || d.points.length < 2) return;
      setShownPath(d.points);
      mapRef.current?.fitBounds(d.points, { padding: [48, 48], maxZoom: 16 });
    };
    const onCenter = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { lat: number; lng: number; zoom?: number } | undefined;
      const map = mapRef.current;
      if (!d || !map || !Number.isFinite(d.lat) || !Number.isFinite(d.lng)) return;
      (map.flyTo ?? map.setView)?.call(map, [d.lat, d.lng], d.zoom ?? 15);
    };
    window.addEventListener("wump-cyber-style", onStyleEv);
    window.addEventListener("wump-cyber-fit", onFit);
    window.addEventListener("wump-cyber-beacon", onBeacon);
    window.addEventListener("wump-cyber-heat", onHeat);
    window.addEventListener("wump-cyber-fog", onFog);
    window.addEventListener("wump-cyber-replay", onReplay);
    window.addEventListener("wump-cyber-center", onCenter);
    return () => {
      window.removeEventListener("wump-cyber-style", onStyleEv);
      window.removeEventListener("wump-cyber-fit", onFit);
      window.removeEventListener("wump-cyber-beacon", onBeacon);
      window.removeEventListener("wump-cyber-heat", onHeat);
      window.removeEventListener("wump-cyber-fog", onFog);
      window.removeEventListener("wump-cyber-replay", onReplay);
      window.removeEventListener("wump-cyber-center", onCenter);
    };
  }, [ready, myLat, myLng]);

  // Unmount-only: drop the beacon expiry timer and the cyber overlay marks
  // (the bridge effect above re-registers on position changes and must not
  // tear down a live beacon/heatmap when it does).
  useEffect(
    () => () => {
      if (beaconTimerRef.current != null) window.clearTimeout(beaconTimerRef.current);
      beaconMark.current?.remove();
      beaconMark.current = null;
      heatMarks.current.forEach((m) => m.remove());
      heatMarks.current = [];
    },
    [],
  );

  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    shownLine.current?.remove();
    shownLine.current = null;
    if (!ready || !L || !map || !shownPath || shownPath.length < 2) return;
    shownLine.current = L.polyline(shownPath, { color: "#a78bfa", weight: 4, opacity: 0.9 }).addTo(map);
    return () => {
      shownLine.current?.remove();
      shownLine.current = null;
    };
  }, [ready, shownPath]);

  useEffect(() => {
    if (!ready) return;
    let dead = false;
    const draw = async () => {
      checkinMarks.current.forEach((m) => m.remove());
      checkinMarks.current = [];
      if (!layers.checkins || routeActive) {
        setCheckins([]);
        return;
      }
      const rows = await myCheckins();
      if (dead) return;
      setCheckins(rows);
      const L = LRef.current;
      const map = mapRef.current;
      if (!L || !map) return;
      checkinMarks.current = rows.slice(0, 30).map((row) => {
        const marker = L.marker([row.lat, row.lng], {
          icon: L.divIcon({
            className: "",
            iconSize: [22, 22],
            iconAnchor: [11, 11],
            html: `<div title="${row.name.replace(/[&<>"']/g, "")}" style="width:22px;height:22px;border-radius:999px;background:#7c3aed;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>`,
          }),
        }).addTo(map);
        return marker as unknown as MarkerHandle;
      });
    };
    void draw();
    const again = () => void draw();
    window.addEventListener("wump-checkins", again);
    return () => {
      dead = true;
      window.removeEventListener("wump-checkins", again);
      checkinMarks.current.forEach((m) => m.remove());
      checkinMarks.current = [];
    };
  }, [ready, layers.checkins, routeActive]);

  useEffect(() => {
    if (!ready || !openPin) return;
    const key = `${openPin.lat.toFixed(5)},${openPin.lng.toFixed(5)}`;
    if (appliedPin.current === key) return;
    appliedPin.current = key;
    userPannedRef.current = true;
    followRef.current = false;
    setFollow(false);
    mapRef.current?.flyTo?.([openPin.lat, openPin.lng], 16, { duration: 0.6 });
    setTapSave({ lat: openPin.lat, lng: openPin.lng, name: openPin.name || "Pinned place", locality: null });
    if (!openPin.name) {
      void wumpGeocode(openPin.lat, openPin.lng).then((p) => {
        const name = wumpPlaceShort(p) || p?.display;
        if (name) setTapSave({ lat: openPin.lat, lng: openPin.lng, name, locality: p?.locality || p?.city || null });
      });
    }
  }, [ready, openPin]);

  // Resolve my place name on the client when server hasn't filled it yet
  useEffect(() => {
    if (!live || myLat == null || myLng == null) {
      setResolvedMine(null);
      return;
    }
    if (myPlaceName) {
      setResolvedMine(myPlaceName);
      return;
    }
    let cancelled = false;
    void wumpGeocode(myLat, myLng).then((p) => {
      if (!cancelled) setResolvedMine(wumpPlaceShort(p));
    });
    return () => {
      cancelled = true;
    };
  }, [live, myLat, myLng, myPlaceName]);

  const recenter = () => {
    userPannedRef.current = false;
    setFollow(true);
    followRef.current = true;
    if (myLat != null && myLng != null) {
      const map = mapRef.current;
      if (!prefersReducedMotion() && map?.flyTo) map.flyTo([myLat, myLng], 16, { duration: 0.55 });
      else map?.setView([myLat, myLng], 16);
    } else if (!locationNote) onGoLive?.();
    window.dispatchEvent(new Event("wump-recenter"));
  };

  const zoomBy = (delta: number) => {
    const map = mapRef.current;
    if (!map?.getZoom || !map.getCenter || !map.flyTo) return;
    const z = Math.max(2, Math.min(20, map.getZoom() + delta));
    const c = map.getCenter();
    userPannedRef.current = true;
    followRef.current = false;
    setFollow(false);
    map.flyTo([c.lat, c.lng], z, { duration: 0.2 });
  };

  useEffect(() => {
    const onPick = (ev: Event) => {
      const ids = (ev as CustomEvent<{ ids?: string[] }>).detail?.ids;
      if (Array.isArray(ids) && ids.length) setClusterIds(ids);
    };
    const onFallback = () => setBasemapFallback(true);
    window.addEventListener("wump-cluster-pick", onPick);
    window.addEventListener("wump-basemap-fallback", onFallback);
    return () => {
      window.removeEventListener("wump-cluster-pick", onPick);
      window.removeEventListener("wump-basemap-fallback", onFallback);
    };
  }, []);

  useEffect(() => {
    const onCam = (e: Event) => {
      const next = (e as CustomEvent<{ follow?: boolean }>).detail?.follow;
      if (typeof next !== "boolean") return;
      followRef.current = next;
      setFollow(next);
    };
    window.addEventListener("wump-route-camera", onCam);
    return () => window.removeEventListener("wump-route-camera", onCam);
  }, []);

  const cycleStyle = () => setStyleMenu((o) => !o);

  const saveHere = async () => {
    if (!onSavePlace || myLat == null || myLng == null) return;
    const name = myPlaceName || resolvedMine || "Saved place";
    setSaving(true);
    await onSavePlace({
      name,
      lat: myLat,
      lng: myLng,
      locality: null,
      source: "live",
    });
    setSaving(false);
  };

  const liveFriends = visibleNearby.filter((n) => pinIsLive(n)).length;
  const shownPlace = shortPlace(myPlaceName || resolvedMine, 48);
  const batteryLabel = knownBatteryPct(myBattery);
  const hangout = hangoutGroup(
    live && myLat != null && myLng != null ? { lat: myLat, lng: myLng } : null,
    visibleNearby.map((n) => ({
      id: n.user_id,
      name: n.display_name || n.username || profiles[n.user_id]?.display_name || "Friend",
      lat: n.lat,
      lng: n.lng,
    })),
  );
  const hangoutText = hangoutTitle(hangout);
  const hangoutNearby = hangout
    .map((person) => {
      const row = visibleNearby.find((n) => n.user_id === person.id);
      const meters =
        row?.meters ??
        (myLat != null && myLng != null ? metersBetween({ lat: myLat, lng: myLng }, person) : Number.POSITIVE_INFINITY);
      return { id: person.id, name: person.name, meters };
    })
    .filter((person) => Number.isFinite(person.meters));
  const closestHangout = closestNearby(hangoutNearby);
  const hangoutWalk = nearbyWalkMinutes(closestHangout?.meters);
  const hangoutMeetLine = nearbyMeetLine(closestHangout, hangoutWalk);
  const hangoutMeetup = meetups.find((m) => hangout.some((p) => p.id === m.host_id || m.members.some((member) => member.user_id === p.id))) ?? null;
  const reactFriend = reactId ? visibleNearby.find((n) => n.user_id === reactId) ?? nearby.find((n) => n.user_id === reactId) ?? null : null;
  const clusterPeople = clusterIds
    .map((id) => visibleNearby.find((n) => n.user_id === id) ?? nearby.find((n) => n.user_id === id))
    .filter((n): n is NonNullable<typeof n> => !!n);
  const profileHref = myUsername ? wumpProfileUrl(myUsername) : null;
  const pct = Math.max(0, Math.min(100, explorePercent || 0));
  const showExplored = pct > 0;
  const gpsQuality = fixQuality(myAccuracy);
  const gpsText = live ? [fixQualityLabel(myAccuracy), accuracyLabel(myAccuracy)].filter(Boolean).join(" · ") : null;
  const speedText = formatWumpSpeed(mySpeed);
  const measureMeters = measurePts.slice(1).reduce((sum, p, i) => {
    const a = measurePts[i];
    const r = Math.PI / 180;
    const dLat = (p[0] - a[0]) * r;
    const dLng = (p[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(p[0] * r) * Math.sin(dLng / 2) ** 2;
    return sum + 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }, 0);
  const meetup = meetups.find((m) => m.id === activeMeetup) ?? null;
  const exploreTitle =
    exploreTotal > 0
      ? `${pct}% explored · ${exploreLocal}/${exploreTotal} areas`
      : exploreAll > 0
        ? `${exploreAll} areas explored`
        : "Explore while Live";

  return (
    <div data-cyber={cyberStyle} className={cn("wump-map-shell relative w-full overflow-hidden bg-slate-200 shadow-2xl ring-1 ring-black/10", car || edge ? "absolute inset-0 h-full w-full rounded-none shadow-none ring-0" : "mx-auto h-[min(58dvh,32rem)] max-w-md rounded-[2rem] sm:h-[min(68dvh,38rem)]", edge && "wump-edge")}>
      <div ref={wrapRef} className="z-0 h-full w-full bg-[#e2e8f0] [&_.leaflet-control-attribution]:text-[9px]" style={{ height: "100%", width: "100%" }} />
      {fogOn && <FogScratch mapRef={mapRef} ready={ready} points={live && myLat != null && myLng != null ? [[myLat, myLng] as [number, number], ...trailPts.current] : []} />}
      <MapScaleChip mapRef={mapRef} ready={ready} edge={edge} />
      {!edge && look.tintMap && theme.tint && <div className="pointer-events-none absolute inset-0 z-[1]" style={{ background: theme.tint, mixBlendMode: "multiply" }} />}

      {err && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-slate-200/95 p-6 text-center text-sm font-semibold text-slate-700 backdrop-blur">
          {err}
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-[#07060f]/70 via-transparent to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-36 bg-gradient-to-t from-[#07060f]/75 to-transparent" />

      {/* Compact status HUD */}
      <div className="wump-hud absolute top-3 left-3 right-14 z-10 space-y-1.5">
        <div className="wump-glass wump-status-pill inline-flex max-w-full flex-wrap items-center gap-2 rounded-2xl px-2.5 py-1.5 backdrop-blur-md">
          <span className="text-[10px] font-black tracking-[0.18em] text-[#7af6ff]">WUMP</span>
          {walker && <span className="text-[10px] font-bold text-[#ffe56a]">{rankForXp(walker.xp).name}</span>}
          <span className={cn("size-2 shrink-0 rounded-full", live ? "animate-pulse bg-[#00e5ff] shadow-[0_0_8px_#00e5ff]" : "bg-white/30")} />
          <span className="truncate text-[11px] font-semibold text-white">
            {live ? `${liveFriends} live` : `${viewsToday} on map`}
          </span>
          {batteryLabel != null && (
            <>
              <span className="h-3 w-px shrink-0 bg-white/20" />
              <span className="text-[11px] font-bold tabular-nums text-[#ffe56a]" title="Battery">{batteryLabel}%</span>
            </>
          )}
          {gpsText && (
            <>
              <span className="h-3 w-px shrink-0 bg-white/20" />
              <span
                className={cn(
                  "text-[11px] font-bold tabular-nums",
                  gpsQuality === "good" ? "text-[#7af6ff]" : gpsQuality === "fair" ? "text-[#ffe56a]" : gpsQuality === "weak" ? "text-[#ff8aa8]" : "text-white/70",
                )}
                title="GPS accuracy"
              >
                {gpsText}
              </span>
            </>
          )}
          {speedText && (
            <>
              <span className="h-3 w-px shrink-0 bg-white/20" />
              <span className="text-[11px] font-bold tabular-nums text-white" title="Speed">{speedText}</span>
            </>
          )}
          {showExplored && (
            <>
              <span className="h-3 w-px shrink-0 bg-white/20" />
              <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-[#ff7ae0]" title={exploreTitle}>
                <Compass className="size-3 shrink-0" />
                {pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1)}% explored
              </span>
            </>
          )}
        </div>
        {shownPlace && (
          <div className="flex max-w-full items-center gap-1.5">
            <div className="wump-loc min-w-0 truncate text-[13px] font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">{shownPlace}</div>
            {live && myLat != null && myLng != null && (
              <button
                type="button"
                className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white"
                onClick={() => {
                  const name = shownPlace || "Here";
                  void addCheckin({ name, lat: myLat, lng: myLng, note: gpsText }).then(
                    () => toast("Checked in", "success"),
                    () => toast("Couldn't check in", "error"),
                  );
                  setBurst({ id: Date.now(), emoji: "📍" });
                }}
              >
                Check in
              </button>
            )}
          </div>
        )}
        {hangoutText && !withId && (
          <div className="max-w-full rounded-2xl bg-[#ff2bd6] px-3 py-2 text-left text-white shadow-[0_8px_24px_rgba(255,43,214,0.35)]">
            <button
              type="button"
              onClick={() => {
                const first = hangout[0];
                if (first) focusFriend(first.id);
              }}
              className="flex w-full items-center gap-2 text-left text-[11px] font-bold"
            >
              <span className="min-w-0 flex-1 truncate">{hangoutMeetLine || hangoutText}</span>
            </button>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {closestHangout && onNudge && (
                <button
                  type="button"
                  className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-bold"
                  onClick={() => onNudge(closestHangout.id, "wave")}
                >
                  Wave
                </button>
              )}
              {live && myLat != null && myLng != null && hangout.length > 0 && (
                <button
                  type="button"
                  disabled={meetBusy}
                  className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-bold disabled:opacity-50"
                  onClick={() => {
                    setMeetBusy(true);
                    void wumpCreateMeetup({
                      title: hangout.length === 1 ? `Meet ${hangout[0].name}` : "Meet nearby",
                      lat: myLat,
                      lng: myLng,
                      placeName: shownPlace,
                      note: hangoutMeetLine,
                      invite: hangout.map((p) => p.id),
                    }).finally(() => setMeetBusy(false));
                  }}
                >
                  Meet here
                </button>
              )}
              {hangoutMeetup && (
                <button
                  type="button"
                  className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-bold"
                  onClick={() => void wumpShareEta(hangoutMeetup.id)}
                >
                  Share ETA
                </button>
              )}
              <button
                type="button"
                className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-bold"
                onClick={() => {
                  if (myLat == null || myLng == null) return;
                  const name = shownPlace || "Here";
                  void addCheckin({ name, lat: myLat, lng: myLng, note: hangoutText }).then(
                    () => toast("Checked in", "success"),
                    () => toast("Couldn't check in", "error"),
                  );
                  setBurst({ id: Date.now(), emoji: "📍" });
                }}
              >
                Check in
              </button>
            </div>
          </div>
        )}
        {visibleNearby.length > 0 && (
          <div className="wump-glass wump-drivebar flex max-w-full items-center gap-2 rounded-2xl px-2.5 py-1.5 text-[11px] font-semibold">
            <Car className="size-3.5 shrink-0 text-[#7af6ff]" />
            <span className="min-w-0 flex-1 truncate">
              {teslaOnMap ? teslaOnMap.name : "Nearby"}
              {" · "}
              {visibleNearby.filter((n) => n.activity === "drive").length
                ? `${visibleNearby.filter((n) => n.activity === "drive").length} driving`
                : `${visibleNearby.length} friends`}
              {visibleNearby[0] ? ` · ${wumpDistanceLabel(visibleNearby[0].meters)}` : ""}
            </span>
          </div>
        )}
      </div>

      <div className={cn("wump-side absolute top-3 right-3 z-10 flex flex-col items-center overflow-x-hidden overflow-y-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", car ? "gap-2" : "max-h-[calc(100%-11.25rem)] gap-1.5")}>
        {me && (
          <button
            type="button"
            onClick={() => setMojiOpen(true)}
            className="group relative"
            aria-label={myUsername ? `Open @${myUsername}` : "Profile"}
            title={myUsername ? `@${myUsername}` : "Profile"}
          >
            <Avatar userId={me} size={40} className="ring-2 ring-[#00e5ff] shadow-[0_0_16px_rgba(0,229,255,0.45)]" />
            <span className={cn("absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-[#07060f]", live ? "bg-[#00e5ff]" : "bg-white/40")} />
            {myUsername && (
              <span className="pointer-events-none absolute top-full left-1/2 mt-1 max-w-[4.5rem] -translate-x-1/2 truncate rounded-md bg-slate-950/85 px-1.5 py-0.5 text-[9px] font-bold text-sky-100 opacity-0 shadow transition group-hover:opacity-100">
                @{myUsername}
              </span>
            )}
          </button>
        )}
        {/* Full-screen (edge) mode keeps exactly one control per function:
            the cyber HUD rail owns styles/settings, measure lives in the
            long-press quick menu, chat is a dock tab, and Edit/Quit live in
            the avatar panel — so this legacy rail shows only the avatar and
            can never collide with the HUD rail (v1.65.2). */}
        {!edge && (
          <>
        <button
          type="button"
          onClick={onScratch}
            className={cn("grid place-items-center rounded-full bg-[#ff2bd6] text-white shadow-[0_8px_20px_rgba(255,43,214,0.4)] transition hover:bg-[#ff57e0]", car ? "size-10" : "size-9")}
          aria-label="Chat"
          title="Chat"
        >
          <MessageCircle className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setCarDesk(true)}
          className={cn("wump-glass grid place-items-center rounded-full text-[#7af6ff]", car ? "size-10" : "size-9")}
          aria-label="Car, Bluetooth, and AirPods"
          title="Car and audio"
        >
          <Car className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("wump-show-wifi"))}
          className={cn("wump-glass grid place-items-center rounded-full text-[#7af6ff]", car ? "size-10" : "size-9")}
          aria-label="Free Wi-Fi nearby"
          title="Free Wi-Fi"
        >
          <Wifi className="size-4" />
        </button>
        <button
          type="button"
          onClick={cycleStyle}
          className={cn("wump-glass grid place-items-center rounded-full text-[#7af6ff] backdrop-blur transition hover:bg-white/10", car ? "size-10" : "size-9")}
          aria-label={`Map style: ${mapStyle}`}
          title={`Map: ${mapStyle}`}
        >
          <Layers className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setMeasuring((v) => !v)}
          className={cn(
            "grid place-items-center rounded-full shadow-lg ring-1 transition",
            car ? "size-10" : "size-9",
            measuring ? "bg-[#ffe56a] text-[#1a1200] ring-[#ffe56a]" : "wump-glass text-white/80",
          )}
          aria-label="Measure distance"
          title="Measure distance"
          aria-pressed={measuring}
        >
          <Ruler className="size-4" />
        </button>
        {live && myLat != null && myLng != null && onSavePlace && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveHere()}
            className={cn("wump-glass grid place-items-center rounded-full text-[#7af6ff] backdrop-blur transition hover:bg-white/10 disabled:opacity-60", car ? "size-10" : "size-9")}
            aria-label="Save this place"
            title="Save this place"
          >
            <BookmarkPlus className="size-4" />
          </button>
        )}
        {onEditProfile && (
          <button type="button" onClick={onEditProfile} className={cn("wump-glass grid place-items-center rounded-full px-2 text-[10px] font-bold text-white", car ? "h-10 min-w-10" : "h-9 min-w-9")} aria-label="Edit profile">
            Edit
          </button>
        )}
        {onQuit && (
          <button type="button" onClick={onQuit} className={cn("grid place-items-center rounded-full bg-[#ff2bd6] px-2 text-[10px] font-bold text-white", car ? "h-10 min-w-10" : "h-9 min-w-9")} aria-label="Quit">
            <LogOut className="size-4" />
          </button>
        )}
          </>
        )}
      </div>

      {teslaOnMap && visibleNearby.length > 0 ? (
        <div className={cn(car ? "absolute top-20 left-4 z-20" : "absolute top-16 left-3 z-20", !car && "wump-tesla-card")}>
          <WumpTeslaCard
            car={teslaOnMap}
            large={car}
            cars={teslaGarage.cars}
            types={modelChoices(teslaCars)}
            typeId={teslaType}
            onType={chooseTeslaType}
            onCar={chooseTeslaCar}
            onShow={
              teslaOnMap.lat != null && teslaOnMap.lng != null
                ? () => {
                    followRef.current = false;
                    setFollow(false);
                    const map = mapRef.current;
                    const at: [number, number] = [teslaOnMap.lat as number, teslaOnMap.lng as number];
                    if (!map) return;
                    if (map.flyTo) map.flyTo(at, 15, { duration: 0.6 });
                    else map.setView(at, 15);
                  }
                : undefined
            }
          />
        </div>
      ) : null}
      {car && locationNote && (
        <div className="absolute top-16 right-4 left-4 z-20 flex items-center gap-3 rounded-2xl bg-black/90 px-4 py-3 text-white shadow-xl ring-1 ring-white/30">
          <p className="min-w-0 flex-1 text-base font-semibold leading-snug">{locationNote}</p>
          <button type="button" onClick={() => onGoLive?.()} className="min-h-14 shrink-0 rounded-full bg-white px-5 text-base font-bold text-slate-900">
            Try again
          </button>
        </div>
      )}
      {!live && car && !locationNote && (
        <button
          type="button"
          onClick={() => onGoLive?.()}
          className="absolute bottom-36 left-1/2 z-20 min-h-14 -translate-x-1/2 rounded-full bg-[#ff2bd6] px-8 text-lg font-bold text-white shadow-[0_10px_30px_rgba(255,43,214,0.45)]"
        >
          Go Live
        </button>
      )}
      {!live && !car && (
        <button
          type="button"
          onClick={() => onGoLive?.()}
          className="wump-glass absolute inset-x-5 top-[38%] z-10 rounded-2xl p-4 text-center backdrop-blur"
        >
          <div className="text-sm font-bold tracking-wide text-white">Go Live on the map</div>
          <p className="mt-1 text-[11px] leading-relaxed text-white/60">
            Share your pin, explore nearby coverage, and save places as you move.
          </p>
        </button>
      )}

      <WumpMapTools
        mapRef={mapRef}
        LRef={LRef}
        ready={ready}
        me={myLat != null && myLng != null ? [myLat, myLng] : null}
        tesla={
          teslaOnMap && teslaOnMap.lat != null && teslaOnMap.lng != null
            ? { name: teslaOnMap.name, lat: teslaOnMap.lat, lng: teslaOnMap.lng, rangeKm: teslaOnMap.rangeKm, battery: teslaOnMap.usableBattery ?? teslaOnMap.battery }
            : null
        }
        tap={tapSave}
        onClearTap={() => {
          setTapSave(null);
          setTapPlace(null);
        }}
        onSavePlace={onSavePlace}
        onOpenPerson={onOpenPerson}
        onFocusFriend={(id) => focusFriend(id)}
        liveIds={nearbyKey}
        savedPlaces={savedPlaces}
      />

      {/* live friends rail — tap to go "Live with" them */}
      {nearby.length > 0 && !withId && (
        <div className="wump-friends-rail absolute top-[8.9rem] left-3 z-10 flex flex-col gap-1.5">
          {[...nearby]
            .sort((a, b) => (a.age_seconds ?? 1e9) - (b.age_seconds ?? 1e9))
            .slice(0, 5)
            .map((n) => {
              const fresh = freshPin(n.age_seconds);
              const ps = plusStyles[n.user_id];
              return (
                <button
                  key={n.user_id}
                  type="button"
                  onClick={() => focusFriend(n.user_id)}
                  className="relative rounded-full shadow-lg transition active:scale-95"
                  aria-label={`Live with ${n.display_name || n.username || "friend"}`}
                  title={`Live with ${n.username ? "@" + n.username : "friend"}`}
                >
                  <Avatar userId={n.user_id} size={36} className={cn("ring-2", ps ? "ring-[#ffe56a]" : "ring-[#00e5ff]")} />
                  <span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-[#07060f]", fresh ? "animate-pulse bg-[#00e5ff]" : "bg-white/35")} />
                </button>
              );
            })}
        </div>
      )}

      {withId && (
        <WumpLiveWith
          mapRef={mapRef}
          LRef={LRef}
          ready={ready}
          me={live && myLat != null && myLng != null ? [myLat, myLng] : null}
          friendId={withId}
          friend={visibleNearby.find((n) => n.user_id === withId) ?? nearby.find((n) => n.user_id === withId) ?? null}
          onClose={() => focusFriend(null)}
          onMessage={onMessagePerson}
          onProfile={onOpenPerson}
          onNudge={onNudge}
          ghosted={hiddenFriends.includes(withId)}
          onToggleGhost={onToggleFriendHide ? () => onToggleFriendHide(withId, !hiddenFriends.includes(withId)) : undefined}
          docked={edge}
          onQuickChat={onQuickChat}
        />
      )}

      {(nudgeBurst || burst) && (
        <div key={(nudgeBurst || burst)!.id} className={motionClass(prefersReducedMotion(), "pointer-events-none absolute top-[28%] left-1/2 z-40 -translate-x-1/2 animate-bounce text-6xl drop-shadow-lg")}>
          {(nudgeBurst || burst)!.emoji}
        </div>
      )}

      {reactFriend && onNudge && (
        <div className="wump-glass wump-bottom-card absolute inset-x-3 z-40 rounded-3xl p-3 text-white backdrop-blur-xl" style={edge ? undefined : { bottom: "7.5rem" }}>
          <div className="mb-2 flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate text-sm font-bold">
              React to {reactFriend.display_name || reactFriend.username || "friend"}
            </div>
            <button type="button" className="text-xs font-bold text-white/60" onClick={() => setReactId(null)}>
              Close
            </button>
          </div>
          {presenceBubble(reactFriend) && <p className="mb-2 text-[11px] font-semibold text-white/70">{presenceBubble(reactFriend)}</p>}
          <div className="flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(["wave", "poke", "heart", "hurry", "coffee", "here"] as WumpNudgeKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold"
                onClick={() => {
                  onNudge(reactFriend.user_id, kind);
                  setBurst({ id: Date.now(), emoji: NUDGE_EMOJI[kind] });
                  setReactId(null);
                }}
              >
                <span aria-hidden>{NUDGE_EMOJI[kind]}</span>
                {NUDGE_LABEL[kind]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="mt-2 w-full rounded-xl bg-white/10 py-2 text-xs font-bold"
            onClick={() => {
              setReactId(null);
              focusFriend(reactFriend.user_id);
            }}
          >
            Live with them
          </button>
        </div>
      )}

      {clusterPeople.length > 1 && (
        <div className="wump-glass wump-bottom-card absolute inset-x-3 z-40 rounded-3xl p-3 text-white backdrop-blur-xl" style={edge ? undefined : { bottom: "7.5rem" }}>
          <div className="mb-2 flex items-center">
            <div className="flex-1 text-sm font-bold">{clusterPeople.length} friends here</div>
            <button type="button" className="text-xs font-bold text-white/60" onClick={() => setClusterIds([])}>
              Close
            </button>
          </div>
          <ul className="max-h-40 space-y-1 overflow-y-auto">
            {clusterPeople.map((person) => (
              <li key={person.user_id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-left text-xs font-bold"
                  onClick={() => {
                    setClusterIds([]);
                    focusFriend(person.user_id);
                  }}
                >
                  <span className="truncate">{person.display_name || person.username || "Friend"}</span>
                  <span className="shrink-0 text-white/60">{presenceBubble(person) || wumpDistanceLabel(person.meters)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {privacyOpen && onShareMode && (
        <div className="wump-glass wump-bottom-card absolute inset-x-3 z-30 rounded-3xl p-3 text-white backdrop-blur-xl" style={edge ? undefined : { bottom: "7.5rem" }}>
          <div className="mb-2 flex items-center">
            <div className="flex-1 text-sm font-bold">Privacy</div>
            <button type="button" onClick={() => setPrivacyOpen(false)} className="text-xs font-bold text-white/60">Close</button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ["precise", "Precise"],
                ["blurred", "Blurred"],
                ["frozen", "Frozen"],
                ["ghost", "Ghost"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onShareMode(id)}
                className={cn("rounded-2xl px-1 py-2 text-[11px] font-bold", shareMode === id ? "bg-[#ff2bd6] text-white shadow-[0_0_16px_rgba(255,43,214,0.45)]" : "bg-white/10 text-white/75")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3">
            <WumpAlertToggles compact />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/55">
            Battery {batteryLabel != null ? `is ${batteryLabel}% and keeps counting while the Wump app is open with the screen locked.` : "shows when the phone reports it. The Wump app keeps counting while the screen is locked and the app is still running."}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-white/60">
            {shareMode === "ghost"
              ? "Ghost hides your pin. Friends still show on your map when the privacy update is on; until then, sharing stops."
              : shareMode === "frozen"
                ? "Frozen keeps the spot you are at now. New GPS fixes do not move the pin."
                : shareMode === "blurred"
                  ? "Blurred shares a city-sized area, about 1 km, instead of your exact spot."
                  : "Precise shares your exact pin with the people you already allow."}
          </p>
        </div>
      )}

      {styleMenu && (
        <div className="absolute top-3 right-16 z-30 w-40 overflow-hidden rounded-2xl bg-white/97 py-1 shadow-2xl ring-1 ring-black/5 backdrop-blur">
          {(Object.keys(WUMP_STYLE_LABEL) as WumpMapStyle[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                if (PLUS_STYLES.includes(st) && !plus?.active) {
                  setStyleMenu(false);
                  onUpgradePlus?.();
                  return;
                }
                setMapStyle(st);
                setStyleMenu(false);
              }}
              className={cn("flex w-full items-center justify-between px-3 py-2 text-left text-xs font-bold", mapStyle === st ? "text-sky-600" : "text-slate-700 hover:bg-slate-50")}
            >
              {st === "streets" ? "Standard" : WUMP_STYLE_LABEL[st]}
              {mapStyle === st ? <span>✓</span> : PLUS_STYLES.includes(st) && !plus?.active ? <Lock className="size-3 text-amber-500" /> : null}
            </button>
          ))}
          {wumpBasemapCredit(undefined, basemapFallback) && <div className="border-t border-slate-100 px-3 py-1.5 text-[10px] font-semibold text-slate-400">{wumpBasemapCredit(undefined, basemapFallback)}</div>}
          <div className="border-t border-slate-100 px-3 py-1.5 text-[10px] font-bold tracking-wide text-slate-400 uppercase">Layers</div>
          <button
            type="button"
            onClick={() => {
              setFogOn((v) => !v);
              setStyleMenu(false);
            }}
            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Fog / scratch
            <span>{fogOn ? "On" : "Off"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const map = mapRef.current;
              if (!map?.setPitch) {
                toast("3D tilt needs the vector map", "info");
                return;
              }
              const next = !tilt;
              setTilt(next);
              map.setPitch(next ? 52 : 0);
              map.setBuildings3D?.(next);
              setStyleMenu(false);
            }}
            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            3D buildings
            <span>{tilt ? "On" : "Off"}</span>
          </button>
          {(
            [
              ["friends", "Friends"],
              ["checkins", "Check-ins"],
              ["saved", "Saved places"],
              ["find", "Find & AirPods"],
              ["transit", "Transit stops"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() =>
                setLayers((cur) => {
                  const next = { ...cur, [id]: !cur[id] };
                  try {
                    localStorage.setItem("wump-map-layers", JSON.stringify(next));
                  } catch {
                    /* private mode */
                  }
                  return next;
                })
              }
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {id === "checkins" && checkins.length ? `${label} · ${checkins.length}` : label}
              <span>{layers[id] ? "On" : "Off"}</span>
            </button>
          ))}
        </div>
      )}

      {Math.abs(bearing) > 2 && (
        <button
          type="button"
          onClick={() => mapRef.current?.resetNorth?.()}
          className={cn(
            "absolute z-10 grid size-11 place-items-center rounded-full bg-white text-slate-700 shadow-lg ring-1 ring-black/5",
            // Full-screen: stack it over the recenter button on the right —
            // bottom-left belongs to the radar there.
            edge ? "right-4 bottom-[calc(var(--wump-dock,0px)+4.6rem)]" : "bottom-40 left-4",
          )}
          aria-label="Reset north"
          title="Reset north"
        >
          <Compass className="size-5" style={{ transform: `rotate(${-bearing}deg)` }} />
        </button>
      )}
      {/* Big-speed driving readout (v1.73.0): a proper dashboard disc in
          car mode, and in full-screen mode once you're actually moving. */}
      {(car || (edge && mySpeed != null && mySpeed >= 14)) && speedText && (
        <div
          className={cn(
            "pointer-events-none absolute z-20 grid place-items-center rounded-full bg-black/85 text-white shadow-2xl ring-2 ring-[#00e5ff]/60 backdrop-blur",
            car ? "bottom-24 left-4 size-24" : "right-4 bottom-[calc(var(--wump-dock,0px)+10.5rem)] size-20",
          )}
          aria-label={`Speed ${speedText}`}
        >
          <div className="text-center leading-none">
            <div className={cn("font-black tabular-nums", car ? "text-3xl" : "text-2xl")}>{speedText.split(" ")[0]}</div>
            <div className="mt-1 text-[9px] font-bold tracking-[0.18em] text-white/60 uppercase">{speedText.split(" ").slice(1).join(" ") || "km/h"}</div>
          </div>
        </div>
      )}
      {car && (
        <div className="absolute right-4 bottom-44 z-20 flex flex-col gap-3">
          <button type="button" onClick={() => zoomBy(1)} className="grid size-16 place-items-center rounded-full bg-black text-3xl font-bold text-white shadow-xl ring-2 ring-white/40" aria-label="Zoom in">
            <Plus className="size-8" />
          </button>
          <button type="button" onClick={() => zoomBy(-1)} className="grid size-16 place-items-center rounded-full bg-black text-3xl font-bold text-white shadow-xl ring-2 ring-white/40" aria-label="Zoom out">
            <Minus className="size-8" />
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setArcade(true)}
        className="wump-glass wump-float wump-slot-3 absolute left-4 z-10 grid size-11 place-items-center rounded-full text-[#ffe56a]"
        aria-label="Arcade"
        title="Arcade"
      >
        <Gamepad2 className="size-4" />
      </button>
      {onUpgradePlus && (
        <button
          type="button"
          onClick={onUpgradePlus}
          className="wump-glass wump-float wump-slot-4 absolute left-4 z-10 grid size-11 place-items-center rounded-full text-[#ff7ae0]"
          aria-label="Premium"
          title="Wump Plus"
        >
          <Crown className="size-4" />
        </button>
      )}
      <button
        type="button"
        onClick={() => setFindOpen((v) => !v)}
        className={cn(
          "wump-glass wump-float wump-slot-5 absolute left-4 z-10 grid place-items-center rounded-full text-[#c084fc]",
          car ? "bottom-64 size-16" : edge ? "size-11" : "bottom-[17.5rem] size-11",
          findOpen && "bg-[#c084fc] text-[#1a1024]",
        )}
        aria-label="Find devices and AirPods"
        title="Find"
        aria-pressed={findOpen}
      >
        <Radio className={car ? "size-7" : "size-4"} />
      </button>
      {onShareMode && (
        <button
          type="button"
          onClick={() => setPrivacyOpen((v) => !v)}
          className={cn(
            "wump-glass wump-float wump-slot-2 absolute left-4 z-10 grid place-items-center rounded-full text-white",
            car ? "bottom-44 size-16" : edge ? "size-11" : "bottom-44 size-11",
            shareMode === "ghost" && "bg-slate-900 text-white",
          )}
          aria-label="Privacy"
          title="Privacy"
        >
          <Lock className={car ? "size-7" : "size-4"} />
        </button>
      )}
      <button
        type="button"
        onClick={recenter}
        className={cn(
          "wump-float absolute z-10 grid place-items-center rounded-full shadow-lg ring-1 transition",
          // Full-screen: recenter joins the right-hand stack (bottom corner)
          // instead of sitting on top of the radar in the left corner.
          car ? "bottom-24 left-4 size-16" : edge ? "right-4 size-11" : "bottom-[6.85rem] left-4 size-11",
          follow ? "bg-[#00e5ff] text-[#041018] ring-[#7af6ff]" : "wump-glass text-[#7af6ff]",
        )}
        aria-label={follow ? "Following you" : "Recenter / follow"}
        title={follow ? "Following" : "Follow me"}
      >
        {follow ? <LocateFixed className={car ? "size-8" : "size-5"} /> : <Crosshair className={car ? "size-8" : "size-5"} />}
      </button>
      {quickMenu && (
        <div className="wump-glass absolute bottom-24 left-1/2 z-20 w-[min(92vw,20rem)] -translate-x-1/2 rounded-3xl p-3 backdrop-blur-xl">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex-1 text-xs font-black tracking-[0.14em] text-[#7af6ff] uppercase">Quick actions</span>
            <span className="text-[10px] text-white/50 tabular-nums">{quickMenu.lat.toFixed(4)}, {quickMenu.lng.toFixed(4)}</span>
            <button type="button" aria-label="Close quick actions" className="grid size-6 place-items-center rounded-full bg-white/10 text-white/80" onClick={() => setQuickMenu(null)}>
              <X className="size-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs font-bold">
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                setTapPlace("Looking up…");
                setTapSave(null);
                void wumpGeocode(lat, lng).then((p) => {
                  const name = wumpPlaceShort(p) || p?.display || "Unknown place";
                  setTapPlace(name);
                  setTapSave({ lat, lng, name, locality: p?.locality || p?.city || null });
                });
              }}
            >
              <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" /> Place info</span>
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const text = `${quickMenu.lat.toFixed(6)}, ${quickMenu.lng.toFixed(6)}`;
                setQuickMenu(null);
                void navigator.clipboard
                  ?.writeText(text)
                  .then(() => toast(`Coordinates copied: ${text}`, "success"))
                  .catch(() => toast(text, "info"));
              }}
            >
              📋 Copy coordinates
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                void wumpGeocode(lat, lng)
                  .then((p) => addCheckin({ name: wumpPlaceShort(p) || p?.display || "Wump check-in", lat, lng }))
                  .then(() => toast("Checked in", "success"))
                  .catch(() => toast("Check-in failed — try again", "error"));
              }}
            >
              🚩 Check in here
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                const b = newBeacon(lat, lng);
                window.dispatchEvent(new CustomEvent("wump-cyber-beacon", { detail: b }));
                void startLiveShare({ label: "Beacon", minutes: 30, lat, lng })
                  .then(() => toast("Beacon dropped — glows for 30 min", "success"))
                  .catch(() => toast("Beacon glowing on your map (live share unavailable)", "info"));
              }}
            >
              📡 Beacon here
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                setMeasuring(true);
                setMeasurePts([[lat, lng]]);
              }}
            >
              📐 Measure from here
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                addPhotoPin({ id: `photo-${Date.now()}`, name: `Photo pin · ${lat.toFixed(3)}, ${lng.toFixed(3)}`, lat, lng });
                toast("Photo pin saved — find it in Photo spots", "success");
              }}
            >
              📸 Save photo pin
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                onSavePlace?.({ name: `Pin · ${lat.toFixed(3)}, ${lng.toFixed(3)}`, lat, lng, source: "tap" });
              }}
            >
              🔖 Save place
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                const text = shareViewText({ lat, lng, live: false });
                if (typeof navigator !== "undefined" && navigator.share) {
                  void navigator.share({ text }).catch(() => {
                    /* dismissed */
                  });
                } else {
                  void navigator.clipboard
                    ?.writeText(text)
                    .then(() => toast("Point copied — paste it anywhere", "success"))
                    .catch(() => toast(text, "info"));
                }
              }}
            >
              🔗 Share this point
            </button>
            <button
              type="button"
              className="rounded-xl bg-white/10 px-2 py-2 text-left"
              onClick={() => {
                const { lat, lng } = quickMenu;
                setQuickMenu(null);
                saveParked({ lat, lng, at: Date.now(), note: null });
                toast("Parked here 🚗 — the pin stays until you clear it", "success");
              }}
            >
              🚗 Parked here
            </button>
          </div>
        </div>
      )}
      {parked && (
        <div
          className={cn(
            "absolute z-20 flex max-w-[16rem] items-center gap-2 rounded-2xl bg-[#fb7185] px-3 py-2 text-[11px] font-bold text-white shadow-lg",
            edge ? "bottom-[calc(var(--wump-dock,0px)+12.8rem)] left-[4.5rem]" : "bottom-[13.8rem] left-4",
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            🚗 Parked
            {myLat != null && myLng != null ? ` · ${formatMeters(haversineMeters(myLat, myLng, parked.lat, parked.lng))} away` : ""}
            {` · ${new Date(parked.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
          </span>
          <button
            type="button"
            className="shrink-0 rounded-full bg-white/25 px-2 py-0.5"
            onClick={() => setTapSave({ lat: parked.lat, lng: parked.lng, name: "Parked car", locality: parked.note })}
          >
            Directions
          </button>
          <button
            type="button"
            aria-label="Clear parked pin"
            className="grid size-5 shrink-0 place-items-center rounded-full bg-white/25"
            onClick={() => {
              clearParked();
              toast("Parked pin cleared", "info");
            }}
          >
            <X className="size-3" />
          </button>
        </div>
      )}
      {(measuring || shownPath) && (
        <div
          className={cn(
            "absolute z-10 max-w-[12rem] rounded-2xl bg-white/95 px-3 py-2 text-[11px] font-semibold text-slate-700 shadow-lg",
            // Full-screen: park the readout right of the float column, above
            // the radar — its old bottom-left spot sat on the radar disc.
            edge ? "bottom-[calc(var(--wump-dock,0px)+9.2rem)] left-[4.5rem]" : "bottom-44 left-4",
          )}
        >
          {measuring && (
            <div>
              {measurePts.length < 2 ? "Tap the map to measure" : formatMeters(measureMeters)}
              {measurePts.length >= 3 && <div className="mt-0.5 text-[#ff5ee7]">Area ≈ {formatArea(polygonAreaM2(measurePts))} (closed shape)</div>}
              <button type="button" className="ml-2 text-sky-600" onClick={() => setMeasurePts([])}>
                Clear
              </button>
            </div>
          )}
          {shownPath && (
            <div>
              {tripNote ? <div className={car ? "text-base" : "text-[11px]"}>{tripNote}</div> : null}
              <button type="button" className="text-violet-700" onClick={() => setShownPath(null)}>
                Hide saved path
              </button>
            </div>
          )}
        </div>
      )}
      {meetup && (
        <div className="wump-meetup-card absolute inset-x-3 top-36 z-30 rounded-2xl bg-white/97 p-3 text-slate-800 shadow-xl">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{meetup.title}</div>
              <div className="truncate text-[11px] text-slate-500">{meetup.place_name || "Meetup"}</div>
            </div>
            <button type="button" onClick={() => setActiveMeetup(null)} className="text-xs font-bold text-slate-400">
              Close
            </button>
          </div>
          <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto text-[11px]">
            {meetup.members.map((member) => (
              <li key={member.user_id} className="flex justify-between gap-2">
                <span className="truncate">{profiles[member.user_id]?.display_name || profiles[member.user_id]?.username || "Friend"}</span>
                <span className="shrink-0 text-slate-500">
                  {member.status}
                  {member.eta_min != null ? ` · ${member.eta_min} min` : ""}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-2 rounded-full bg-slate-900 px-3 py-1 text-[11px] font-bold text-white"
            onClick={() => {
              if (myLat == null || myLng == null) return;
              void getRoute([myLat, myLng], [meetup.lat, meetup.lng], "walk")
                .then((route) => wumpRsvp(meetup.id, "going", Math.max(1, Math.round(route.duration / 60))))
                .then((ok) => {
                  if (ok) void wumpListMeetups().then(setMeetups);
                });
            }}
          >
            Share my route ETA
          </button>
        </div>
      )}
      {/* Full-screen mode hides this FAB: the always-visible search bar
          (with its People scope) is the one search control there (v1.65.2). */}
      {!edge && (
        <button
          type="button"
          onClick={onSearch}
          className={cn("wump-glass wump-float wump-search-fab absolute right-4 z-10 grid place-items-center rounded-full text-[#7af6ff]", car ? "bottom-24 size-16" : "bottom-[6.85rem] size-11")}
          aria-label="Search people"
          title="Find friends"
        >
          <Search className="size-5" />
        </button>
      )}

      {!edge && <div className="absolute inset-x-0 bottom-4 z-10 flex items-end justify-center gap-2.5 px-3">
        <button
          type="button"
          onClick={() => (onFriends || onSearch)()}
          className="relative grid size-[3.85rem] place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-xl ring-2 ring-white/40 active:scale-95"
          aria-label="Friends"
        >
          <UserPlus className="size-5" />
          <span className="absolute -bottom-0.5 text-[8px] font-black tracking-wider">FRIENDS</span>
        </button>
        <button
          type="button"
          onClick={onScratch}
          className="relative grid size-[3.85rem] place-items-center rounded-full bg-gradient-to-br from-[#34d399] to-[#059669] text-white shadow-xl ring-2 ring-white/40 active:scale-95"
          aria-label="Chat"
        >
          <MessageCircle className="size-5" />
          <span className="absolute -bottom-0.5 text-[8px] font-black tracking-wider">CHAT</span>
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          className="grid size-[4.75rem] place-items-center rounded-full bg-gradient-to-br from-[#38bdf8] to-[#0ea5e9] text-white shadow-2xl ring-4 ring-white/55 active:scale-95"
          aria-label={playing ? "Pause music" : "Play music"}
        >
          {playing ? <Pause className="size-7 fill-white" /> : <Play className="ml-0.5 size-7 fill-white" />}
        </button>
        <button
          type="button"
          onClick={onPlaces}
          className="relative grid size-[3.85rem] place-items-center rounded-full bg-gradient-to-br from-[#38bdf8] to-[#2563eb] text-white shadow-xl ring-2 ring-white/40 active:scale-95"
          aria-label="Places"
        >
          <span className="text-center text-[10px] leading-tight font-black">
            <Users className="mx-auto mb-0.5 size-3.5" />
            +{Math.max(placesCount, nearby.length, savedPlaces.length)}
          </span>
        </button>
      </div>}

      {findOpen && (
        <WumpFindPanel
          here={live && myLat != null && myLng != null ? { lat: myLat, lng: myLng, accuracy: myAccuracy ?? null } : null}
          onClose={() => setFindOpen(false)}
          onShow={(lat, lng) => {
            followRef.current = false;
            setFollow(false);
            userPannedRef.current = true;
            const map = mapRef.current;
            if (map?.flyTo) map.flyTo([lat, lng], 16, { duration: 0.55 });
            else map?.setView([lat, lng], 16);
          }}
        />
      )}
      {arcade && <WumpArcade onClose={() => setArcade(false)} />}
      {carDesk && (
        <WumpCarDesk
          onClose={() => setCarDesk(false)}
          onShow={(lat, lng) => {
            setCarDesk(false);
            followRef.current = false;
            setFollow(false);
            const map = mapRef.current;
            if (map?.flyTo) map.flyTo([lat, lng], 16, { duration: 0.6 });
            else map?.setView([lat, lng], 16);
          }}
        />
      )}
      {mojiOpen && myMoji && (
        <div className="wump-glass absolute inset-x-3 z-40 rounded-3xl p-4 text-white" style={{ bottom: "calc(var(--wump-dock, 0px) + 0.75rem)" }}>
          <div className="mb-2 flex items-center">
            <div className="flex-1 text-sm font-bold">{walker ? rankForXp(walker.xp).name : "Character"}</div>
            <button type="button" className="text-xs font-bold text-white/60" onClick={() => setMojiOpen(false)}>Done</button>
          </div>
          {walker && (
            <div className="mb-3">
              <div className="flex justify-between text-[11px] font-semibold text-white/70">
                <span>{walker.xp.toLocaleString()} XP</span>
                <span>{walker.coins} coins</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-[#00e5ff]" style={{ width: `${Math.min(100, nextRank(walker.xp) ? ((walker.xp - rankForXp(walker.xp).xp) / (nextRank(walker.xp)!.xp - rankForXp(walker.xp).xp)) * 100 : 100)}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-white/50">{nextRank(walker.xp) ? `${nextRank(walker.xp)!.xp - walker.xp} XP to ${nextRank(walker.xp)!.name}` : "Top Nexus rank"} · XP only counts real walking</p>
            </div>
          )}
          <div className="mb-3 h-16 w-16" dangerouslySetInnerHTML={{ __html: mojiSvg(myMoji) }} />
          <div className="mb-2 flex gap-2">
            {MOJI_SKINS.map((skin) => (
              <button key={skin} type="button" className="size-7 rounded-full ring-2 ring-white/30" style={{ background: skin }} onClick={() => { const next = { ...myMoji, skin }; setMyMoji(next); saveMyMoji(next); }} />
            ))}
          </div>
          <div className="mb-2 flex gap-2">
            {MOJI_HAIRS.map((hair) => (
              <button key={hair} type="button" className="size-7 rounded-full ring-2 ring-white/30" style={{ background: hair }} onClick={() => { const next = { ...myMoji, hair }; setMyMoji(next); saveMyMoji(next); }} />
            ))}
          </div>
          <div className="mb-2 flex gap-2">
            {onEditProfile && (
              <button type="button" onClick={onEditProfile} className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#120818]">Edit profile</button>
            )}
            {onQuit && (
              <button type="button" onClick={onQuit} className="rounded-full bg-[#ff2bd6] px-3 py-1 text-[11px] font-bold text-white">Quit</button>
            )}
          </div>
          <div className="flex gap-2">
            {(["smile", "cool", "wink"] as const).map((mood) => (
              <button key={mood} type="button" className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold" onClick={() => { const next = { ...myMoji, mood }; setMyMoji(next); saveMyMoji(next); }}>{mood}</button>
            ))}
          </div>
          {walker && (
            <div className="mt-3 flex flex-wrap gap-2">
              {WALKER_OUTFITS.map((outfit) => {
                const owned = walker.unlocked.includes(outfit.id);
                return (
                  <button
                    key={outfit.id}
                    type="button"
                    className="rounded-full px-3 py-1 text-[11px] font-bold text-[#120818]"
                    style={{ background: outfit.color }}
                    onClick={() => {
                      if (!owned) {
                        const bought = buyOutfit(walker, outfit.id);
                        if (!bought.ok) {
                          toast(bought.reason || "Not enough coins", "info");
                          return;
                        }
                        setWalker(saveWalker(bought.state));
                      }
                      const next = { ...myMoji, outfit: outfit.id };
                      setMyMoji(next);
                      saveMyMoji(next);
                    }}
                  >
                    {outfit.name}{owned ? "" : ` · ${outfit.cost}`}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      {profileHref && (
        <a href={profileHref} className="sr-only">
          Profile @{myUsername}
        </a>
      )}
    </div>
  );
}

/** Scale bar + map-centre coordinates chip (v1.73.0). Follows FogScratch's
 *  pattern: reads the camera through the handle on move/zoom, throttled by
 *  animation frame. Tapping the coordinates copies them. */
function MapScaleChip({ mapRef, ready, edge }: { mapRef: RefObject<LMap | null>; ready: boolean; edge?: boolean }) {
  const [view, setView] = useState<{ label: string; px: number; coords: string } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.project || !map.getCenter || !ready) return;
    let raf = 0;
    const update = () => {
      const c = map.getCenter?.();
      if (!c || !map.project) return;
      const mpp = metersPerPixel((p) => map.project!(p), c);
      const bar = mpp ? scaleBar(mpp) : null;
      setView({ label: bar?.label ?? "", px: bar?.px ?? 0, coords: `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}` });
    };
    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    map.on("move", onMove);
    map.on("zoom", onMove);
    return () => {
      cancelAnimationFrame(raf);
      map.off?.("move", onMove);
      map.off?.("zoom", onMove);
    };
  }, [ready, mapRef]);
  if (!view) return null;
  return (
    <div className={cn("absolute z-10 flex items-end gap-2", edge ? "bottom-[calc(var(--wump-dock,0px)+6.3rem)] left-[4.5rem]" : "bottom-[6.9rem] left-4")}>
      {view.px > 0 && (
        <div className="rounded-md bg-black/55 px-1.5 py-1 backdrop-blur" aria-hidden>
          <div className="h-[3px] border-x-2 border-b-2 border-white/90" style={{ width: view.px }} />
          <div className="mt-0.5 text-center text-[9px] font-bold text-white">{view.label}</div>
        </div>
      )}
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard
            ?.writeText(view.coords)
            .then(() => toast(`Map centre copied: ${view.coords}`, "success"))
            .catch(() => toast(view.coords, "info"))
        }
        className="rounded-full bg-black/55 px-2 py-1 text-[10px] font-bold text-white tabular-nums backdrop-blur"
        title="Map centre — tap to copy the coordinates"
      >
        ◎ {view.coords}
      </button>
    </div>
  );
}

function FogScratch({
  mapRef,
  ready,
  points,
}: {
  mapRef: RefObject<LMap | null>;
  ready: boolean;
  points: [number, number][];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const key = points.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join("|");
  useEffect(() => {
    const canvas = canvasRef.current;
    const map = mapRef.current;
    if (!canvas || !map?.project || !ready) return;
    const draw = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(8, 14, 12, 0.78)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "destination-out";
      for (const p of points) {
        const pt = map.project?.(p);
        if (!pt) continue;
        const g = ctx.createRadialGradient(pt.x, pt.y, 10, pt.x, pt.y, 96);
        g.addColorStop(0, "rgba(0,0,0,1)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 96, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    };
    draw();
    const onMove = () => draw();
    map.on("move", onMove);
    map.on("zoom", onMove);
    return () => {
      map.off?.("move", onMove);
      map.off?.("zoom", onMove);
    };
  }, [ready, key, mapRef, points]);
  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-[2]" aria-hidden />;
}
