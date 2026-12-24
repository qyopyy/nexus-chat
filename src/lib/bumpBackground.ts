"use client";

/**
 * Keeps Wump Live while backgrounded (Capacitor + UIBackgroundModes:location).
 * GPS watch for realtime moving pins + mandatory 5-minute safety republish.
 */

import { supabase } from "./supabase";
import { getWumpLocation, watchDeviceLocation, type DeviceLocation, type LocationWatchHandle } from "./location";
import { resetWumpFix, takeWumpFix } from "./wumpFix";
import { bumpExpireStale, bumpNearby, bumpPublishSample, type BumpNearby, type BumpVisible } from "./bump";
import { wumpExploreMark } from "./wumpPlaces";
import { isNativeApp } from "./useMobile";
import { haptic } from "./haptics";
import { useApp } from "@/store/app";
import { loadWumpPrivacyLocal, refreshWumpPrivacyThrottled } from "./wumpPrivacy";
import { allowHourlyAlert, loadAlertPrefs } from "./wumpAlerts";
import { quietHoursActive } from "./wumpQuiet";
import { tabHidden } from "./visiblePoll";
import { loadCyberSettings } from "./wumpCyber";

/** Battery-saver Live (v1.73.0), read once per Live start from the Wump settings. */
const batterySaverOn = () => {
  try {
    return loadCyberSettings().batterySaver;
  } catch {
    return false;
  }
};

type CapLN = {
  requestPermissions?: () => Promise<{ display?: string }>;
  schedule?: (o: { notifications: Record<string, unknown>[] }) => Promise<unknown>;
  createChannel?: (o: Record<string, unknown>) => Promise<unknown>;
};

/** Mandatory floor — refresh published pin at least every 5 minutes while Live */
export const WUMP_REFRESH_MS = 5 * 60_000;
/** Moving: publish often so friends see you live */
const WATCH_THROTTLE_MOVING_MS = 3_000;
/** Stationary: slower publishes to save battery */
const WATCH_THROTTLE_IDLE_MS = 12_000;
/** Treat as moving above this ground speed (m/s ≈ walking) */
const MOVING_SPEED_MPS = 0.6;

let watch: LocationWatchHandle | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let nearbyPoll: ReturnType<typeof setInterval> | null = null;
let autoStop: ReturnType<typeof setTimeout> | null = null;
let running = false;
let lastPublish = 0;
let lastLat: number | null = null;
let lastLng: number | null = null;
let knownNearby = new Set<string>();
let opts: {
  visible: BumpVisible;
  label: string | null;
  alerts: boolean;
  radiusM: number;
  onNearby?: (rows: BumpNearby[]) => void;
  onLocation?: (lat: number, lng: number, meta?: { heading: number | null; speed: number | null; accuracy: number | null }) => void;
  onExplore?: () => void;
  background: boolean;
} = { visible: "friends", label: null, alerts: true, radiusM: 800, background: true };

/** @capacitor-community/background-geolocation (Wump IPA ≥ this build): keeps GPS + JS alive when the app is closed to the background. */
type BgGeo = {
  addWatcher: (
    o: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
    cb: (loc?: { latitude: number; longitude: number; accuracy?: number; bearing?: number | null; speed?: number | null }, err?: { code?: string; message?: string }) => void,
  ) => Promise<string>;
  removeWatcher: (o: { id: string }) => Promise<void>;
  openSettings?: () => Promise<void>;
};
function bgGeo(): BgGeo | null {
  if (typeof window === "undefined" || !isNativeApp()) return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { BackgroundGeolocation?: BgGeo }; isPluginAvailable?: (n: string) => boolean } }).Capacitor;
  if (cap?.isPluginAvailable && !cap.isPluginAvailable("BackgroundGeolocation")) return null;
  return cap?.Plugins?.BackgroundGeolocation ?? null;
}
let bgWatcherId: string | null = null;

/** true when this app build can share location with the app in the background / screen locked */
export const wumpBackgroundCapable = () => !!bgGeo();

function ln(): CapLN | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: CapLN } } }).Capacitor;
  return cap?.Plugins?.LocalNotifications ?? null;
}

function movedEnough(lat: number, lng: number) {
  if (lastLat == null || lastLng == null) return true;
  const dLat = (lat - lastLat) * 111_320;
  const dLng = (lng - lastLng) * 111_320 * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng) >= 8; // ≥ ~8 m
}

let lastGeocodeAt = 0;
let lastGeocodeLat: number | null = null;
let lastGeocodeLng: number | null = null;

function shouldGeocode(lat: number, lng: number, force: boolean) {
  if (force) return true;
  if (lastGeocodeLat == null || lastGeocodeLng == null) return true;
  if (Date.now() - lastGeocodeAt < 45_000) return false;
  const dLat = (lat - lastGeocodeLat) * 111_320;
  const dLng = (lng - lastGeocodeLng) * 111_320 * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng) >= 40; // ~40 m before re-resolving a street name
}

async function publishQuiet(loc: DeviceLocation, force = false) {
  const accepted = takeWumpFix({
    lat: loc.lat,
    lng: loc.lng,
    accuracy: loc.accuracy,
    heading: loc.heading,
    speed: loc.speed,
    at: loc.at ?? Date.now(),
  });
  if (!accepted) return;
  loc = { ...loc, ...accepted };
  // Keep the local pin live even when the server publish is throttled.
  opts.onLocation?.(loc.lat, loc.lng, { heading: loc.heading, speed: loc.speed, accuracy: loc.accuracy });
  const now = Date.now();
  const moving = (loc.speed != null && loc.speed >= MOVING_SPEED_MPS) || movedEnough(loc.lat, loc.lng);
  const throttle = moving ? WATCH_THROTTLE_MOVING_MS : WATCH_THROTTLE_IDLE_MS;
  if (!force && now - lastPublish < throttle) return;
  lastPublish = now;
  const geocode = shouldGeocode(loc.lat, loc.lng, force);
  if (geocode) {
    lastGeocodeAt = now;
    lastGeocodeLat = loc.lat;
    lastGeocodeLng = loc.lng;
  }
  lastLat = loc.lat;
  lastLng = loc.lng;
  const userId = useApp.getState().userId;
  const priv = userId ? await refreshWumpPrivacyThrottled(userId) : loadWumpPrivacyLocal();
  if (!priv.wump_share_enabled) return;
  const ok = await bumpPublishSample(loc, opts.visible, opts.label, { geocode, filtered: true });
  if (typeof window !== "undefined") {
    const { readBatteryPct } = await import("./bump");
    const pct = await readBatteryPct();
    window.dispatchEvent(new CustomEvent("wump-battery-level", { detail: pct }));
  }
  if (ok) {
    void import("./wumpWalker").then((m) => m.noteWalk({ lat: loc.lat, lng: loc.lng, at: Date.now() }));
    // Fog-of-war style exploration cells (server-side, no IPA)
    void wumpExploreMark(loc.lat, loc.lng).then((r) => {
      if (r) opts.onExplore?.();
    });
  }
}

async function notifyNearby(rows: BumpNearby[]) {
  if (!opts.alerts) return;
  if (!allowHourlyAlert(loadAlertPrefs(), quietHoursActive())) return;
  const priv = loadWumpPrivacyLocal();
  if (!priv.wump_allow_nearby_alerts) return;
  const fresh = rows.filter((r) => !knownNearby.has(r.user_id));
  for (const r of rows) knownNearby.add(r.user_id);
  if (!fresh.length) return;
  haptic.medium();
  const profiles = useApp.getState().profiles;
  const names = fresh.slice(0, 3).map((r) => profiles[r.user_id]?.display_name || profiles[r.user_id]?.username || "Someone");
  const title = fresh.length === 1 ? `${names[0]} is nearby` : `${fresh.length} people nearby`;
  const body =
    fresh.length === 1
      ? `${Math.round(fresh[0].meters)} m away on Wump`
      : names.join(", ") + (fresh.length > 3 ? "…" : "");

  const api = ln();
  if (!api?.schedule) return;
  try {
    await api.requestPermissions?.();
    await api.createChannel?.({ id: "bump", name: "Wump nearby", importance: 4, vibration: true, sound: "default" });
    await api.schedule({
      notifications: [
        {
          id: 710_000 + (Date.now() % 10_000),
          title,
          body,
          schedule: { at: new Date(Date.now() + 200) },
          channelId: "bump",
          extra: { kind: "bump-nearby" },
        },
      ],
    });
  } catch {
    /* ignore */
  }
}

function onNearbyVisible() {
  if (running && !tabHidden()) void refreshNearby();
}

async function refreshNearby() {
  try {
    const rows = await bumpNearby(opts.radiusM);
    opts.onNearby?.(rows);
    await notifyNearby(rows);
  } catch {
    /* not live yet */
  }
}

export function bumpBackgroundRunning() {
  return running;
}

export async function startBumpBackground(input: {
  visible: BumpVisible;
  label?: string | null;
  alerts?: boolean;
  autoStopMinutes?: number;
  radiusM?: number;
  onNearby?: (rows: BumpNearby[]) => void;
  onLocation?: (lat: number, lng: number, meta?: { heading: number | null; speed: number | null; accuracy: number | null }) => void;
  onExplore?: () => void;
  /** When false, keep a foreground GPS watch and skip the native background plugin. */
  background?: boolean;
}) {
  await stopBumpBackground({ clearServer: false });
  opts = {
    visible: input.visible,
    label: input.label?.trim() || null,
    alerts: input.alerts !== false,
    radiusM: input.radiusM ?? 800,
    onNearby: input.onNearby,
    onLocation: input.onLocation,
    onExplore: input.onExplore,
    background: input.background !== false,
  };
  knownNearby = new Set();
  lastLat = null;
  lastLng = null;
  lastPublish = 0;
  resetWumpFix();
  running = true;
  void bumpExpireStale();

  // Native background GPS (survives app switch / screen lock) when the plugin is in this build
  const bg = opts.background ? bgGeo() : null;
  if (bg) {
    try {
      bgWatcherId = await bg.addWatcher(
        { backgroundTitle: "Wump Live", backgroundMessage: "Sharing your location with friends — tap to open", requestPermissions: true, stale: false, distanceFilter: 10 },
        (loc, err) => {
          if (err) {
            if (err.code === "NOT_AUTHORIZED") void bg.openSettings?.();
            return;
          }
          if (!loc || !running) return;
          void publishQuiet({ lat: loc.latitude, lng: loc.longitude, accuracy: loc.accuracy ?? null, heading: loc.bearing ?? null, speed: loc.speed ?? null, source: "capacitor" });
        },
      );
    } catch {
      bgWatcherId = null;
    }
  }

  // Continuous GPS → realtime moving pin (foreground; also the fallback on older builds)
  // Battery-saver: a gentler fix (no high-accuracy lock, 5 s cache) instead.
  const saver = batterySaverOn();
  if (!bgWatcherId) watch = await watchDeviceLocation(
    (loc) => {
      void publishQuiet(loc);
    },
    () => {
      /* heartbeat / 5-min floor covers gaps */
    },
    saver ? { highAccuracy: false, maximumAge: 5_000 } : { highAccuracy: true, maximumAge: 0 },
  );

  // Mandatory 5-minute floor + faster interim heartbeat on native
  const tickMs = isNativeApp() ? Math.min(saver ? 90_000 : 45_000, WUMP_REFRESH_MS) : WUMP_REFRESH_MS;
  heartbeat = setInterval(() => {
    if (!running) return;
    void (async () => {
      try {
        const loc = await getWumpLocation();
        await publishQuiet(loc, true);
      } catch {
        /* ignore */
      }
    })();
  }, tickMs);

  // Nearby poll — fast enough to feel live when friends move
  nearbyPoll = setInterval(() => {
    if (!running) return;
    // Web tabs in the background do not need a live nearby list. Native Live keeps a slower poll for alerts.
    if (tabHidden() && !isNativeApp()) return;
    void refreshNearby();
  }, saver ? 30_000 : isNativeApp() ? 12_000 : 15_000);
  void refreshNearby();
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onNearbyVisible);
  }

  if (input.autoStopMinutes && input.autoStopMinutes > 0) {
    autoStop = setTimeout(() => {
      void stopBumpBackground({ clearServer: true });
    }, input.autoStopMinutes * 60_000);
  }
}

export async function stopBumpBackground(optsStop?: { clearServer?: boolean }) {
  running = false;
  watch?.stop();
  watch = null;
  if (bgWatcherId) {
    const id = bgWatcherId;
    bgWatcherId = null;
    void bgGeo()?.removeWatcher({ id }).catch(() => {});
  }
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  if (nearbyPoll) clearInterval(nearbyPoll);
  nearbyPoll = null;
  if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onNearbyVisible);
  if (autoStop) clearTimeout(autoStop);
  autoStop = null;
  resetWumpFix();
  if (optsStop?.clearServer !== false) {
    try {
      await supabase.rpc("bump_clear");
    } catch {
      /* ignore */
    }
  }
}

export function updateBumpBackgroundOptions(
  partial: Partial<{
    visible: BumpVisible;
    label: string | null;
    alerts: boolean;
    radiusM: number;
    onLocation?: (lat: number, lng: number, meta?: { heading: number | null; speed: number | null; accuracy: number | null }) => void;
    onExplore?: () => void;
  }>,
) {
  opts = { ...opts, ...partial };
}
