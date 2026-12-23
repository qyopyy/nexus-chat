"use client";

// Device-local Drive activity (1.69.0). Uploads and share links are
// account-side facts (the Activity tab reads them from the file/share
// lists themselves); downloads already live in downloadHistory. This log
// covers the remaining device-side moments — restores, trash moves,
// offline keeps, vault adds — so the Activity tab can show them, labelled
// honestly as recorded on this device.

import type { ActivityKind } from "./driveRound2";

const KEY = "nexus.drive.activity.v1";
const MAX = 100;
export type LocalActivity = { id: string; kind: ActivityKind; name: string; at: number };

export function loadLocalActivity(): LocalActivity[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((e): e is LocalActivity => !!e && typeof e === "object" && typeof (e as LocalActivity).name === "string" && typeof (e as LocalActivity).at === "number");
  } catch {
    return [];
  }
}

export function recordLocalActivity(kind: ActivityKind, name: string) {
  try {
    const next = [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, kind, name, at: Date.now() }, ...loadLocalActivity()].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: activity is a convenience, never block the action */
  }
}
