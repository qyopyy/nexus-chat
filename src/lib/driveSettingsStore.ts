"use client";

// The live Drive settings store (1.58.0), following the Snap prefs pattern:
// one module-level value, useSyncExternalStore for components, plain getters
// for non-React code. Writes also mirror the legacy view/auto-sort keys so
// older surfaces keep agreeing.

import { useSyncExternalStore } from "react";
import {
  DEFAULT_DRIVE_SETTINGS,
  DRIVE_AUTOSORT_KEY,
  DRIVE_SETTINGS_KEY,
  DRIVE_VIEW_KEY,
  parseDriveSettings,
  serializeDriveSettings,
  type DriveSettings,
} from "@/lib/driveSettings";

function load(): DriveSettings {
  try {
    return parseDriveSettings(localStorage.getItem(DRIVE_SETTINGS_KEY), {
      view: localStorage.getItem(DRIVE_VIEW_KEY),
      autoSort: localStorage.getItem(DRIVE_AUTOSORT_KEY),
    });
  } catch {
    return DEFAULT_DRIVE_SETTINGS;
  }
}

let cur: DriveSettings | null = null;
const subs = new Set<() => void>();

export function getDriveSettings(): DriveSettings {
  if (!cur) cur = typeof window === "undefined" ? DEFAULT_DRIVE_SETTINGS : load();
  return cur;
}

function commit(next: DriveSettings) {
  cur = next;
  try {
    localStorage.setItem(DRIVE_SETTINGS_KEY, serializeDriveSettings(next));
    localStorage.setItem(DRIVE_VIEW_KEY, next.defaultView);
    localStorage.setItem(DRIVE_AUTOSORT_KEY, next.autoSort ? "1" : "0");
  } catch {
    /* private mode: settings last until the app closes */
  }
  subs.forEach((f) => f());
}

export const setDriveSettings = (patch: Partial<DriveSettings>) => commit(parseDriveSettings({ ...getDriveSettings(), ...patch }));

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export function useDriveSettings(): DriveSettings {
  return useSyncExternalStore(subscribe, getDriveSettings, () => DEFAULT_DRIVE_SETTINGS);
}
