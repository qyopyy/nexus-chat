"use client";

// Status rotation (1.50.0): cycle your custom status through a list of lines
// on a timer. Pure state + sanitize helpers live here so they can be unit
// tested; the hook at the bottom does the actual profile writes.

import { useEffect } from "react";

export const ROTATION_KEY = "nexus.statusRotation.v1";
export const MAX_ROTATION_ITEMS = 10;
export const MAX_STATUS_CHARS = 90;
export const MIN_INTERVAL_MIN = 5;
export const MAX_INTERVAL_MIN = 240;

export type StatusRotationState = {
  enabled: boolean;
  items: string[];
  intervalMin: number;
  index: number;
  lastAppliedAt: number | null;
};

export const DEFAULT_ROTATION: StatusRotationState = {
  enabled: false,
  items: [],
  intervalMin: 30,
  index: 0,
  lastAppliedAt: null,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Coerce anything (parsed JSON, partial UI state) into a safe rotation state. */
export function sanitizeRotation(raw: unknown): StatusRotationState {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_ROTATION };
  const r = raw as Partial<StatusRotationState>;
  const items = Array.isArray(r.items)
    ? r.items
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().slice(0, MAX_STATUS_CHARS))
        .filter((x) => x.length > 0)
        .slice(0, MAX_ROTATION_ITEMS)
    : [];
  const intervalMin =
    typeof r.intervalMin === "number" && Number.isFinite(r.intervalMin)
      ? clamp(Math.round(r.intervalMin), MIN_INTERVAL_MIN, MAX_INTERVAL_MIN)
      : DEFAULT_ROTATION.intervalMin;
  const index =
    typeof r.index === "number" && Number.isFinite(r.index) && items.length > 0
      ? clamp(Math.floor(r.index), 0, items.length - 1)
      : 0;
  return {
    enabled: r.enabled === true,
    items,
    intervalMin,
    index,
    lastAppliedAt: typeof r.lastAppliedAt === "number" && Number.isFinite(r.lastAppliedAt) ? r.lastAppliedAt : null,
  };
}

export function parseRotation(json: string | null): StatusRotationState {
  if (!json) return { ...DEFAULT_ROTATION };
  try {
    return sanitizeRotation(JSON.parse(json));
  } catch {
    return { ...DEFAULT_ROTATION };
  }
}

export function loadRotation(): StatusRotationState {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_ROTATION };
    return parseRotation(localStorage.getItem(ROTATION_KEY));
  } catch {
    return { ...DEFAULT_ROTATION };
  }
}

export function saveRotation(state: StatusRotationState): StatusRotationState {
  const clean = sanitizeRotation(state);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(ROTATION_KEY, JSON.stringify(clean));
  } catch {
    /* storage full/blocked — rotation just won't persist */
  }
  return clean;
}

/** The status at position i (wraps), or null when the list is empty. */
export function statusForIndex(state: StatusRotationState, i: number): string | null {
  const n = state.items.length;
  if (n === 0) return null;
  return state.items[((Math.floor(i) % n) + n) % n];
}

/** True when rotation is on, has something to rotate, and the interval elapsed. */
export function nextDue(state: StatusRotationState, now: number): boolean {
  if (!state.enabled || state.items.length < 2) return false;
  if (state.lastAppliedAt == null) return true;
  return now - state.lastAppliedAt >= state.intervalMin * 60_000;
}

/**
 * Compute the next application: the first ever application uses the current
 * index; later ones step forward. Returns null when there is nothing to show.
 */
export function advanceRotation(state: StatusRotationState, now: number): { state: StatusRotationState; status: string } | null {
  const n = state.items.length;
  if (n === 0) return null;
  const i = state.lastAppliedAt == null ? clamp(state.index, 0, n - 1) : (state.index + 1) % n;
  const status = state.items[i];
  return { state: { ...state, index: i, lastAppliedAt: now }, status };
}

/** The status rotation would show right now (its current index). */
export function currentRotationStatus(state: StatusRotationState): string | null {
  return statusForIndex(state, state.index);
}

/**
 * Mount once (AppShell): every 30 s, if rotation is due, push the next status
 * to the profile and persist the advanced state.
 */
export function useStatusRotation(): void {
  useEffect(() => {
    let gone = false;
    const tick = async () => {
      if (gone) return;
      const state = loadRotation();
      if (!nextDue(state, Date.now())) return;
      const next = advanceRotation(state, Date.now());
      if (!next) return;
      saveRotation(next.state);
      // lazy import: keeps this module's pure half node-testable
      const { updateMyProfile } = await import("./data");
      if (!gone) void updateMyProfile({ custom_status: next.status });
    };
    void tick();
    const t = setInterval(() => void tick(), 30_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, []);
}
