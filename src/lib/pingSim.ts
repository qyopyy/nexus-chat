"use client";

/**
 * High-Ping Tester (1.45.0) — founder-only QA tool, pure logic + store.
 *
 * What it is: a LOCAL simulation. The founder (site rank 5 only — the
 * owner at rank 4 and every admin below do NOT qualify, same gate as
 * founder listen-in) can add artificial latency + jitter to his OWN
 * client to check that Nexus detects a bad connection and surfaces it:
 * the call quality readout flips to Poor, the net-status ping grows,
 * and other participants see a "ping test" chip on him.
 *
 * What it is not: it never touches anyone else's connection, never
 * generates extra network traffic (the normal health/version cadence
 * is simply answered later, on this device only), never targets any
 * external host, and it hard-expires after 2 minutes.
 */

import { create } from "zustand";
import { isFounderRank } from "./listenIn.ts";

/** Most added latency the tester may simulate: 2 s. */
export const PING_SIM_MAX_ADDED_MS = 2000;
/** Most jitter (±) the tester may simulate: 250 ms. */
export const PING_SIM_MAX_JITTER_MS = 250;
/** Hard cap on one run: the tester always auto-stops after 2 minutes. */
export const PING_SIM_DURATION_MS = 2 * 60_000;
/** One-tap latency presets offered in the UI. */
export const PING_SIM_PRESETS_MS = [150, 300, 600, 1000, 1500] as const;
/** Profile the one-tap detection check evaluates when no run is live. */
export const PING_SIM_CHECK_ADDED_MS = 600;
export const PING_SIM_CHECK_JITTER_MS = 50;

export type PingSimConfig = {
  addedMs: number;
  jitterMs: number;
  startedAt: number;
  expiresAt: number;
};

/** Same quality bands the call sampler uses (call.ts sampleCallQuality). */
export type PingQualityBand = "good" | "ok" | "poor";

/** Founder gate — rank 5 only, exactly like listen-in. */
export function canUsePingTester(rank: number | null | undefined): boolean {
  return isFounderRank(rank);
}

export function clampAddedMs(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(PING_SIM_MAX_ADDED_MS, Math.round(v)));
}

export function clampJitterMs(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(PING_SIM_MAX_JITTER_MS, Math.round(v)));
}

/** Build a run config: inputs clamped, expiry always start + 2 minutes. */
export function makePingSimConfig(now: number, addedMs: number, jitterMs: number): PingSimConfig {
  return {
    addedMs: clampAddedMs(addedMs),
    jitterMs: clampJitterMs(jitterMs),
    startedAt: now,
    expiresAt: now + PING_SIM_DURATION_MS,
  };
}

/** A run is live only inside [startedAt, expiresAt) and adds > 0 ms. */
export function pingSimActiveAt(config: PingSimConfig | null | undefined, now: number): boolean {
  if (!config) return false;
  return config.addedMs > 0 && now >= config.startedAt && now < config.expiresAt;
}

export function pingSimRemainingMs(config: PingSimConfig | null | undefined, now: number): number {
  if (!config || !pingSimActiveAt(config, now)) return 0;
  return Math.max(0, config.expiresAt - now);
}

/**
 * One delay sample for a live run: addedMs ± jitter, never negative.
 * Returns 0 when the run is not active at `now` (incl. after expiry).
 * `rng` is injectable so tests are deterministic.
 */
export function samplePingDelayMs(config: PingSimConfig | null | undefined, now: number, rng: () => number = Math.random): number {
  if (!config || !pingSimActiveAt(config, now)) return 0;
  const spread = (rng() * 2 - 1) * config.jitterMs;
  return Math.max(0, Math.round(config.addedMs + spread));
}

/**
 * The RTT the founder's own readouts should show while a run is live:
 * the real measured RTT plus one delay sample. With no real measurement
 * yet, the sample alone is the floor. Inactive run → the real value
 * passes through untouched (including null).
 */
export function simulatedRttMs(realRttMs: number | null, config: PingSimConfig | null | undefined, now: number, rng: () => number = Math.random): number | null {
  const delay = samplePingDelayMs(config, now, rng);
  if (delay <= 0) return realRttMs;
  return (realRttMs ?? 0) + delay;
}

/** Quality band for an RTT, mirroring the call sampler's thresholds. */
export function qualityBandForRtt(rttMs: number | null): PingQualityBand | null {
  if (rttMs == null || !Number.isFinite(rttMs)) return null;
  return rttMs > 400 ? "poor" : rttMs > 200 ? "ok" : "good";
}

export function evaluateSimulatedQuality(opts: {
  realRttMs: number | null;
  config: PingSimConfig | null | undefined;
  now: number;
  rng?: () => number;
}): { simulatedRttMs: number | null; band: PingQualityBand | null; detectedPoor: boolean } {
  const sim = simulatedRttMs(opts.realRttMs, opts.config, opts.now, opts.rng);
  const band = qualityBandForRtt(sim);
  return { simulatedRttMs: sim, band, detectedPoor: band === "poor" };
}

// ── detection check ─────────────────────────────────────────────────

export type DetectionCheckItem = { id: string; label: string; pass: boolean; detail: string };

/**
 * The pass/fail checklist behind "Run detection check". Everything is
 * computed on-device from one real /api/health measurement plus the
 * simulated self-quality evaluation — no extra requests are made.
 */
export function buildDetectionChecklist(opts: {
  rank: number | null | undefined;
  healthReachable: boolean;
  realPingMs: number | null;
  simAddedMs: number;
  simJitterMs: number;
  simulatedPingMs: number | null;
  band: PingQualityBand | null;
  expiresInMs: number | null;
}): DetectionCheckItem[] {
  const items: DetectionCheckItem[] = [];
  items.push({
    id: "gate",
    label: "Founder gate",
    pass: canUsePingTester(opts.rank),
    detail: canUsePingTester(opts.rank) ? "Rank 5 — tester unlocked for this account only" : `Rank ${opts.rank ?? 0} — founder (5) only`,
  });
  items.push({
    id: "health",
    label: "Server reachable",
    pass: opts.healthReachable && opts.realPingMs != null,
    detail: opts.realPingMs != null ? `/api/health answered in ${opts.realPingMs} ms (real)` : "No answer from /api/health",
  });
  const applied = opts.simAddedMs > 0 && opts.simulatedPingMs != null && opts.realPingMs != null && opts.simulatedPingMs > opts.realPingMs;
  items.push({
    id: "applied",
    label: "Simulated ping applied locally",
    pass: applied,
    detail:
      opts.simulatedPingMs != null && opts.realPingMs != null
        ? `${opts.realPingMs} ms real + ${opts.simAddedMs} ms simulated (±${opts.simJitterMs} ms jitter) → ${opts.simulatedPingMs} ms shown`
        : "No simulated value — start the tester or check again",
  });
  const expected = qualityBandForRtt(opts.simulatedPingMs);
  items.push({
    id: "detected",
    label: "Quality readout flags it",
    pass: expected != null && opts.band === expected && (opts.simulatedPingMs == null || opts.simulatedPingMs < 400 || opts.band === "poor"),
    detail:
      opts.band == null
        ? "No quality band yet"
        : opts.band === "poor"
          ? `Readout shows Poor at ${opts.simulatedPingMs} ms — detection works`
          : `Readout shows ${opts.band === "ok" ? "Fair" : "Good"} at ${opts.simulatedPingMs} ms (Poor starts past 400 ms)`,
  });
  items.push({
    id: "expiry",
    label: "Auto-expiry armed",
    pass: opts.expiresInMs != null && opts.expiresInMs > 0 && opts.expiresInMs <= PING_SIM_DURATION_MS,
    detail: opts.expiresInMs != null ? `Run ends on its own within ${Math.ceil(opts.expiresInMs / 1000)} s (hard cap 2:00)` : "No run clock to check",
  });
  return items;
}

// ── live store ──────────────────────────────────────────────────────

type PingSimStore = {
  config: PingSimConfig | null;
  setConfig: (c: PingSimConfig | null) => void;
};

export const usePingSim = create<PingSimStore>((set) => ({
  config: null,
  setConfig: (config) => set({ config }),
}));

let expiryTimer: ReturnType<typeof setTimeout> | null = null;

function armExpiryTimer() {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
  const cfg = usePingSim.getState().config;
  if (!cfg || typeof setTimeout === "undefined") return;
  const ms = Math.max(0, cfg.expiresAt - Date.now());
  expiryTimer = setTimeout(() => {
    expiryTimer = null;
    usePingSim.getState().setConfig(null);
  }, ms);
}

/**
 * Start a run. Returns false (and changes nothing) for non-founders —
 * the gate lives here as well as in the UI, so no caller can start a
 * run for an owner/admin account by accident.
 */
export function startPingTester(rank: number | null | undefined, addedMs: number, jitterMs: number, now: number = Date.now()): boolean {
  if (!canUsePingTester(rank)) return false;
  const cfg = makePingSimConfig(now, addedMs, jitterMs);
  if (cfg.addedMs <= 0) return false;
  usePingSim.getState().setConfig(cfg);
  armExpiryTimer();
  return true;
}

export function stopPingTester() {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
  usePingSim.getState().setConfig(null);
}

/**
 * The live config, or null. Lazily clears an expired run so callers
 * never have to trust a stale timer.
 */
export function activePingSim(now: number = Date.now()): PingSimConfig | null {
  const cfg = usePingSim.getState().config;
  if (!cfg) return null;
  if (!pingSimActiveAt(cfg, now)) {
    if (now >= cfg.expiresAt) stopPingTester();
    return null;
  }
  return cfg;
}

/** Delay (ms) to apply to this client's own next ping-path request. */
export function currentPingDelayMs(now: number = Date.now(), rng: () => number = Math.random): number {
  return samplePingDelayMs(usePingSim.getState().config, now, rng);
}

/**
 * Sleep for one sampled delay when a run is live; resolves immediately
 * otherwise. Used by the health/version ping paths — the request itself
 * is unchanged and no extra requests are generated.
 */
export async function sleepPingSimDelay(): Promise<void> {
  const ms = currentPingDelayMs();
  if (ms <= 0) return;
  await new Promise((res) => setTimeout(res, ms));
}
