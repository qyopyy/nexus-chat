"use client";

import { useEffect, useState } from "react";
import type { Reading } from "./deviceTools";

// Per-device settings for the Device bar (this browser only) + the phone's battery history.

export type DevicePrefs = { airpodsLow: number; chargeLimit: number; breakEvery: number; fahrenheit: boolean; caseLow: number };
export const DEFAULT_DEVICE_PREFS: DevicePrefs = { airpodsLow: 20, chargeLimit: 0, breakEvery: 0, fahrenheit: false, caseLow: 20 };

const KEY = "nexus.devicePrefs";
const EVT = "nexus:deviceprefs";

export function getDevicePrefs(): DevicePrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<DevicePrefs>;
    const pick = (x: unknown, ok: number[], d: number) => (typeof x === "number" && ok.includes(x) ? x : d);
    return {
      airpodsLow: pick(v.airpodsLow, [0, 10, 20, 30], DEFAULT_DEVICE_PREFS.airpodsLow),
      chargeLimit: pick(v.chargeLimit, [0, 80, 90], 0),
      breakEvery: pick(v.breakEvery, [0, 45, 60, 90], 0),
      fahrenheit: v.fahrenheit === true,
      caseLow: pick(v.caseLow, [0, 10, 20, 30], DEFAULT_DEVICE_PREFS.caseLow),
    };
  } catch {
    return DEFAULT_DEVICE_PREFS;
  }
}

export function setDevicePrefs(patch: Partial<DevicePrefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...getDevicePrefs(), ...patch }));
  } catch {
    /* private mode: still apply for this session through the event */
  }
  window.dispatchEvent(new Event(EVT));
}

export function useDevicePrefs(): DevicePrefs {
  const [p, setP] = useState<DevicePrefs>(DEFAULT_DEVICE_PREFS);
  useEffect(() => {
    const read = () => setP(getDevicePrefs());
    read();
    window.addEventListener(EVT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(EVT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return p;
}

const histKey = (deviceId: string) => `nexus.battery.${deviceId}`;
export function loadHistory(deviceId: string): Reading[] {
  try {
    const v = JSON.parse(localStorage.getItem(histKey(deviceId)) || "[]");
    return Array.isArray(v) ? (v as Reading[]).filter((r) => r && typeof r.t === "number" && typeof r.pct === "number") : [];
  } catch {
    return [];
  }
}
export function saveHistory(deviceId: string, h: Reading[]) {
  try {
    localStorage.setItem(histKey(deviceId), JSON.stringify(h));
  } catch {
    /* private mode */
  }
}
