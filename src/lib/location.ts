"use client";

/** Best-effort device location — Capacitor Geolocation on iPhone/Android shells, else browser Geolocation. */

export type DeviceLocation = {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  source: "capacitor" | "browser";
  at?: number;
};

type CapGeo = {
  getCurrentPosition: (opts?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }) => Promise<{
    coords: {
      latitude: number;
      longitude: number;
      accuracy?: number;
      heading?: number | null;
      speed?: number | null;
    };
  }>;
  watchPosition?: (
    opts: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
    cb: (
      pos: {
        coords: {
          latitude: number;
          longitude: number;
          accuracy?: number;
          heading?: number | null;
          speed?: number | null;
        };
      } | null,
      err?: { message?: string },
    ) => void,
  ) => Promise<string> | string;
  clearWatch?: (opts: { id: string }) => Promise<void>;
  requestPermissions?: () => Promise<{ location: string; coarseLocation?: string }>;
  checkPermissions?: () => Promise<{ location: string; coarseLocation?: string }>;
};

function capGeo(): CapGeo | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { Geolocation?: CapGeo }; isNativePlatform?: () => boolean } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.Geolocation ?? null;
}

export async function requestLocationPermission(): Promise<"granted" | "denied" | "prompt"> {
  const geo = capGeo();
  if (geo?.requestPermissions) {
    try {
      const r = await geo.requestPermissions();
      const s = (r.location || r.coarseLocation || "").toLowerCase();
      if (s.includes("grant") || s === "granted") return "granted";
      if (s.includes("den")) return "denied";
      return "prompt";
    } catch {
      /* fall through */
    }
  }
  if (typeof navigator !== "undefined" && "permissions" in navigator) {
    try {
      const st = await navigator.permissions.query({ name: "geolocation" as PermissionName });
      if (st.state === "granted" || st.state === "denied" || st.state === "prompt") return st.state;
    } catch {
      /* ignore */
    }
  }
  return "prompt";
}

export function geolocationSupport(): "ok" | "missing" | "insecure" {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "missing";
  if (window.isSecureContext === false) return "insecure";
  if (!navigator.geolocation) return "missing";
  return "ok";
}

function browserGeoError(err: { code?: number; message?: string }) {
  if (err.code === 1) return "Location permission denied";
  if (err.code === 3) return "Location timed out";
  return err.message || "Location isn’t available in this browser";
}

export async function getDeviceLocation(opts?: { highAccuracy?: boolean; timeoutMs?: number; maximumAge?: number }): Promise<DeviceLocation> {
  const high = opts?.highAccuracy !== false;
  const timeout = opts?.timeoutMs ?? 15_000;
  const maximumAge = opts?.maximumAge ?? 10_000;
  const support = geolocationSupport();
  if (support === "insecure") throw new Error("Location needs a secure page (https).");
  const geo = capGeo();
  if (geo) {
    try {
      await geo.requestPermissions?.();
      const pos = await geo.getCurrentPosition({ enableHighAccuracy: high, timeout, maximumAge });
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        heading: Number.isFinite(pos.coords.heading as number) ? Number(pos.coords.heading) : null,
        speed: Number.isFinite(pos.coords.speed as number) ? Number(pos.coords.speed) : null,
        source: "capacitor",
        at: Date.now(),
      };
    } catch (e) {
      throw new Error(e instanceof Error ? e.message : "Location unavailable — enable Location Services for Nexus");
    }
  }
  if (!navigator?.geolocation) throw new Error("Location isn’t available in this browser");
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
          speed: Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          source: "browser",
          at: pos.timestamp || Date.now(),
        }),
      (err) => reject(new Error(browserGeoError(err))),
      { enableHighAccuracy: high, timeout, maximumAge },
    );
  });
}

export type LocationWatchHandle = { stop: () => void };

/**
 * Continuous location updates. On Capacitor + UIBackgroundModes:location this can
 * keep refreshing while Bump is Live in the background. Falls back to browser watch.
 */
export async function watchDeviceLocation(
  onLoc: (loc: DeviceLocation) => void,
  onErr?: (msg: string) => void,
  opts?: { highAccuracy?: boolean; maximumAge?: number },
): Promise<LocationWatchHandle> {
  const high = opts?.highAccuracy !== false;
  const maximumAge = opts?.maximumAge ?? 5_000;
  const geo = capGeo();
  if (geo?.watchPosition) {
    try {
      await geo.requestPermissions?.();
      const id = await geo.watchPosition({ enableHighAccuracy: high, timeout: 30_000, maximumAge }, (pos, err) => {
        if (err || !pos) {
          onErr?.(err?.message || "Location watch failed");
          return;
        }
        onLoc({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          heading: Number.isFinite(pos.coords.heading as number) ? Number(pos.coords.heading) : null,
          speed: Number.isFinite(pos.coords.speed as number) ? Number(pos.coords.speed) : null,
          source: "capacitor",
          at: Date.now(),
        });
      });
      const watchId = String(id);
      return {
        stop: () => {
          void geo.clearWatch?.({ id: watchId });
        },
      };
    } catch (e) {
      onErr?.(e instanceof Error ? e.message : "Could not start location watch");
    }
  }
  if (geolocationSupport() === "insecure") {
    onErr?.("Location needs a secure page (https).");
    return { stop: () => {} };
  }
  if (!navigator?.geolocation) {
    onErr?.("Location isn’t available");
    return { stop: () => {} };
  }
  const wid = navigator.geolocation.watchPosition(
    (pos) =>
      onLoc({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
        speed: Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
        source: "browser",
        at: pos.timestamp || Date.now(),
      }),
    (err) => onErr?.(browserGeoError(err)),
    { enableHighAccuracy: high, maximumAge, timeout: 30_000 },
  );
  return {
    stop: () => {
      navigator.geolocation.clearWatch(wid);
    },
  };
}

export function formatMeters(m: number) {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

/** Fresh high-accuracy sample for Wump Live. maximumAge 0 avoids a stale cached pin. */
export function getWumpLocation() {
  return getDeviceLocation({ highAccuracy: true, timeoutMs: 20_000, maximumAge: 0 });
}
