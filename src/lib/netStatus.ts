"use client";

/**
 * Connection status center state (1.31.0): one live snapshot of the
 * link — browser online state, connection type/downlink/RTT from
 * navigator.connection, the realtime link state (nexus:link events),
 * and a measured ping to /api/health. Settings → Network renders it;
 * the outbox and media policy read it too.
 */

import { create } from "zustand";
import type { LinkState } from "./reconnect";
import { connectionQuality, type ConnectionSnapshot } from "./netCore";
import { connectionHints, effectiveDataSaver } from "./dataSaver";
import { sleepPingSimDelay } from "./pingSim";
import { useAppearance } from "@/store/appearance";

export type NetStatusState = ConnectionSnapshot & {
  linkState: LinkState;
  realtimeState: string;
  pingAt: number | null;
};

const initial: NetStatusState = {
  online: typeof navigator !== "undefined" ? navigator.onLine : true,
  effectiveType: null,
  downlinkMbps: null,
  rttMs: null,
  saveData: false,
  pingMs: null,
  linkState: "live",
  realtimeState: "unknown",
  pingAt: null,
};

export const useNetStatus = create<NetStatusState>(() => ({ ...initial }));

type NavConnection = {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (t: string, fn: () => void) => void;
  removeEventListener?: (t: string, fn: () => void) => void;
};

function navConnection(): NavConnection | null {
  if (typeof navigator === "undefined") return null;
  return (navigator as Navigator & { connection?: NavConnection }).connection ?? null;
}

function readConnection(): Partial<NetStatusState> {
  const c = navConnection();
  return {
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
    effectiveType: c?.effectiveType ?? null,
    downlinkMbps: typeof c?.downlink === "number" ? c.downlink : null,
    rttMs: typeof c?.rtt === "number" ? c.rtt : null,
    saveData: !!c?.saveData,
  };
}

export function netSnapshot(): ConnectionSnapshot {
  const s = useNetStatus.getState();
  return {
    online: s.online,
    effectiveType: s.effectiveType,
    downlinkMbps: s.downlinkMbps,
    rttMs: s.rttMs,
    saveData: s.saveData,
    pingMs: s.pingMs,
  };
}

export function netQuality() {
  return connectionQuality(netSnapshot());
}

/** One timed round trip to /api/health. Returns ms or null. */
export async function pingHealth(): Promise<number | null> {
  if (typeof window === "undefined" || !navigator.onLine) return null;
  const t0 = performance.now();
  // High-Ping Tester (founder-only, pingSim.ts): while a run is live the
  // simulated delay lands INSIDE the measured window, so this client's
  // own ping readout grows exactly like a real bad connection. Same
  // request, same cadence — nothing extra is sent.
  await sleepPingSimDelay();
  try {
    const r = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    await r.text();
    return Math.round(performance.now() - t0);
  } catch {
    return null;
  }
}

let started = false;

/** Start watching the link (idempotent). Call once from the app root. */
export function startNetStatus(): () => void {
  if (started || typeof window === "undefined") return () => {};
  started = true;
  useNetStatus.setState(readConnection());

  const conn = navConnection();
  const onConn = () => useNetStatus.setState(readConnection());
  const onOnline = () => useNetStatus.setState({ ...readConnection(), linkState: navigator.onLine ? "reconnecting" : "offline" });
  const onLink = (e: Event) => useNetStatus.setState({ linkState: (e as CustomEvent<LinkState>).detail });
  const onRealtime = (e: Event) => useNetStatus.setState({ realtimeState: String((e as CustomEvent<string>).detail ?? "unknown") });

  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOnline);
  window.addEventListener("nexus:link", onLink);
  window.addEventListener("nexus:realtime", onRealtime);
  conn?.addEventListener?.("change", onConn);

  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const loop = async () => {
    if (stopped) return;
    if (!document.hidden && navigator.onLine) {
      const ms = await pingHealth();
      if (!stopped) useNetStatus.setState({ pingMs: ms, pingAt: Date.now(), ...readConnection() });
    }
    if (stopped) return;
    const saver = effectiveDataSaver(useAppearance.getState().dataSaverChoice, connectionHints());
    timer = setTimeout(() => void loop(), saver ? 120_000 : 60_000);
  };
  void loop();

  return () => {
    stopped = true;
    started = false;
    if (timer) clearTimeout(timer);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOnline);
    window.removeEventListener("nexus:link", onLink);
    window.removeEventListener("nexus:realtime", onRealtime);
    conn?.removeEventListener?.("change", onConn);
  };
}
