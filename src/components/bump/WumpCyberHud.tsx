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
  Layers,
  MapPin,
  Play,
  Plus,
  Radio,
  Route,
  Settings2,
  Share2,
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
  checkinStreaks,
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
  loadCollections,
  loadCyberSettings,
  loadSnapshots,
  loadTrips,
  newBeacon,
  radarBlips,
  saveCollections,
  saveCyberSettings,
  saveSnapshot,
  saveTrip,
  shareViewText,
  CYBER_STYLES,
  type Trip,
  type WumpCollection,
  type WumpCyberSettings,
  type WumpSnapshot,
} from "@/lib/wumpCyber";
import { CyberCatIcon } from "./WumpCyberIcons";

type Panel = null | "trip" | "meet" | "checkins" | "collections" | "snaps" | "spots" | "settings";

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
      if (settings.sound) cyberBlip(kind);
      if (settings.haptics) cyberBuzz(kind === "checkin" ? [14, 40, 14] : 10);
    },
    [settings.sound, settings.haptics],
  );

  const liveFriends = useMemo(() => nearby.filter((n) => pinIsLive(n)), [nearby]);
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
          {mySpeed != null && mySpeed > 0.5 && <Widget label="Speed" value={`${Math.round(mySpeed * 3.6)} km/h`} accent />}
        </div>

        {/* Compass */}
        {myHeading != null && <Compass heading={myHeading} immersive={immersive} />}

        {/* Radar */}
        {settings.radar && myLat != null && myLng != null && (
          <Radar lat={myLat} lng={myLng} friends={nearby} onTap={(id) => onOpenPerson?.(id)} />
        )}

        {/* Action rail */}
        <div className="pointer-events-auto absolute top-1/2 right-3 flex -translate-y-1/2 flex-col gap-2">
          <RailBtn label="Fit friends" onClick={() => { fire("wump-cyber-fit"); fx("tap"); }}><Crosshair className="size-4.5" /></RailBtn>
          <RailBtn label="Styles & layers" active={panel === "settings"} onClick={() => setPanel(panel === "settings" ? null : "settings")}><Settings2 className="size-4.5" /></RailBtn>
          <RailBtn label="Trip recorder" active={panel === "trip"} onClick={() => setPanel(panel === "trip" ? null : "trip")}><Route className="size-4.5" /></RailBtn>
          <RailBtn label="Meetup mode" active={panel === "meet"} onClick={() => setPanel(panel === "meet" ? null : "meet")}><Users className="size-4.5" /></RailBtn>
          <RailBtn label="Check-ins" active={panel === "checkins"} onClick={() => setPanel(panel === "checkins" ? null : "checkins")}><Flag className="size-4.5" /></RailBtn>
          <RailBtn label="Collections" active={panel === "collections"} onClick={() => setPanel(panel === "collections" ? null : "collections")}><Layers className="size-4.5" /></RailBtn>
          <RailBtn label="Photo spots" active={panel === "spots"} onClick={() => setPanel(panel === "spots" ? null : "spots")}><Camera className="size-4.5" /></RailBtn>
          <RailBtn label="Share my view" onClick={() => void shareView({ myLat, myLng, myPlaceName, live, fx })}><Share2 className="size-4.5" /></RailBtn>
        </div>

        {panel && (
          <div className="wump-glass pointer-events-auto absolute inset-x-3 bottom-24 max-h-[52%] overflow-y-auto overscroll-contain rounded-3xl p-3.5 backdrop-blur-xl sm:inset-x-auto sm:right-16 sm:w-96">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex-1 text-sm font-black tracking-wide text-[#7af6ff] uppercase">
                {panel === "trip" ? "Trip recorder" : panel === "meet" ? "Meetup mode" : panel === "checkins" ? "Check-ins" : panel === "collections" ? "Saved collections" : panel === "snaps" ? "Offline snapshots" : panel === "spots" ? "Photo spots" : "Wump settings"}
              </span>
              <button type="button" aria-label="Close panel" onClick={() => setPanel(null)} className="grid size-7 place-items-center rounded-full bg-white/10 text-white/80"><X className="size-4" /></button>
            </div>
            {panel === "trip" && <TripPanel myLat={myLat} myLng={myLng} fx={fx} />}
            {panel === "meet" && <MeetPanel me={myLat != null && myLng != null ? { lat: myLat, lng: myLng } : null} nearby={nearby} fx={fx} />}
            {panel === "checkins" && <CheckinsPanel myLat={myLat} myLng={myLng} myPlaceName={myPlaceName} nearby={nearby} fx={fx} />}
            {panel === "collections" && <CollectionsPanel savedPlaces={savedPlaces} />}
            {panel === "snaps" && <SnapsPanel myLat={myLat} myLng={myLng} savedPlaces={savedPlaces} />}
            {panel === "spots" && <SpotsPanel savedPlaces={savedPlaces} />}
            {panel === "settings" && (
              <SettingsPanel settings={settings} update={update} onSnaps={() => setPanel("snaps")} heatPoints={heatPoints} me={myLat != null && myLng != null ? { lat: myLat, lng: myLng } : null} battery={battery} />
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
      <div className="space-y-1.5">
        {trips.length === 0 && <p className="text-xs text-white/55">No saved trips yet. Record a walk or ride and it will live here — on this device only.</p>}
        {trips.map((t) => (
          <div key={t.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold">{new Date(t.startedAt).toLocaleString()} </div>
              <div className="text-[11px] text-white/55">{formatDistance(t.distanceM)} · {formatDuration((t.endedAt ?? t.startedAt) - t.startedAt)} · {t.points.length} pts</div>
            </div>
            <button type="button" className="rounded-full bg-cyan-400/20 px-2.5 py-1 text-[11px] font-bold text-cyan-100" onClick={() => { fire("wump-cyber-replay", { points: t.points }); fx("tap"); }}>Replay</button>
            <button type="button" aria-label="Delete trip" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/70" onClick={() => setTrips(deleteTrip(t.id))}><Trash2 className="size-3.5" /></button>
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
        <div key={s.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold">{s.name}</div>
            <div className="truncate text-[11px] text-white/55">{s.lat.toFixed(4)}, {s.lng.toFixed(4)} · z{s.zoom}{s.places.length ? ` · ${s.places.slice(0, 3).join(", ")}` : ""}</div>
          </div>
          <button type="button" className="rounded-full bg-cyan-400/20 px-2.5 py-1 text-[11px] font-bold text-cyan-100" onClick={() => fire("wump-cyber-center", { lat: s.lat, lng: s.lng, zoom: s.zoom })}>Open</button>
          <button type="button" aria-label="Delete snapshot" className="grid size-7 place-items-center rounded-full bg-white/10 text-white/70" onClick={() => setSnaps(deleteSnapshot(s.id))}><Trash2 className="size-3.5" /></button>
        </div>
      ))}
      {snaps.length === 0 && <p className="text-xs text-white/45">No snapshots yet.</p>}
    </div>
  );
}

/* ---------------- photo spots ---------------- */

function SpotsPanel({ savedPlaces }: { savedPlaces: WumpSavedPlace[] }) {
  const [photoPins] = useState<{ id: string; name: string; lat: number; lng: number }[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("nexus.wump.photopins.v1") || "[]") as unknown;
      if (!Array.isArray(raw)) return [];
      // Validate the stored shape — a corrupt entry used to crash the panel.
      return raw.filter(
        (p): p is { id: string; name: string; lat: number; lng: number } =>
          !!p && typeof p === "object" && typeof (p as { id?: unknown }).id === "string" && typeof (p as { name?: unknown }).name === "string" && Number.isFinite((p as { lat?: unknown }).lat) && Number.isFinite((p as { lng?: unknown }).lng),
      );
    } catch {
      return [];
    }
  });
  return (
    <div className="space-y-2 text-sm text-white/85">
      <p className="text-xs text-white/55">Your saved places and photo pins — tap one to fly there. Long-press the map to drop a new pin.</p>
      {savedPlaces.map((p) => (
        <button key={p.id} type="button" className="flex w-full items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2 text-left" onClick={() => fire("wump-cyber-center", { lat: p.lat, lng: p.lng, zoom: 16 })}>
          <CyberCatIcon id="camera" className="size-4 shrink-0 text-[#7af6ff]" />
          <span className="min-w-0 flex-1 truncate text-xs font-bold">{p.name}</span>
          <span className="text-[10px] text-white/45">{p.locality ?? "saved"}</span>
        </button>
      ))}
      {photoPins.map((p) => (
        <button key={p.id} type="button" className="flex w-full items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2 text-left" onClick={() => fire("wump-cyber-center", { lat: p.lat, lng: p.lng, zoom: 16 })}>
          <CyberCatIcon id="camera" className="size-4 shrink-0 text-[#ff5ee7]" />
          <span className="min-w-0 flex-1 truncate text-xs font-bold">{p.name}</span>
          <span className="text-[10px] text-white/45">photo pin</span>
        </button>
      ))}
      {savedPlaces.length === 0 && photoPins.length === 0 && <p className="text-xs text-white/45">Nothing here yet — save a place or drop a pin and it becomes a spot.</p>}
    </div>
  );
}

/* ---------------- settings ---------------- */

function SettingsPanel({ settings, update, onSnaps, heatPoints, me, battery }: { settings: WumpCyberSettings; update: (p: Partial<WumpCyberSettings>) => void; onSnaps: () => void; heatPoints: [number, number][]; me: { lat: number; lng: number } | null; battery?: number | null }) {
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
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Overlays</div>
        <Toggle label="Radar minimap" value={settings.radar} onChange={(v) => update({ radar: v })} />
        <Toggle label="Explored heatmap" hint="Glow where you and your saved places have been" value={settings.heatmap} onChange={toggleHeat} />
        <Toggle label="Fog of war" hint="Unexplored areas stay dark" value={settings.fog} onChange={(v) => update({ fog: v })} />
        <Toggle label="Scanlines / grid" value={settings.scanlines} onChange={(v) => update({ scanlines: v })} />
        <Toggle label="Auto-hide HUD" hint="Chrome fades after 4 s — tap to bring it back" value={settings.autoHideHud} onChange={(v) => update({ autoHideHud: v })} />
      </div>
      <div>
        <div className="mb-1 text-[10px] font-black tracking-[0.16em] text-white/50 uppercase">Feel</div>
        <Toggle label="UI sounds" hint="Subtle blips on pins and check-ins" value={settings.sound} onChange={(v) => update({ sound: v })} />
        <Toggle label="Haptics" hint="Vibrate on key actions (mobile)" value={settings.haptics} onChange={(v) => update({ haptics: v })} />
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
