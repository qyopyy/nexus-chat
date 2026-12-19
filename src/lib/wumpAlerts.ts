"use client";

/** Local switches for hourly pings and promotional alerts. Works before the database columns exist. */

export type WumpAlertPrefs = {
  /** Nearby and other timed pings. */
  hourly: boolean;
  /** Release and promo alerts. */
  promos: boolean;
};

const KEY = "wump.alertPrefs.v1";
const EVENT = "wump-alert-prefs";

export const ALERTS_ON: WumpAlertPrefs = { hourly: true, promos: true };

export function loadAlertPrefs(): WumpAlertPrefs {
  if (typeof window === "undefined") return ALERTS_ON;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<WumpAlertPrefs> | null;
    return {
      hourly: raw?.hourly !== false,
      promos: raw?.promos !== false,
    };
  } catch {
    return ALERTS_ON;
  }
}

export function saveAlertPrefs(next: WumpAlertPrefs): WumpAlertPrefs {
  const stored = { hourly: next.hourly !== false, promos: next.promos !== false };
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
  return stored;
}

export function hourlyAlertsOn(prefs = loadAlertPrefs()) {
  return prefs.hourly !== false;
}

export function promosOn(prefs = loadAlertPrefs()) {
  return prefs.promos !== false;
}

/** Timed pings wait for the hourly switch and for quiet hours to be off. */
export function allowHourlyAlert(prefs: WumpAlertPrefs, quietActive: boolean) {
  return prefs.hourly && !quietActive;
}

export const alertPrefsEvent = () => EVENT;
