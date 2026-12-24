"use client";

/**
 * Wump Cyberpunk HUD (v1.65.0) — floating neon layer over the full-screen
 * map: widgets row, radar minimap, compass, style switcher, trip recorder,
 * meetup mode, check-ins, beacons, collections, snapshots, photo spots,
 * share-my-view and the Wump settings sheet.
 *
 * Map actions go through window CustomEvents consumed by WumpMap
 * (see src/lib/wumpCyber.ts). All HUD state is local; location sharing
 * rules are untouched — the HUD only reads the positions the hub already
 * received under the existing consent model.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Crosshair,
  Flag,
  Gauge,
  History,
  Image as ImageIcon,
  Layers,
  MapPin,
  Play,
  Plus,
  Radio,
  Route,
  Settings2,
  Share2,
  Sparkles,
  Square,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { watchBattery, type BumpNearby } from "@/lib/bump";
import { addCheckin, myCheckins, startLiveShare, type CheckIn } from "@/lib/wumpLive";
import { pinIsLive } from "@/lib/wumpMapStyle";
import type { WumpSavedPlace } from "@/lib/wumpPlaces";
import {
  appendTripPoint,
  beaconActive,
  buildTimeline,
  checkinStreaks,
  crossedAchievements,
  cyberBlip,
  cyberBuzz,
  deleteSnapshot,
  deleteTrip,
  effectiveCyberStyle,
  etaMinutes,
  formatDistance,
  formatDuration,
  groupMidpoint,
  haversineMeters,
  loadAchievements,
  loadCollections,
  loadCyberSettings,
  loadSnapshots,
  loadTrips,
  monthKeyOf,
  nearestByMeters,
  newBeacon,
  pathMeters,
  radarBlips,
  renameSnapshot,
  saveAchievements,
  saveCollections,
  saveCyberSettings,
  saveSnapshot,
  saveTrip,
  shareViewText,
  updateTrip,
  wrappedStats,
  ACHIEVEMENT_MILESTONES,
  CYBER_STYLES,
  type Trip,
  type WumpCollection,
  type WumpCyberSettings,
  type WumpSnapshot,
} from "@/lib/wumpCyber";
import { formatWumpSpeed, loadWumpUnits, saveWumpUnits, type WumpUnits } from "@/lib/wumpUnits";
import { sunChipLabel, sunTimes } from "@/lib/wumpSun";
import { parseGpx, tripToGpx } from "@/lib/wumpGpx";
import { calibratedHeading, calibrationOffset, markedDays, monthGrid, normalizeDeg } from "@/lib/wumpMega";
import { loadPhotoPins, setPhotoPinImage, type PhotoPin } from "@/lib/wumpPhotoPins";
import { CyberCatIcon } from "./WumpCyberIcons";

type Panel = null | "trip" | "meet" | "checkins" | "collections" | "snaps" | "spots" | "settings" | "timeline" | "wrapped" | "share";

const fire = (name: string, detail?: unknown) => {
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    /* ignore */
  }
};

const nameOf = (n: BumpNearby) => n.display_name || n.username || "Friend";

export default function WumpCyberHud({
  myLat,
  myLng,
  myHeading,
  mySpeed,
  myAccuracy,
  myPlaceName,
  live,
  nearby,
  explorePercent,
  savedPlaces,
  onOpenPerson,
  immersive = false,
}: {
  myLat: number | null;
  myLng: number | null;
  myHeading?: number | null;
  mySpeed?: number | null;
  myAccuracy?: number | null;
  myPlaceName?: string | null;
  live: boolean;
  nearby: BumpNearby[];
  explorePercent?: number;
  savedPlaces: WumpSavedPlace[];
  onOpenPerson?: (id: string) => void;
  /** Full-screen mode: the widgets row must clear the EXIT button (v1.65.2). */
  immersive?: boolean;
}) {
  const [settings, setSettings] = useState<WumpCyberSettings>(() => loadCyberSettings());
  const [panel, setPanel] = useState<Panel>(null);
  const [battery, setBattery] = useState<number | null>(null);
  const [chromeHidden, setChromeHidden] = useState(false);
  const idleRef = useRef<number | null>(null);

  // Place/route sheet open (v1.67.0): this HUD is a sibling overlay that
  // paints ABOVE the map card, so while the directions sheet is open the
  // rail, radar and panels step aside instead of clipping its content.
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    const onSheet = (e: Event) => {
      const open = !!(e as CustomEvent<{ open?: boolean }>).detail?.open;
      setSheetOpen(open);
      if (open) setPanel(null);
    };
    window.addEventListener("wump-sheet", onSheet);
    return () => window.removeEventListener("wump-sheet", onSheet);
  }, []);

  // Persist outside the state updater: an updater must stay pure (React may
  // invoke it twice), and saving inside it double-wrote storage and
  // double-dispatched the settings event.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const update = useCallback((patch: Partial<WumpCyberSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    saveCyberSettings(next);
  }, []);

  // Push style + fog to the map only when they actually change — firing on
  // every settings change made the map re-apply its basemap for unrelated
  // toggles (radar, sound, …).
  const pushedFxRef = useRef<string | null>(null);
  useEffect(() => {
    const style = effectiveCyberStyle(settings);
    const key = `${style}|${settings.fog ? 1 : 0}`;
    if (pushedFxRef.current === key) return;
    pushedFxRef.current = key;
    fire("wump-cyber-style", style);
    fire("wump-cyber-fog", { on: settings.fog });
  }, [settings]);

  useEffect(() => watchBattery((n) => setBattery(typeof n === "number" ? Math.round(n) : null)), []);

  // Auto-hide chrome after 4 s idle when enabled; any touch brings it back.
  const wake = useCallback(() => {
    setChromeHidden(false);
    if (idleRef.current) window.clearTimeout(idleRef.current);
    if (settings.autoHideHud) {
      idleRef.current = window.setTimeout(() => setChromeHidden(true), 4000);
    }
  }, [settings.autoHideHud]);
  useEffect(() => {
    wake();
    return () => {
      if (idleRef.current) window.clearTimeout(idleRef.current);
    };
  }, [wake]);

  const fx = useCallback(
    (kind: "pin" | "checkin" | "tap") => {
      if (settings.sound) cyberBlip(kind, settings.soundPack);
      if (settings.haptics) cyberBuzz(kind === "checkin" ? [14, 40, 14] : 10);
    },
    [settings.sound, settings.haptics, settings.soundPack],
  );

  const liveFriends = useMemo(() => nearby.filter((n) => pinIsLive(n)), [nearby]);

  // Units (v1.66.0): the km/mi setting, shared with the rest of Wump.
  const [units, setUnits] = useState<WumpUnits>(() => loadWumpUnits());
  useEffect(() => {
    const onUnits = () => setUnits(loadWumpUnits());
    window.addEventListener("wump-units", onUnits);
    return () => window.removeEventListener("wump-units", onUnits);
  }, []);
  const changeUnits = useCallback((u: WumpUnits) => {
    saveWumpUnits(u);
    setUnits(u);
  }, []);

  // Nearest live friend (v1.66.0) — feeds the widget row.
  const nearestFriend = useMemo(() => nearestByMeters(liveFriends.map((n) => ({ meters: n.meters, n }))), [liveFriends]);

  // Geofence alerts (v1.66.0): a friend who is ALREADY sharing live enters a
  // saved place's radius → one in-app alert per entry. Client-side only.
  const insideRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!settings.friendAlerts || savedPlaces.length === 0) return;
    const next = new Set<string>();
    for (const n of liveFriends) {
      for (const p of savedPlaces) {
        const key = `${n.user_id}:${p.id}`;
        if (haversineMeters(n.lat, n.lng, p.lat, p.lng) <= (p.alert_radius_m ?? 200)) {
          next.add(key);
          if (!insideRef.current.has(key)) {
            toast(`📍 ${nameOf(n)} arrived at ${p.name}`, "info");
            fx("pin");
          }
        }
      }
    }
    insideRef.current = next;
  }, [liveFriends, savedPlaces, settings.friendAlerts, fx]);

  // Exploration achievements (v1.66.0): local badges at explored-% milestones.
  const [unlocked, setUnlocked] = useState<number[]>(() => loadAchievements());
  useEffect(() => {
    if (explorePercent == null) return;
    const crossed = crossedAchievements(explorePercent, unlocked);
    if (!crossed.length) return;
    const next = [...unlocked, ...crossed];
    setUnlocked(next);
    saveAchievements(next);
    for (const m of crossed) toast(`🏆 Explorer badge unlocked — ${m}% of the map explored`, "success");
    fx("checkin");
  }, [explorePercent, unlocked, fx]);
  const heatPoints = useMemo<[number, number][]>(
    () => [
      ...savedPlaces.map((p) => [p.lat, p.lng] as [number, number]),
      ...nearby.filter((n) => n.profile_place_lat != null && n.profile_place_lng != null).map((n) => [n.profile_place_lat as number, n.profile_place_lng as number] as [number, number]),
    ],
    [savedPlaces, nearby],
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-30" onPointerDownCapture={wake}>
      {settings.scanlines && <div className="wump-scanlines absolute inset-0" aria-hidden />}
      {chromeHidden && (
        <button
          type="button"
          aria-label="Show Wump controls"
          onClick={wake}
          style={{ bottom: "calc(var(--wump-dock, 0px) + 0.85rem)" }}
          className="pointer-events-auto absolute left-3 grid size-9 place-items-center rounded-full border border-cyan-300/50 bg-black/60 text-cyan-200 shadow-[0_0_14px_rgba(0,229,255,.45)] backdrop-blur"
        >
          <Layers className="size-4" />
        </button>
      )}

      <div className={cn("absolute inset-0 transition-opacity duration-300", chromeHidden && "pointer-events-none opacity-0")}>
        {/* Widgets row — one compact status line. In full-screen mode it sits
            on the EXIT row, to the right of the button and clear of the
            avatar; it scrolls sideways instead of wrapping onto the search
            bar. Phone battery + style live in the settings sheet (v1.65.2). */}
        <div
          className={cn(
            "flex gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            immersive
              ? "absolute top-[calc(env(safe-area-inset-top,0px)+0.5rem)] left-[6.15rem] max-w-[calc(100%-6.15rem-3.4rem)] items-center"
              : "absolute top-[4.7rem] left-3 max-w-[calc(100%-6rem)] sm:top-3",
          )}
        >
          <Widget label="Live" value={String(liveFriends.length)} accent />
          <Widget label="Explored" value={`${Math.round(explorePercent ?? 0)}%`} />
          <Widget label="GPS" value={myAccuracy != null ? `±${Math.round(myAccuracy)} m` : "—"} />
          {myLat != null && myLng != null && <Widget label="Sun" value={sunChipLabel(sunTimes(myLat, myLng))} />}
          {mySpeed != null && mySpeed > 0.5 && <Widget label="Speed" value={formatWumpSpeed(mySpeed, units) ?? "—"} accent />}
          {nearestFriend && <Widget label="Nearest" value={`${nameOf(nearestFriend.n).slice(0, 12)} · ${formatDistance(nearestFriend.meters)}`} />}
        </div>

        {/* Compass — the stored calibration offset is applied here (v1.73.0) */}
        {myHeading != null && <Compass heading={calibratedHeading(myHeading, settings.compassOffset)} immersive={immersive} />}

        {/* Radar — hidden while the place/route sheet is open (v1.67.0) */}
        {settings.radar && !sheetOpen && myLat != null && myLng != null && (
          <Radar lat={myLat} lng={myLng} friends={nearby} onTap={(id) => onOpenPerson?.(id)} />
        )}

        {/* Action rail — steps aside while the sheet is open (v1.67.0) */}
        <div className={cn("pointer-events-auto absolute top-1/2 right-3 flex -translate-y-1/2 flex-col gap-2 transition-opacity duration-200", sheetOpen && "pointer-events-none opacity-0")} aria-hidden={sheetOpen}>
          <RailBtn label="Fit friends" onClick={() => { fire("wump-cyber-fit"); fx("tap"); }}><Crosshair className="size-4.5" /></RailBtn>
          <RailBtn label="Styles & layers" active={panel === "settings"} onClick={() => setPanel(panel === "settings" ? null : "settings")}><Settings2 className="size-4.5" /></RailBtn>
          <RailBtn label="Trip recorder" active={panel === "trip"} onClick={() => setPanel(panel === "trip" ? null : "trip")}><Route className="size-4.5" /></RailBtn>
          <RailBtn label="Meetup mode" active={panel === "meet"} onClick={() => setPanel(panel === "meet" ? null : "meet")}><Users className="size-4.5" /></RailBtn>
          <RailBtn label="Check-ins" active={panel === "checkins"} onClick={() => setPanel(panel === "checkins" ? null : "checkins")}><Flag className="size-4.5" /></RailBtn>
          <RailBtn label="Collections" active={panel === "collections"} onClick={() => setPanel(panel === "collections" ? null : "collections")}><Layers className="size-4.5" /></RailBtn>
          <RailBtn label="Photo spots" active={panel === "spots"} onClick={() => setPanel(panel === "spots" ? null : "spots")}><Camera className="size-4.5" /></RailBtn>
          <RailBtn label="Location timeline" active={panel === "timeline"} onClick={() => setPanel(panel === "timeline" ? null : "timeline")}><History className="size-4.5" /></RailBtn>
          <RailBtn label="Wump Wrapped" active={panel === "wrapped"} onClick={() => setPanel(panel === "wrapped" ? null : "wrapped")}><Sparkles className="size-4.5" /></RailBtn>
          <RailBtn label="Share my view" active={panel === "share"} onClick={() => setPanel(panel === "share" ? null : "share")}><Share2 className="size-4.5" /></RailBtn>
        </div>

        {panel && !sheetOpen && (
          <div className="wump-glass pointer-events-auto absolute inset-x-3 bottom-24 max-h-[52%] overflow-y-auto overscroll-contain rounded-3xl p-3.5 backdrop-blur-xl sm:inset-x-auto sm:right-16 sm:w-96">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex-1 text-sm font-black tracking-wide text-[#7af6ff] uppercase">
                {panel === "trip" ? "Trip recorder" : panel === "meet" ? "Meetup mode" : panel === "checkins" ? "Check-ins" : panel === "collections" ? "Saved collections" : panel === "snaps" ? "Offline snapshots" : panel === "spots" ? "Photo spots" : panel === "timeline" ? "Your timeline" : panel === "wrapped" ? "Wump Wrapped" : panel === "share" ? "Share my view" : "Wump settings"}
              </span>
              <button type="button" aria-label="Close panel" onClick={() => setPanel(null)} className="grid size-7 place-items-center rounded-full bg-white/10 text-white/80"><X className="size-4" /></button>
            </div>
            {panel === "trip" && <TripPanel myLat={myLat} myLng={myLng} fx={fx} />}
            {panel === "meet" && <MeetPanel me={myLat != null && myLng != null ? { lat: myLat, lng: myLng } : null} nearby={nearby} fx={fx} />}
            {panel === "checkins" && <CheckinsPanel myLat={myLat} myLng={myLng} myPlaceName={myPlaceName} nearby={nearby} fx={fx} />}
            {panel === "collections" && <CollectionsPanel savedPlaces={savedPlaces} />}
            {panel === "snaps" && <SnapsPanel myLat={myLat} myLng={myLng} savedPlaces={savedPlaces} />}
            {panel === "spots" && <SpotsPanel savedPlaces={savedPlaces} />}
            {panel === "timeline" && <TimelinePanel />}
            {panel === "wrapped" && <WrappedPanel explorePercent={explorePercent} />}
            {panel === "share" && (
              <SharePanel
                myLat={myLat}
                myLng={myLng}
                myPlaceName={myPlaceName}
                live={live}
                liveCount={liveFriends.length}
                styleLabel={CYBER_STYLES.find((s) => s.id === effectiveCyberStyle(settings))?.label ?? "Daylight"}
                fx={fx}
              />
            )}
            {panel === "settings" && (
              <SettingsPanel settings={settings} update={update} onSnaps={() => setPanel("snaps")} heatPoints={heatPoints} me={myLat != null && myLng != null ? { lat: myLat, lng: myLng } : null} battery={battery} units={units} onUnits={changeUnits} unlocked={unlocked} heading={myHeading ?? null} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

async function shareView(input: { myLat: number | null; myLng: number | null; myPlaceName?: string | null; live: boolean; fx: (k: "pin" | "checkin" | "tap") => void }) {
  if (input.myLat == null || input.myLng == null) {
    toast("No location fix yet — go Live first", "info");
    return;
  }
  const text = shareViewText({ lat: input.myLat, lng: input.myLng, place: input.myPlaceName, live: input.live });
  try {
    await navigator.clipboard.writeText(text);
    toast("Map view link copied", "success");
  } catch {
    toast(text, "info");
  }
  input.fx("pin");
}

/* ---------------- shareable image cards (v1.66.0) ---------------- */

/** Render a neon info card (title + label/value rows) to a PNG blob. */
function renderInfoCard(title: string, rows: [string, string][], footer: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const c = document.createElement("canvas");
      c.width = 1200;
      c.height = 630;
      const g = c.getContext("2d");
      if (!g) return resolve(null);
      const grad = g.createLinearGradient(0, 0, 1200, 630);
      grad.addColorStop(0, "#0b0714");
      grad.addColorStop(0.55, "#170b2e");
      grad.addColorStop(1, "#041018");
      g.fillStyle = grad;
      g.fillRect(0, 0, 1200, 630);
      g.strokeStyle = "rgba(0,229,255,.16)";
      g.lineWidth = 1;
      for (let x = 0; x <= 1200; x += 60) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, 630);
        g.stroke();
      }
      for (let y = 0; y <= 630; y += 60) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(1200, y);
        g.stroke();
      }
      g.fillStyle = "#ff2bd6";
      g.fillRect(0, 0, 1200, 10);
      g.fillStyle = "#7af6ff";
      g.font = "900 54px system-ui, sans-serif";
      g.fillText(title.slice(0, 34), 64, 120);
      g.font = "700 30px system-ui, sans-serif";
      let y = 210;
      for (const [label, value] of rows.slice(0, 6)) {
        g.fillStyle = "rgba(255,255,255,.55)";
        g.fillText(label.slice(0, 22), 64, y);
        g.fillStyle = "#ffffff";
        const w = g.measureText(label.slice(0, 22)).width;
        g.fillText(value.slice(0, 40), 64 + w + 28, y);
        y += 62;
      }
      g.fillStyle = "rgba(255,255,255,.45)";
      g.font = "600 24px system-ui, sans-serif";
      g.fillText(footer.slice(0, 60), 64, 580);
      c.toBlob((b) => resolve(b), "image/png");
    } catch {
      resolve(null);
    }
  });
}

async function shareOrDownloadCard(blob: Blob | null, filename: string) {
  if (!blob) {
    toast("Couldn't render the card on this device", "error");
    return;
  }
  const file = new File([blob], filename, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "Wump" });
      return;
    } catch {
      /* cancelled — fall through to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast("Card image saved", "success");
}

function SharePanel({ myLat, myLng, myPlaceName, live, liveCount, styleLabel, fx }: { myLat: number | null; myLng: number | null; myPlaceName?: string | null; live: boolean; liveCount: number; styleLabel: string; fx: (k: "pin" | "checkin" | "tap") => void }) {
  const [busy, setBusy] = useState(false);
  const makeCard = async () => {
    if (myLat == null || myLng == null) {
      toast("No location fix yet — go Live first", "info");
      return;
    }
    setBusy(true);
    const blob = await renderInfoCard("🛰️ My Wump view", [
      ["Place", myPlaceName || "On the map"],
      ["Center", `${myLat.toFixed(4)}, ${myLng.toFixed(4)}`],
      ["Style", styleLabel],
      ["Live friends", String(liveCount)],
      ["Sharing", live ? "Live now" : "Not live"],
    ], "Shared from Wump · Nexus");
    setBusy(false);
    fx("pin");
    await shareOrDownloadCard(blob, "wump-view.png");
  };
  return (
    <div className="space-y-2 text-sm text-white/85">
      <p className="text-xs text-white/55">Turn your current map view into a neon image card — where you are, the style, and how many friends are live. Only what's already on your screen.</p>
      <button type="button" disabled={busy} onClick={() => void makeCard()} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#00b8d9] py-2 font-bold text-white disabled:opacity-50">
        <ImageIcon className="size-4" /> {busy ? "Rendering…" : "Create image card"}
      </button>
      <button type="button" onClick={() => void shareView({ myLat, myLng, myPlaceName, live, fx })} className="flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-2 text-xs font-bold">
        <Share2 className="size-4" /> Copy view as text link instead
      </button>
    </div>
  );
}

/* ---------------- location timeline (v1.66.0) ---------------- */

function loadLocalVisits(): { name: string; at: number; lat: number; lng: number }[] {
  try {
    const raw = JSON.parse(localStorage.getItem("nx.wump.visits") || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((v): v is { name: string; at: number; lat: number; lng: number } => !!v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string" && Number.isFinite((v as { at?: unknown }).at) && Number.isFinite((v as { lat?: unknown }).lat) && Number.isFinite((v as { lng?: unknown }).lng))
      .map((v) => ({ name: v.name, at: v.at, lat: v.lat, lng: v.lng }));
  } catch {
    return [];
  }
}

function TimelinePanel() {
  const [checkins, setCheckins] = useState<CheckIn[] | null>(null);
  useEffect(() => {
    void myCheckins().then(setCheckins).catch(() => setCheckins([]));
  }, []);
  const entries = useMemo(() => {
    if (checkins === null) return null;
    const visits = loadLocalVisits().map((v, i) => ({ id: `visit-${v.at}-${i}`, name: v.name, note: "", day: "", lat: v.lat, lng: v.lng, at: v.at }));
    return buildTimeline({ trips: loadTrips(), checkins, visits });
  }, [checkins]);
  if (entries === null) return <p className="text-sm text-white/60">Loading your timeline…</p>;
  if (!entries.length) return <p className="text-sm text-white/60">Nothing yet — record a trip, check in somewhere, or drop a beacon and your day shows up here. Everything stays on this device (plus your own check-ins).</p>;
  let lastDay = "";
  return (
    <div className="space-y-1.5 text-sm text-white/85">
      {entries.map((e) => {
        const day = new Date(e.at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
        const head = day !== lastDay ? day : null;
        lastDay = day;
        return (
          <div key={e.id}>
            {head && <div className="pt-1.5 pb-0.5 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">{head}</div>}
            <div className="flex items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
              <span className="text-base">{e.kind === "trip" ? "🛣️" : e.kind === "checkin" ? "📍" : "⭐"}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold">{e.title}</div>
                <div className="truncate text-[11px] text-white/55">{e.detail}</div>
              </div>
              <span className="shrink-0 text-[11px] text-white/45 tabular-nums">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Wump Wrapped (v1.66.0) ---------------- */

function WrappedPanel({ explorePercent }: { explorePercent?: number }) {
  const [checkins, setCheckins] = useState<CheckIn[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void myCheckins().then(setCheckins).catch(() => setCheckins([]));
  }, []);
  const monthLabel = new Date().toLocaleDateString([], { month: "long", year: "numeric" });
  const stats = useMemo(() => (checkins === null ? null : wrappedStats(loadTrips(), checkins, monthKeyOf(new Date()))), [checkins]);
  if (stats === null) return <p className="text-sm text-white/60">Loading your month…</p>;
  const share = async () => {
    setBusy(true);
    const blob = await renderInfoCard(
      `✨ Wump Wrapped · ${monthLabel}`,
      [
        ["Explored", `${Math.round(explorePercent ?? 0)}% of the map`],
        ["Trips", `${stats.trips} · ${formatDistance(stats.tripDistanceM)}`],
        ["Check-ins", String(stats.checkins)],
        ["Active days", String(stats.activeDays)],
        ["Top place", stats.topPlace ? `${stats.topPlace} ×${stats.topPlaceCount}` : "—"],
      ],
      "Wump Wrapped · made from your own Wump data",
    );
    setBusy(false);
    await shareOrDownloadCard(blob, "wump-wrapped.png");
  };
  return (
    <div className="space-y-3 text-sm text-white/85">
      <p className="text-xs text-white/55">Your {monthLabel} on Wump — from your trips and check-ins on this account. Nothing here leaves your device unless you share the card.</p>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Explored" value={`${Math.round(explorePercent ?? 0)}%`} />
        <Stat label="Trips" value={String(stats.trips)} />
        <Stat label="Check-ins" value={String(stats.checkins)} />
        <Stat label="Trip distance" value={formatDistance(stats.tripDistanceM)} />
        <Stat label="Active days" value={String(stats.activeDays)} />
        <Stat label="Top place" value={stats.topPlace ? `×${stats.topPlaceCount}` : "—"} />
      </div>
      {stats.topPlace && <p className="text-center text-xs text-white/60">Most visited: <span className="font-bold text-[#7af6ff]">{stats.topPlace}</span></p>}
      <button type="button" disabled={busy} onClick={() => void share()} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#ff2bd6] py-2 font-bold text-white disabled:opacity-50">
        <Sparkles className="size-4" /> {busy ? "Rendering…" : "Share my Wrapped card"}
      </button>
    </div>
  );
}

function Widget({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <span className="wump-glass pointer-events-auto inline-flex shrink-0 items-baseline gap-1.5 rounded-full px-2.5 py-1 backdrop-blur-md">
      <span className="text-[9px] font-black tracking-[0.14em] text-white/55 uppercase">{label}</span>
      <span className={cn("text-[11px] font-black tabular-nums", accent ? "text-[#ff5ee7]" : "text-[#7af6ff]")}>{value}</span>
    </span>
  );
}

function RailBtn({ children, label, onClick, active }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid size-10 place-items-center rounded-full border backdrop-blur-md transition",
        active
          ? "border-[#ff2bd6]/70 bg-[#ff2bd6]/25 text-[#ffd7f6] shadow-[0_0_16px_rgba(255,43,214,.5)]"
          : "border-cyan-300/35 bg-black/55 text-cyan-100 shadow-[0_0_12px_rgba(0,229,255,.25)] hover:bg-black/75",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Compact circular compass dial (v1.65.2) — the old scrolling letter strip
 * sat in the search row and collided with the avatar rail. The dial sits
 * under the avatar, beside the search bar, and rotates as one piece.
 */
function Compass({ heading, immersive }: { heading: number; immersive?: boolean }) {
  const pts = [
    { d: "N", x: "50%", y: "7%", cls: "text-[#ff5ee7]" },
    { d: "E", x: "93%", y: "50%", cls: "text-white/70" },
    { d: "S", x: "50%", y: "93%", cls: "text-white/70" },
    { d: "W", x: "7%", y: "50%", cls: "text-white/70" },
  ] as const;
  return (
    <div
      className={cn(
        "wump-glass pointer-events-auto absolute right-3 grid size-11 place-items-center rounded-full backdrop-blur-md",
        // Full-screen: under the avatar, beside the search bar. Card mode:
        // keep the old slot (heading rarely exists outside full-screen).
        immersive ? "top-[calc(env(safe-area-inset-top,0px)+3.35rem)]" : "top-[4.7rem]",
      )}
      aria-label={`Heading ${Math.round(heading)} degrees`}
    >
      <div className="relative size-full transition-transform duration-200" style={{ transform: `rotate(${-heading}deg)` }}>
        {pts.map((p) => (
          <span
            key={p.d}
            className={cn("absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-black", p.cls)}
            style={{ left: p.x, top: p.y }}
          >
            {p.d}
          </span>
        ))}
      </div>
      <span className="absolute top-[3px] left-1/2 h-[7px] w-[2px] -translate-x-1/2 rounded bg-[#ff2bd6]" aria-hidden />
      <span className="absolute size-1 rounded-full bg-[#7af6ff]" aria-hidden />
    </div>
  );
}

function Radar({ lat, lng, friends, onTap }: { lat: number; lng: number; friends: BumpNearby[]; onTap: (id: string) => void }) {
  const { blips, rangeM } = useMemo(
    () => radarBlips({ lat, lng }, friends.map((n) => ({ id: n.user_id, lat: n.lat, lng: n.lng, live: pinIsLive(n), label: nameOf(n) }))),
    [lat, lng, friends],
  );
  return (
    <div
      className="wump-glass pointer-events-auto absolute left-3 rounded-full p-1.5 backdrop-blur-md"
      style={{ bottom: "calc(var(--wump-dock, 0px) + 0.85rem)" }}
    >
      <div className="relative size-24 overflow-hidden rounded-full bg-[#050914]">
        <div className="wump-radar-sweep absolute inset-0 rounded-full" aria-hidden />
        {[0.33, 0.66, 1].map((r) => (
          <span key={r} className="absolute rounded-full border border-cyan-300/25" style={{ inset: `${(1 - r) * 50}%` }} aria-hidden />
        ))}
        <span className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#7af6ff] shadow-[0_0_8px_#00e5ff]" aria-hidden />
        {blips.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-label={`${b.label}, ${b.live ? "live" : "last seen"}`}
            title={b.label}
            onClick={() => onTap(b.id)}
            className={cn("absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full", b.live ? "bg-[#ff2bd6] shadow-[0_0_8px_#ff2bd6]" : "bg-cyan-200/70")}
            style={{ left: `${50 + b.x * 46}%`, top: `${50 + b.y * 46}%` }}
          />
        ))}
        {blips.length === 0 && <span className="absolute inset-x-0 bottom-1.5 text-center text-[8px] font-bold text-white/45">NO CONTACTS</span>}
      </div>
      <div className="pt-1 text-center text-[8px] font-black tracking-[0.16em] text-white/55">RADAR · {formatDistance(rangeM)}</div>
    </div>
  );
}

/* ---------------- trip recorder ---------------- */

function TripPanel({ myLat, myLng, fx }: { myLat: number | null; myLng: number | null; fx: (k: "pin" | "checkin" | "tap") => void }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [trips, setTrips] = useState<Trip[]>(() => loadTrips());
  const [alt, setAlt] = useState<number | null>(null);
  const [, setTick] = useState(0);
  // Journey journal (v1.73.0): which trip is being named / noted, + drafts.
  const [editId, setEditId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const gpxRef = useRef<HTMLInputElement>(null);

  const exportGpx = (t: Trip) => {
    const xml = tripToGpx({ name: t.name || `Wump trip · ${new Date(t.startedAt).toLocaleDateString()}`, points: t.points, startedAt: t.startedAt });
    const url = URL.createObjectURL(new Blob([xml], { type: "application/gpx+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `wump-trip-${t.id}.gpx`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("GPX exported — any map app can open it", "success");
  };

  const importGpx = (file: File) => {
    void file
      .text()
      .then((text) => {
        const parsed = parseGpx(text);
        const imported: Trip = {
          id: `trip-gpx-${Date.now()}`,
          startedAt: Date.now(),
          endedAt: Date.now(),
          points: parsed.points,
          distanceM: pathMeters(parsed.points),
          name: parsed.name,
          note: "Imported from GPX",
        };
        setTrips(saveTrip(imported));
        toast(`Imported “${parsed.name}” · ${formatDistance(imported.distanceM)}`, "success");
      })
      .catch((e: Error) => toast(e.message || "That GPX file could not be read", "error"));
  };

  useEffect(() => {
    if (!trip) return;
    const t = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(t);
  }, [trip]);

  useEffect(() => {
    if (!trip || myLat == null || myLng == null) return;
    setTrip((cur) => (cur ? appendTripPoint(cur, myLat, myLng) : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLat, myLng]);

  useEffect(() => {
    if (!trip || typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => setAlt(p.coords.altitude != null ? Math.round(p.coords.altitude) : null),
      () => {},
      { enableHighAccuracy: false, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [trip]);

  const start = () => {
    if (myLat == null || myLng == null) {
      toast("No location fix yet — go Live first", "info");
      return;
    }
    setTrip({ id: `trip-${Date.now()}`, startedAt: Date.now(), endedAt: null, points: [[myLat, myLng]], distanceM: 0 });
    fx("pin");
  };
  const stop = () => {
    if (!trip) return;
    const done = { ...trip, endedAt: Date.now() };
    if (done.points.length >= 2) setTrips(saveTrip(done));
    setTrip(null);
    fx("checkin");
    toast(`Trip saved · ${formatDistance(done.distanceM)}`, "success");
  };

  return (
    <div className="space-y-3 text-sm text-white/85">
      {trip ? (
        <div className="rounded-2xl bg-black/35 p-3">
          <div className="flex items-center gap-2 text-[#ff5ee7]"><span className="size-2 animate-pulse rounded-full bg-[#ff2bd6]" /><span className="font-black tracking-widest">RECORDING</span></div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Stat label="Distance" value={formatDistance(trip.distanceM)} />
            <Stat label="Time" value={formatDuration(Date.now() - trip.startedAt)} />
            <Stat label="Altitude" value={alt != null ? `${alt} m` : "—"} />
          </div>
          <button type="button" onClick={stop} className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#ff2bd6] py-2 font-bold text-white"><Square className="size-4" /> Stop & save trip</button>
        </div>
      ) : (
        <button type="button" onClick={start} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#00b8d9] py-2 font-bold text-white"><Play className="size-4" /> Start recording a trip</button>
      )}
      <div>
        <input
          ref={gpxRef}
          type="file"
          accept=".gpx,application/gpx+xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importGpx(f);
            e.target.value = "";
          }}
        />
        <button type="button" onClick={() => gpxRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-2 text-xs font-bold text-white/85">
          Import a GPX track
        </button>
        <p className="mt-1 text-[11px] text-white/45">Bring a hike or ride from another app — it lands in your journal below, ready to replay. Export any trip the same way.</p>
      </div>
      <div className="space-y-1.5">
        {trips.length === 0 && <p className="text-xs text-white/55">No saved trips yet. Record a walk or ride and it will live here — on this device only.</p>}
        {trips.map((t) => (
          <div key={t.id} className="rounded-xl bg-white/5 px-2.5 py-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold">{t.name || new Date(t.startedAt).toLocaleString()}</div>
                <div className="text-[11px] text-white/55">{new Date(t.startedAt).toLocaleDateString()} · {formatDistance(t.distanceM)} · {formatDuration((t.endedAt ?? t.startedAt) - t.startedAt)} · {t.points.length} pts</div>
                {t.note && editId !== t.id && <div className="mt-0.5 line-clamp-2 text-[11px] text-white/65 italic">“{t.note}”</div>}
              </div>
              <button type="button" className="rounded-full bg-cyan-400/20 px-2.5 py-1 text-[11px] font-bold text-cyan-100" onClick={() => { fire("wump-cyber-replay", { points: t.points }); fx("tap"); }}>Replay</button>
              <button
                type="button"
                className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80"
                onClick={() => {
                  setEditId(editId === t.id ? null : t.id);
                  setDraftName(t.name ?? "");
                  setDraftNote(t.note ?? "");
                }}
              >
                Journal
              </button>
              <button type="button" className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80" onClick={() => exportGpx(t)}>GPX</button>
              <button type="button" aria-label="Delete trip" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/70" onClick={() => setTrips(deleteTrip(t.id))}><Trash2 className="size-3.5" /></button>
            </div>
            {editId === t.id && (
              <div className="mt-2 space-y-1.5">
                <input value={draftName} onChange={(e) => setDraftName(e.target.value.slice(0, 60))} placeholder="Trip name — e.g. Danube bend loop" className="w-full rounded-lg bg-black/30 px-2.5 py-1.5 text-xs font-semibold text-white outline-none ring-1 ring-white/10 placeholder:text-white/35 focus:ring-[#00e5ff]/60" />
                <textarea value={draftNote} onChange={(e) => setDraftNote(e.target.value.slice(0, 280))} placeholder="Journal note — weather, company, the good bakery…" rows={2} className="w-full resize-none rounded-lg bg-black/30 px-2.5 py-1.5 text-xs text-white outline-none ring-1 ring-white/10 placeholder:text-white/35 focus:ring-[#00e5ff]/60" />
                <button
                  type="button"
                  className="w-full rounded-full bg-[#ff2bd6] py-1.5 text-xs font-bold text-white"
                  onClick={() => {
                    setTrips(updateTrip(t.id, { name: draftName, note: draftNote }));
                    setEditId(null);
                    toast("Journal saved", "success");
                  }}
                >
                  Save journal entry
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-base font-black text-white tabular-nums">{value}</div>
      <div className="text-[9px] font-bold tracking-[0.14em] text-white/50 uppercase">{label}</div>
    </div>
  );
}

/* ---------------- meetup ---------------- */

function MeetPanel({ me, nearby, fx }: { me: { lat: number; lng: number } | null; nearby: BumpNearby[]; fx: (k: "pin" | "checkin" | "tap") => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const mid = useMemo(() => {
    const pts = picked.map((id) => nearby.find((n) => n.user_id === id)).filter((n): n is BumpNearby => !!n).map((n) => ({ lat: n.lat, lng: n.lng }));
    if (me) pts.push(me);
    return pts.length >= 2 ? groupMidpoint(pts) : null;
  }, [picked, nearby, me]);

  // Arrival alerts (v1.66.0): once per participant per meetup session, when
  // they get within 200 m of the midpoint.
  const arrivedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!mid) return;
    for (const id of picked) {
      const n = nearby.find((x) => x.user_id === id);
      if (!n || arrivedRef.current.has(id)) continue;
      if (haversineMeters(n.lat, n.lng, mid.lat, mid.lng) <= 200) {
        arrivedRef.current.add(id);
        toast(`🎉 ${nameOf(n)} arrived at the midpoint`, "success");
        fx("checkin");
      }
    }
  }, [mid, picked, nearby, fx]);

  if (!nearby.length) return <p className="text-sm text-white/60">No friends are sharing right now. Meetup mode lights up when friends are on the map.</p>;
  return (
    <div className="space-y-2 text-sm text-white/85">
      <p className="text-xs text-white/55">Pick friends — Wump finds the middle and estimates everyone's trip. ETAs are straight-line estimates, not road routes.</p>
      {nearby.map((n) => (
        <label key={n.user_id} className="flex cursor-pointer items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
          <input type="checkbox" checked={picked.includes(n.user_id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, n.user_id] : p.filter((x) => x !== n.user_id)))} className="accent-[#ff2bd6]" />
          <span className="flex-1 truncate font-semibold">{nameOf(n)}</span>
          <span className="text-[11px] text-white/55">{formatDistance(n.meters)}</span>
        </label>
      ))}
      {mid && (
        <div className="rounded-2xl bg-black/35 p-3">
          <div className="font-black text-[#7af6ff]">Midpoint</div>
          {picked.map((id) => {
            const n = nearby.find((x) => x.user_id === id);
            if (!n) return null;
            const d = haversineMeters(n.lat, n.lng, mid.lat, mid.lng);
            return <div key={id} className="mt-1 flex justify-between text-xs"><span>{nameOf(n)}</span><span className="tabular-nums">{formatDistance(d)} · ~{etaMinutes(d)} min est.</span></div>;
          })}
          {me && <div className="mt-1 flex justify-between text-xs"><span>You</span><span className="tabular-nums">{formatDistance(haversineMeters(me.lat, me.lng, mid.lat, mid.lng))} · ~{etaMinutes(haversineMeters(me.lat, me.lng, mid.lat, mid.lng))} min est.</span></div>}
          <button type="button" className="mt-2.5 w-full rounded-full bg-[#00b8d9] py-1.5 text-xs font-bold text-white" onClick={() => { fire("wump-cyber-center", { lat: mid.lat, lng: mid.lng, zoom: 14 }); fx("pin"); }}>Center map on midpoint</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- check-ins ---------------- */

function CheckinsPanel({ myLat, myLng, myPlaceName, nearby, fx }: { myLat: number | null; myLng: number | null; myPlaceName?: string | null; nearby: BumpNearby[]; fx: (k: "pin" | "checkin" | "tap") => void }) {
  const [mine, setMine] = useState<CheckIn[]>([]);
  const [stamp, setStamp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cal, setCal] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const load = useCallback(() => {
    void myCheckins().then(setMine).catch(() => setMine([]));
  }, []);
  useEffect(load, [load]);

  const streaks = useMemo(() => checkinStreaks(mine.map((c) => c.created_at)), [mine]);
  const byPlace = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of mine) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [mine]);

  const doCheckin = async () => {
    if (myLat == null || myLng == null) {
      toast("No location fix yet — go Live first", "info");
      return;
    }
    setBusy(true);
    try {
      await addCheckin({ name: myPlaceName || "Somewhere on Wump", lat: myLat, lng: myLng });
      setStamp(true);
      fx("checkin");
      window.setTimeout(() => setStamp(false), 1400);
      load();
    } catch {
      toast("Check-in failed — try again", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative space-y-3 text-sm text-white/85">
      {stamp && <div className="wump-stamp pointer-events-none absolute inset-x-0 top-6 z-10 text-center text-3xl font-black tracking-[0.2em] text-[#ff5ee7]">CHECKED IN</div>}
      <button type="button" disabled={busy} onClick={() => void doCheckin()} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#ff2bd6] py-2 font-bold text-white disabled:opacity-50">
        <MapPin className="size-4" /> Check in here{myPlaceName ? ` · ${myPlaceName}` : ""}
      </button>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Day streak" value={String(streaks.current)} />
        <Stat label="Best streak" value={String(streaks.longest)} />
        <Stat label="Active days" value={String(streaks.total)} />
      </div>
      {/* Check-in calendar (v1.73.0): every day you showed up, as a month grid. */}
      <div className="rounded-2xl bg-black/35 p-3">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex-1 text-xs font-black tracking-wide text-white">
            {new Date(cal.y, cal.m, 1).toLocaleDateString([], { month: "long", year: "numeric" })}
          </span>
          <button
            type="button"
            aria-label="Previous month"
            className="grid size-6 place-items-center rounded-full bg-white/10 text-white/80"
            onClick={() => setCal((c) => ({ y: c.m === 0 ? c.y - 1 : c.y, m: c.m === 0 ? 11 : c.m - 1 }))}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next month"
            className="grid size-6 place-items-center rounded-full bg-white/10 text-white/80"
            onClick={() => setCal((c) => ({ y: c.m === 11 ? c.y + 1 : c.y, m: c.m === 11 ? 0 : c.m + 1 }))}
          >
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-black tracking-wider text-white/40 uppercase">
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="mt-1 space-y-1">
          {monthGrid(cal.y, cal.m, markedDays(mine.map((c) => c.created_at)), new Date().toISOString().slice(0, 10)).map((week, wi) => (
            <div key={wi} className="grid grid-cols-7 gap-1">
              {week.map((cell, ci) => (
                <span
                  key={ci}
                  className={cn(
                    "grid aspect-square place-items-center rounded-lg text-[11px] font-bold tabular-nums",
                    cell.day == null && "opacity-0",
                    cell.marked ? "bg-[#ff2bd6] text-white shadow-[0_0_10px_rgba(255,43,214,0.45)]" : "bg-white/5 text-white/45",
                    cell.today && "ring-2 ring-[#7af6ff]",
                  )}
                >
                  {cell.day ?? ""}
                </span>
              ))}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[10px] text-white/40">Pink days are check-in days. The ring is today.</p>
      </div>
      {byPlace.length > 0 && (
        <div>
          <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Your top spots</div>
          {byPlace.map(([name, count]) => (
            <div key={name} className="flex justify-between rounded-lg bg-white/5 px-2.5 py-1.5 text-xs"><span className="truncate">{name}</span><span className="font-bold text-[#7af6ff]">×{count}</span></div>
          ))}
        </div>
      )}
      {mine.length === 0 && <p className="text-xs text-white/55">No check-ins yet — your first one starts a streak.</p>}
      {nearby.length > 0 && <p className="text-[11px] text-white/45">{nearby.length} friend{nearby.length === 1 ? "" : "s"} on the map near you right now.</p>}
    </div>
  );
}

/* ---------------- collections ---------------- */

function CollectionsPanel({ savedPlaces }: { savedPlaces: WumpSavedPlace[] }) {
  const [cols, setCols] = useState<WumpCollection[]>(() => loadCollections());
  const [name, setName] = useState("");
  const persist = (next: WumpCollection[]) => {
    setCols(next);
    saveCollections(next);
  };
  const keyOf = (p: WumpSavedPlace) => p.id;
  return (
    <div className="space-y-3 text-sm text-white/85">
      <div className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New collection name" className="min-w-0 flex-1 rounded-full bg-black/40 px-3 py-1.5 text-sm outline-none placeholder:text-white/40" />
        <button
          type="button"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-[#00b8d9] text-white disabled:opacity-40"
          disabled={!name.trim()}
          onClick={() => { persist([{ id: `col-${Date.now()}`, name: name.trim(), icon: "star", placeKeys: [] }, ...cols]); setName(""); }}
          aria-label="Create collection"
        >
          <Plus className="size-4" />
        </button>
      </div>
      {cols.length === 0 && <p className="text-xs text-white/55">Collections group your saved places with neon icons — stored on this device.</p>}
      {cols.map((c) => (
        <div key={c.id} className="rounded-2xl bg-white/5 p-2.5">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-[#ff2bd6]/25 text-[#ffd7f6]"><CyberCatIcon id={c.icon} className="size-4" /></span>
            <input
              value={c.name}
              onChange={(e) => persist(cols.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))}
              className="min-w-0 flex-1 bg-transparent font-bold outline-none"
              aria-label="Collection name"
            />
            <select value={c.icon} onChange={(e) => persist(cols.map((x) => (x.id === c.id ? { ...x, icon: e.target.value } : x)))} className="rounded-full bg-black/40 px-1.5 py-1 text-[11px]" aria-label="Collection icon">
              {["star", "heart", "bolt", "coffee", "music", "home", "work", "gem"].map((i) => <option key={i} value={i}>{i}</option>)}
            </select>
            <button type="button" aria-label="Delete collection" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/70" onClick={() => persist(cols.filter((x) => x.id !== c.id))}><Trash2 className="size-3.5" /></button>
          </div>
          <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
            {savedPlaces.length === 0 && <p className="text-[11px] text-white/45">No saved places yet to add.</p>}
            {savedPlaces.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-lg bg-black/25 px-2 py-1 text-xs">
                <input
                  type="checkbox"
                  className="accent-[#00e5ff]"
                  checked={c.placeKeys.includes(keyOf(p))}
                  onChange={(e) => persist(cols.map((x) => x.id === c.id ? { ...x, placeKeys: e.target.checked ? [...x.placeKeys, keyOf(p)] : x.placeKeys.filter((k) => k !== keyOf(p)) } : x))}
                />
                <span className="flex-1 truncate">{p.name}</span>
                <button type="button" className="font-bold text-[#7af6ff]" onClick={(ev) => { ev.preventDefault(); fire("wump-cyber-center", { lat: p.lat, lng: p.lng, zoom: 16 }); }}>View</button>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- snapshots ---------------- */

function SnapsPanel({ myLat, myLng, savedPlaces }: { myLat: number | null; myLng: number | null; savedPlaces: WumpSavedPlace[] }) {
  const [snaps, setSnaps] = useState<WumpSnapshot[]>(() => loadSnapshots());
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const save = () => {
    if (myLat == null || myLng == null) {
      toast("No location fix yet", "info");
      return;
    }
    const near = savedPlaces.filter((p) => haversineMeters(myLat, myLng, p.lat, p.lng) < 3000).map((p) => p.name);
    setSnaps(saveSnapshot({ id: `snap-${Date.now()}`, name: `View · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`, lat: myLat, lng: myLng, zoom: 15, savedAt: Date.now(), places: near }));
    toast("Area snapshot saved for offline", "success");
  };
  return (
    <div className="space-y-2 text-sm text-white/85">
      <p className="text-xs text-white/55">Save this area's card — center, zoom and nearby saved places — to pull up later without a connection.</p>
      <button type="button" onClick={save} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#00b8d9] py-2 font-bold text-white"><Camera className="size-4" /> Snapshot current area</button>
      {snaps.map((s) => (
        <div key={s.id} className="rounded-xl bg-white/5 px-2.5 py-2">
          <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold">{s.name}</div>
            <div className="truncate text-[11px] text-white/55">{s.lat.toFixed(4)}, {s.lng.toFixed(4)} · z{s.zoom}{s.places.length ? ` · ${s.places.slice(0, 3).join(", ")}` : ""}</div>
          </div>
          <button type="button" className="rounded-full bg-cyan-400/20 px-2.5 py-1 text-[11px] font-bold text-cyan-100" onClick={() => fire("wump-cyber-center", { lat: s.lat, lng: s.lng, zoom: s.zoom })}>Open</button>
          <button
            type="button"
            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80"
            onClick={() => {
              setRenameId(renameId === s.id ? null : s.id);
              setRenameDraft(s.name);
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80"
            onClick={() => {
              void (async () => {
                const blob = await renderInfoCard(
                  "📸 Wump snapshot",
                  [
                    ["Saved", new Date(s.savedAt).toLocaleString()],
                    ["Center", `${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}`],
                    ["Zoom", String(s.zoom)],
                    ["Places", s.places.length ? s.places.slice(0, 4).join(", ") : "none saved nearby"],
                  ],
                  "Offline snapshot · Wump",
                );
                await shareOrDownloadCard(blob, `wump-snapshot-${s.id}.png`);
                if (s.places.length) {
                  try {
                    await navigator.clipboard.writeText(s.places.join("\n"));
                    toast("Places list copied too", "info");
                  } catch {
                    /* clipboard unavailable */
                  }
                }
              })();
            }}
          >
            Export
          </button>
          <button type="button" aria-label="Delete snapshot" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/70" onClick={() => setSnaps(deleteSnapshot(s.id))}><Trash2 className="size-3.5" /></button>
          </div>
          {renameId === s.id && (
            <div className="mt-2 flex gap-1.5">
              <input value={renameDraft} onChange={(e) => setRenameDraft(e.target.value.slice(0, 60))} placeholder="Snapshot name" className="min-w-0 flex-1 rounded-lg bg-black/30 px-2.5 py-1.5 text-xs font-semibold text-white outline-none ring-1 ring-white/10 placeholder:text-white/35 focus:ring-[#00e5ff]/60" />
              <button
                type="button"
                className="shrink-0 rounded-full bg-[#ff2bd6] px-3 py-1.5 text-xs font-bold text-white"
                onClick={() => {
                  setSnaps(renameSnapshot(s.id, renameDraft));
                  setRenameId(null);
                }}
              >
                Save
              </button>
            </div>
          )}
        </div>
      ))}
      {snaps.length === 0 && <p className="text-xs text-white/45">No snapshots yet.</p>}
    </div>
  );
}

/* ---------------- photo spots ---------------- */

function SpotsPanel({ savedPlaces }: { savedPlaces: WumpSavedPlace[] }) {
  // Photo pins come from the wumpPhotoPins store (v1.73.0): validated shape,
  // optional attached photo per pin.
  const [photoPins, setPhotoPins] = useState<PhotoPin[]>(() => loadPhotoPins());
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingPinRef = useRef<string | null>(null);

  const attachPhoto = (id: string, file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 960 / Math.max(img.width, img.height, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const { pins: next, saved } = setPhotoPinImage(id, canvas.toDataURL("image/jpeg", 0.72));
      setPhotoPins(next);
      toast(saved ? "Photo attached — it lives on this device only" : "That photo is too large for device storage", saved ? "success" : "error");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast("That image could not be read", "error");
    };
    img.src = url;
  };

  return (
    <div className="space-y-2 text-sm text-white/85">
      <p className="text-xs text-white/55">Your saved places and photo pins — tap one to fly there. Long-press the map to drop a new pin, then attach the photo you took there.</p>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && pendingPinRef.current) attachPhoto(pendingPinRef.current, f);
          pendingPinRef.current = null;
          e.target.value = "";
        }}
      />
      {savedPlaces.map((p) => (
        <button key={p.id} type="button" className="flex w-full items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2 text-left" onClick={() => fire("wump-cyber-center", { lat: p.lat, lng: p.lng, zoom: 16 })}>
          <CyberCatIcon id="camera" className="size-4 shrink-0 text-[#7af6ff]" />
          <span className="min-w-0 flex-1 truncate text-xs font-bold">{p.name}</span>
          <span className="text-[10px] text-white/45">{p.locality ?? "saved"}</span>
        </button>
      ))}
      {photoPins.map((p) => (
        <div key={p.id} className="flex w-full items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
          {p.img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.img} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
          ) : (
            <CyberCatIcon id="camera" className="size-4 shrink-0 text-[#ff5ee7]" />
          )}
          <button type="button" className="min-w-0 flex-1 truncate text-left text-xs font-bold" onClick={() => fire("wump-cyber-center", { lat: p.lat, lng: p.lng, zoom: 16 })}>
            {p.name}
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80"
            onClick={() => {
              if (p.img) {
                const { pins: next, saved } = setPhotoPinImage(p.id, null);
                setPhotoPins(next);
                if (saved) toast("Photo removed from the pin", "info");
                return;
              }
              pendingPinRef.current = p.id;
              fileRef.current?.click();
            }}
          >
            {p.img ? "Remove photo" : "Add photo"}
          </button>
        </div>
      ))}
      {savedPlaces.length === 0 && photoPins.length === 0 && <p className="text-xs text-white/45">Nothing here yet — save a place or drop a pin and it becomes a spot.</p>}
    </div>
  );
}

/* ---------------- settings ---------------- */

function SettingsPanel({ settings, update, onSnaps, heatPoints, me, battery, units, onUnits, unlocked, heading }: { settings: WumpCyberSettings; update: (p: Partial<WumpCyberSettings>) => void; onSnaps: () => void; heatPoints: [number, number][]; me: { lat: number; lng: number } | null; battery?: number | null; units: WumpUnits; onUnits: (u: WumpUnits) => void; unlocked: number[]; heading?: number | null }) {
  const [beacon, setBeacon] = useState<{ lat: number; lng: number; expiresAt: number } | null>(null);
  const toggleHeat = (on: boolean) => {
    update({ heatmap: on });
    fire("wump-cyber-heat", { on, points: heatPoints });
  };
  return (
    <div className="space-y-3 text-sm text-white/85">
      {battery != null && (
        <p className="text-[11px] text-white/50">
          Phone battery <span className="font-bold text-[#ffe56a] tabular-nums">{battery}%</span> · style changes apply from this sheet — the map opens on Daylight (white) unless you pick a neon look.
        </p>
      )}
      <div>
        <div className="mb-1.5 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Map style</div>
        <div className="grid grid-cols-2 gap-1.5">
          {CYBER_STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => update({ style: s.id, autoStyle: false })}
              className={cn("rounded-2xl px-2 py-2 text-left", !settings.autoStyle && settings.style === s.id ? "bg-[#ff2bd6]/25 ring-1 ring-[#ff2bd6]/60" : "bg-white/5 ring-1 ring-white/10")}
            >
              <div className="text-xs font-black">{s.label}</div>
              <div className="mt-0.5 line-clamp-2 text-[10px] text-white/55">{s.blurb}</div>
            </button>
          ))}
        </div>
        <Toggle label="Auto day/night style" hint="Vice Sunset by day, Neon Night after dark" value={settings.autoStyle} onChange={(v) => update({ autoStyle: v })} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Units</div>
        <div className="flex gap-1.5">
          {(["metric", "imperial"] as const).map((u) => (
            <button
              key={u}
              type="button"
              aria-pressed={units === u}
              onClick={() => onUnits(u)}
              className={cn("flex-1 rounded-full py-1.5 text-xs font-bold", units === u ? "bg-[#00e5ff] text-[#041018]" : "bg-white/10 text-white/70")}
            >
              {u === "metric" ? "Kilometres" : "Miles"}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-white/45">Applies to distances and speeds across Wump.</p>
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Overlays</div>
        <Toggle label="Radar minimap" value={settings.radar} onChange={(v) => update({ radar: v })} />
        <Toggle label="Explored heatmap" hint="Glow where you and your saved places have been" value={settings.heatmap} onChange={toggleHeat} />
        <Toggle label="Fog of war" hint="Unexplored areas stay dark" value={settings.fog} onChange={(v) => update({ fog: v })} />
        <Toggle label="Scanlines / grid" value={settings.scanlines} onChange={(v) => update({ scanlines: v })} />
        <Toggle label="Auto-hide HUD" hint="Chrome fades after 4 s — tap to bring it back" value={settings.autoHideHud} onChange={(v) => update({ autoHideHud: v })} />
        <Toggle label="Friend arrival alerts" hint="In-app ping when a friend who is sharing live reaches one of your saved places" value={settings.friendAlerts} onChange={(v) => update({ friendAlerts: v })} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Live & battery</div>
        <Toggle label="Battery-saver Live" hint="While you're Live: the on-screen refresh slows right away, and background GPS switches to a gentler fix from the next Live start" value={settings.batterySaver} onChange={(v) => update({ batterySaver: v })} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Compass calibration</div>
        <p className="text-[11px] text-white/55">
          Phone compasses drift near metal and magnets. Point the top of your phone at true north, then calibrate — or nudge the offset by hand.
          {heading != null ? <> The dial now reads <span className="font-bold text-[#7af6ff] tabular-nums">{Math.round(calibratedHeading(heading, settings.compassOffset))}°</span>.</> : " No compass reading right now — go Live or move the phone in a figure-8 to wake it."}
        </p>
        <div className="mt-1.5 flex gap-1.5">
          <button
            type="button"
            disabled={heading == null}
            onClick={() => heading != null && update({ compassOffset: calibrationOffset(heading) })}
            className="flex-1 rounded-full bg-[#00e5ff] py-1.5 text-xs font-black text-[#041018] disabled:opacity-40"
          >
            Pointing north — calibrate
          </button>
          <button type="button" aria-label="Nudge offset minus 5 degrees" onClick={() => update({ compassOffset: normalizeDeg(settings.compassOffset - 5) })} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold">−5°</button>
          <button type="button" aria-label="Nudge offset plus 5 degrees" onClick={() => update({ compassOffset: normalizeDeg(settings.compassOffset + 5) })} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold">+5°</button>
          {settings.compassOffset !== 0 && (
            <button type="button" onClick={() => update({ compassOffset: 0 })} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold">Reset</button>
          )}
        </div>
        {settings.compassOffset !== 0 && <p className="mt-1 text-[11px] text-white/45">Offset {Math.round(normalizeDeg(settings.compassOffset))}° applied to every compass reading on this device.</p>}
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Accessibility</div>
        <Toggle label="Larger pins" hint="Bigger friend pins on the map" value={settings.largePins} onChange={(v) => update({ largePins: v })} />
        <Toggle label="High-contrast labels" hint="Solid black name plates with a heavy white edge" value={settings.contrastLabels} onChange={(v) => update({ contrastLabels: v })} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Feel</div>
        <Toggle label="UI sounds" hint="Subtle blips on pins and check-ins" value={settings.sound} onChange={(v) => update({ sound: v })} />
        <div className="flex gap-1.5 pt-1">
          {(["neon", "vice"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={settings.soundPack === p}
              onClick={() => update({ soundPack: p })}
              className={cn("flex-1 rounded-full py-1.5 text-xs font-bold", settings.soundPack === p ? "bg-[#ff2bd6] text-white" : "bg-white/10 text-white/70")}
            >
              {p === "neon" ? "Neon pack" : "Vice pack"}
            </button>
          ))}
        </div>
        <Toggle label="Haptics" hint="Vibrate on key actions (mobile)" value={settings.haptics} onChange={(v) => update({ haptics: v })} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Explorer badges</div>
        <div className="flex flex-wrap gap-1.5">
          {ACHIEVEMENT_MILESTONES.map((m) => (
            <span key={m} className={cn("rounded-full px-2.5 py-1 text-[11px] font-black", unlocked.includes(m) ? "bg-[#ffe56a] text-[#241a00]" : "bg-white/8 text-white/40 ring-1 ring-white/10")}>
              {unlocked.includes(m) ? "🏆" : "🔒"} {m}%
            </span>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-white/45">Badges unlock as your explored share of the map grows. Stored on this device.</p>
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Beacon</div>
        {beaconActive(beacon) && beacon ? (
          <p className="text-xs text-white/60">Beacon live until {new Date(beacon.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} — shared through your normal Live sharing, so friends who can see you see the beacon too.</p>
        ) : (
          <button
            type="button"
            className="flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-2 text-xs font-bold"
            onClick={() => {
              if (!me) {
                toast("No location fix yet — go Live first", "info");
                return;
              }
              const b = newBeacon(me.lat, me.lng);
              setBeacon(b);
              fire("wump-cyber-beacon", b);
              void startLiveShare({ label: "Beacon", minutes: 30, lat: me.lat, lng: me.lng })
                .then(() => toast("Beacon dropped — glows for 30 min", "success"))
                .catch(() => toast("Beacon glowing on your map (live share unavailable)", "info"));
            }}
          >
            <Radio className="size-4" /> Drop a 30-min beacon
          </button>
        )}
        <button type="button" className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-2 text-xs font-bold" onClick={onSnaps}>
          <Gauge className="size-4" /> Offline area snapshots
        </button>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/45"><Check className="size-3.5 text-emerald-300" /> Location sharing still follows your normal Wump privacy settings — a beacon is a 30-minute Live share with a beacon label.</p>
      </div>
    </div>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)} className="flex w-full items-center gap-2 rounded-xl px-1 py-1.5 text-left" aria-pressed={value}>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold">{label}</span>
        {hint && <span className="block text-[11px] text-white/50">{hint}</span>}
      </span>
      <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition", value ? "bg-[#ff2bd6]" : "bg-white/15")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white transition-all", value ? "left-[1.375rem]" : "left-0.5")} />
      </span>
    </button>
  );
}
