"use client";

// AFK auto-status (1.50.0): after N idle minutes, swap your custom status to
// an "away" message; when you come back, restore what was there before.
// Pure decision logic is exported for tests; the hook wires activity events.

import { useEffect, useRef } from "react";

export const AFK_KEY = "nexus.afkStatus.v1";
export const DEFAULT_AFK_MESSAGE = "💤 AFK — back soon";
export const MIN_AFK_MINUTES = 3;
export const MAX_AFK_MINUTES = 60;

export type AfkState = {
  enabled: boolean;
  minutes: number;
  message: string;
  savedStatus: string | null;
  afk: boolean;
};

export const DEFAULT_AFK: AfkState = {
  enabled: false,
  minutes: 10,
  message: DEFAULT_AFK_MESSAGE,
  savedStatus: null,
  afk: false,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function sanitizeAfk(raw: unknown): AfkState {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AFK };
  const r = raw as Partial<AfkState>;
  return {
    enabled: r.enabled === true,
    minutes:
      typeof r.minutes === "number" && Number.isFinite(r.minutes)
        ? clamp(Math.round(r.minutes), MIN_AFK_MINUTES, MAX_AFK_MINUTES)
        : DEFAULT_AFK.minutes,
    message: typeof r.message === "string" && r.message.trim() ? r.message.trim().slice(0, 90) : DEFAULT_AFK_MESSAGE,
    savedStatus: typeof r.savedStatus === "string" ? r.savedStatus : null,
    afk: r.afk === true,
  };
}

export function parseAfk(json: string | null): AfkState {
  if (!json) return { ...DEFAULT_AFK };
  try {
    return sanitizeAfk(JSON.parse(json));
  } catch {
    return { ...DEFAULT_AFK };
  }
}

export function loadAfk(): AfkState {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_AFK };
    return parseAfk(localStorage.getItem(AFK_KEY));
  } catch {
    return { ...DEFAULT_AFK };
  }
}

export function saveAfk(state: AfkState): AfkState {
  const clean = sanitizeAfk(state);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(AFK_KEY, JSON.stringify(clean));
  } catch {
    /* ignore */
  }
  return clean;
}

/**
 * Decide a transition.
 * - Not AFK: "enter" once there has been no activity for >= minutes (a hidden
 *   tab still accrues idle time, so hidden does not block entering).
 * - AFK: "exit" when activity is fresh again — while AFK and still idle,
 *   lastActivityAt stays at its pre-AFK value, so `now - lastActivityAt`
 *   remains >= the idle threshold and no exit fires. Turning the feature off
 *   while AFK also exits (restoring the saved status).
 */
export function decideAfk(state: AfkState, lastActivityAt: number, now: number, documentHidden: boolean): "enter" | "exit" | null {
  if (state.afk) {
    if (!state.enabled) return "exit";
    if (documentHidden) return null;
    return now - lastActivityAt < state.minutes * 60_000 ? "exit" : null;
  }
  if (!state.enabled) return null;
  return now - lastActivityAt >= state.minutes * 60_000 ? "enter" : null;
}

/**
 * Mount once (AppShell). Tracks pointer/keyboard activity (throttled) and
 * ticks every 20 s. On enter: stash the current custom_status and set the AFK
 * message. On exit: restore the stashed status — unless status rotation is
 * enabled, in which case re-apply rotation's current item so the two features
 * never fight over the field.
 */
export function useAfkStatus(): void {
  const lastActivity = useRef<number>(Date.now());

  useEffect(() => {
    let last = 0;
    const bump = () => {
      const now = Date.now();
      if (now - last < 1_000) return; // throttle
      last = now;
      lastActivity.current = now;
    };
    window.addEventListener("pointerdown", bump, { passive: true });
    window.addEventListener("keydown", bump);
    document.addEventListener("visibilitychange", bump);

    const tick = async () => {
      const state = loadAfk();
      const decision = decideAfk(state, lastActivity.current, Date.now(), document.hidden);
      if (!decision) return;
      // lazy imports: keeps this module's pure half node-testable
      const { updateMyProfile } = await import("./data");
      if (decision === "enter") {
        const { useApp } = await import("@/store/app");
        const app = useApp.getState();
        const me = app.userId ? app.profiles[app.userId] : undefined;
        const current = me?.custom_status ?? null;
        saveAfk({ ...state, afk: true, savedStatus: current === state.message ? state.savedStatus : current });
        void updateMyProfile({ custom_status: state.message });
      } else {
        const { loadRotation, currentRotationStatus } = await import("./statusRotation");
        const rotation = loadRotation();
        const restore = rotation.enabled ? (currentRotationStatus(rotation) ?? state.savedStatus) : state.savedStatus;
        saveAfk({ ...state, afk: false, savedStatus: null });
        void updateMyProfile({ custom_status: restore && restore.trim() ? restore : null });
      }
    };
    const t = setInterval(() => void tick(), 20_000);
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
      document.removeEventListener("visibilitychange", bump);
      clearInterval(t);
    };
  }, []);
}
