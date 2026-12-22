"use client";

import { useEffect } from "react";
import { supabase } from "./supabase";
import { useApp } from "@/store/app";
import { detectPlatform, isPhoneDevice, type HandsetPlatform } from "./phoneDevice";
import { connectionHints, effectiveDataSaver } from "./dataSaver";
import { useAppearance } from "@/store/appearance";
import type { BatterySource } from "./deviceReadings";

export { isPhoneDevice, type HandsetPlatform } from "./phoneDevice";

export type Handset = {
  user_id: string;
  device_id: string;
  label: string;
  kind: "phone" | "computer";
  battery: number | null;
  /** When the battery percent was actually read (migration 20261222160000). Older rows / pre-migration: null — the UI then falls back to bg_seen/last_seen and labels the age honestly. */
  battery_at?: string | null;
  charging: boolean;
  full_in_sec: number | null;
  note: string | null;
  link_url: string | null;
  ping_at: string | null;
  last_seen: string;
  platform?: HandsetPlatform | null;
  model?: string | null;
  os_name?: string | null;
  storage_bytes?: number | null;
  share_location?: boolean;
  lat?: number | null;
  lng?: number | null;
  accuracy_m?: number | null;
  loc_at?: string | null;
  lost?: boolean;
  trusted?: boolean;
  lost_message?: string | null;
  control_enabled?: boolean;
  focus_until?: string | null;
  place_alerts?: boolean;
  bg_seen?: string | null;
};

const KEY = "nexus:device";

export function thisDeviceId() {
  if (typeof window === "undefined") return "";
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID().replace(/-/g, "");
    localStorage.setItem(KEY, id);
  }
  return id;
}

export function platformLabel(platform?: string | null) {
  if (platform === "ios") return "iPhone app";
  if (platform === "ipados") return "iPad app";
  if (platform === "macos") return "Mac app";
  if (platform === "android") return "Android app";
  if (platform === "desktop") return "Desktop app";
  return "Web";
}

type DeviceInfo = { model?: string; name?: string; operatingSystem?: string; osVersion?: string };

async function deviceFacts() {
  const platform = detectPlatform();
  const cap = (window as unknown as { Capacitor?: { Plugins?: { Device?: { getInfo?: () => Promise<DeviceInfo> } } } }).Capacitor;
  try {
    const info = await cap?.Plugins?.Device?.getInfo?.();
    if (!info) return { platform, model: null as string | null, os_name: null as string | null };
    const os = [info.operatingSystem, info.osVersion].filter(Boolean).join(" ");
    return { platform, model: info.model || info.name || null, os_name: os || null };
  } catch {
    return { platform, model: null as string | null, os_name: null as string | null };
  }
}

async function storageBytes() {
  try {
    const est = await navigator.storage?.estimate?.();
    return typeof est?.usage === "number" ? Math.round(est.usage) : null;
  } catch {
    return null;
  }
}

// ---- background battery (native apps) --------------------------------------------------
// The installed app can carry a tiny background task (Capacitor Background Runner) that wakes
// every ~15 min even when Nexus is closed and reports battery with a per-device secret.
const BG_LABEL = "hu.qyopy.nexus.battery";
type BgRunner = { dispatchEvent: (o: { label: string; event: string; details: Record<string, unknown> }) => Promise<unknown> };

function bgRunner(): BgRunner | null {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { BackgroundRunner?: BgRunner } } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.BackgroundRunner ?? null;
}

function bgSecret(): string | null {
  if (!bgRunner()) return null;
  try {
    let v = localStorage.getItem("nexus:bgsecret");
    if (!v || v.length < 24) {
      v = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
      localStorage.setItem("nexus:bgsecret", v);
    }
    return v;
  } catch {
    return null;
  }
}

let bgArmed = "";
async function armBackground(deviceId: string, secret: string | null) {
  const runner = bgRunner();
  if (!runner || !secret || bgArmed === deviceId + secret) return;
  try {
    await runner.dispatchEvent({
      label: BG_LABEL,
      event: "setup",
      details: {
        url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
        anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        device_id: deviceId,
        secret,
      },
    });
    bgArmed = deviceId + secret;
  } catch {
    /* this build has no background runner: battery updates while Nexus is open */
  }
}

let lastWrite = 0;

/** Heartbeat for battery/location writes: 60 s normally, 5 min under Data Saver. */
export function heartbeatMs() {
  try {
    return effectiveDataSaver(useAppearance.getState().dataSaverChoice, connectionHints()) ? 5 * 60_000 : 60_000;
  } catch {
    return 60_000;
  }
}

async function writeHandset(battery: number | null, charging: boolean, full_in_sec: number | null) {
  const userId = useApp.getState().userId;
  if (!userId) return;
  lastWrite = Date.now();
  const facts = await deviceFacts();
  const secret = bgSecret();
  const phone = isPhoneDevice();
  let ownerOff = false;
  try {
    ownerOff = localStorage.getItem("nexus:phonelink:off") === "1";
  } catch {
    ownerOff = false;
  }
  const patch: Record<string, unknown> = {
    kind: phone ? "phone" as const : "computer" as const,
    ...(phone && !ownerOff ? { control_enabled: true } : {}),
    // Battery fields are written ONLY when this session actually read a level. A session
    // that cannot read battery (iOS Safari web) must never erase a real reading with null,
    // and every real reading carries its own timestamp (battery_at) so the UI can show
    // the percent's true age instead of the row heartbeat's.
    ...(battery != null ? { battery, charging, full_in_sec, battery_at: new Date().toISOString() } : {}),
    platform: facts.platform,
    model: facts.model,
    os_name: facts.os_name,
    storage_bytes: await storageBytes(),
    last_seen: new Date().toISOString(),
    ...(secret ? { bg_secret: secret } : {}),
  };
  const device_id = thisDeviceId();
  let updated = await supabase.from("nexus_handsets").update(patch).eq("user_id", userId).eq("device_id", device_id).select("device_id");
  if (updated.error && "battery_at" in patch) {
    // Pre-migration database (no battery_at column yet): retry without it.
    delete patch.battery_at;
    updated = await supabase.from("nexus_handsets").update(patch).eq("user_id", userId).eq("device_id", device_id).select("device_id");
  }
  if (updated.error) return;
  if ((updated.data ?? []).length > 0) {
    void armBackground(device_id, secret);
    return;
  }
  const label = facts.model || (patch.kind === "phone" ? "Phone" : "This browser");
  let inserted = await supabase.from("nexus_handsets").insert({
    ...patch,
    user_id: userId,
    device_id,
    label,
    control_enabled: patch.kind === "phone",
  });
  if (inserted.error && "battery_at" in patch) {
    const { battery_at: _drop, ...rest } = patch;
    inserted = await supabase.from("nexus_handsets").insert({ ...rest, user_id: userId, device_id, label, control_enabled: patch.kind === "phone" });
  }
  if (inserted.error) return;
  void armBackground(device_id, secret);
  // A reinstall gets a new device id. Drop the stale twin of this phone (same kind, platform and
  // model, silent for over an hour) so Phone Link doesn't list it twice.
  if (patch.kind === "phone" && facts.model) {
    const cutoff = new Date(Date.now() - 3600_000).toISOString();
    await supabase
      .from("nexus_handsets")
      .delete()
      .eq("user_id", userId)
      .eq("kind", "phone")
      .eq("platform", facts.platform)
      .eq("model", facts.model)
      .neq("device_id", device_id)
      .lt("last_seen", cutoff);
  }
}

type BatteryManager = {
  level: number;
  charging: boolean;
  chargingTime: number;
  addEventListener: (type: string, fn: () => void) => void;
  removeEventListener: (type: string, fn: () => void) => void;
};

async function nativeBattery(): Promise<{ battery: number | null; charging: boolean } | null> {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { Device?: { getBatteryInfo: () => Promise<{ batteryLevel?: number; isCharging?: boolean }> } } } }).Capacitor;
  if (!cap?.isNativePlatform?.() || !cap.Plugins?.Device?.getBatteryInfo) return null;
  try {
    const info = await cap.Plugins.Device.getBatteryInfo();
    const level = typeof info.batteryLevel === "number" ? Math.round(info.batteryLevel * 100) : null;
    return { battery: level != null && level >= 0 && level <= 100 ? level : null, charging: !!info.isCharging };
  } catch {
    return null;
  }
}

async function readBattery(): Promise<{ battery: number | null; charging: boolean; full_in_sec: number | null; manager: BatteryManager | null; source: BatterySource | null }> {
  const native = await nativeBattery();
  if (native) return { ...native, full_in_sec: null, manager: null, source: "native" };
  const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
  if (typeof nav.getBattery !== "function") return { battery: null, charging: false, full_in_sec: null, manager: null, source: null };
  try {
    const manager = await nav.getBattery();
    const full = Number.isFinite(manager.chargingTime) && manager.chargingTime < 86400 ? Math.round(manager.chargingTime) : null;
    return { battery: Math.round(Math.max(0, Math.min(1, manager.level)) * 100), charging: !!manager.charging, full_in_sec: full, manager, source: "web" };
  } catch {
    return { battery: null, charging: false, full_in_sec: null, manager: null, source: null };
  }
}

/** Report this browser to the signed-in account. Battery is pushed the moment it changes
 *  (browser events, or a 5 s read of the OS battery in the native app) plus a heartbeat
 *  every 60 s (5 min under Data Saver) — so while Nexus is open, even with the phone's
 *  screen off inside the installed app, readings stay about a minute fresh. A fully
 *  closed app is suspended by iOS/Android; then only the background runner (~15 min,
 *  OS-timed) reports, and the UI labels those readings' age honestly. */
export function useHandsetReporter(userId: string | null) {
  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    let dead = false;
    let manager: BatteryManager | null = null;
    let battery: number | null = null;
    let charging = false;
    let full_in_sec: number | null = null;

    const push = async () => {
      if (dead) return;
      await writeHandset(battery, charging, full_in_sec);
    };

    const take = (fresh: { battery: number | null; charging: boolean; full_in_sec: number | null }, force = false) => {
      if (dead) return;
      const changed = fresh.battery !== battery || fresh.charging !== charging;
      battery = fresh.battery;
      charging = fresh.charging;
      full_in_sec = fresh.full_in_sec;
      if (changed || force || Date.now() - lastWrite >= heartbeatMs()) void push();
    };

    const onBat = () => {
      if (!manager) return;
      take({
        battery: Math.round(Math.max(0, Math.min(1, manager.level)) * 100),
        charging: !!manager.charging,
        full_in_sec: Number.isFinite(manager.chargingTime) && manager.chargingTime < 86400 ? Math.round(manager.chargingTime) : null,
      }, true);
    };

    void readBattery().then((row) => {
      if (dead) return;
      manager = row.manager;
      manager?.addEventListener("levelchange", onBat);
      manager?.addEventListener("chargingchange", onBat);
      manager?.addEventListener("chargingtimechange", onBat);
      take(row, true);
    });

    const native = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
    const timer = window.setInterval(() => {
      // The installed app keeps running with the screen locked. A browser tab does not.
      if (document.hidden && !native) return;
      // Browsers fire battery events; the native app has none, so re-read the OS value.
      if (manager) {
        if (Date.now() - lastWrite >= heartbeatMs()) void push();
        return;
      }
      void readBattery().then((fresh) => take(fresh));
    }, 5000);
    const onVis = () => {
      if (document.hidden) {
        // Last word before the OS freezes this page: publish the latest level.
        void push();
        return;
      }
      void readBattery().then((fresh) => take(fresh, true));
    };
    const onHide = () => void push();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      dead = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      manager?.removeEventListener("levelchange", onBat);
      manager?.removeEventListener("chargingchange", onBat);
      manager?.removeEventListener("chargingtimechange", onBat);
    };
  }, [userId]);
}

/** Read battery again and write this device's row. iPhone Safari leaves the level empty; the installed app can fill it. */
export async function refreshHandset() {
  const userId = useApp.getState().userId;
  if (!userId) return null;
  const row = await readBattery();
  await writeHandset(row.battery, row.charging, row.full_in_sec);
  // "Locate now" from a computer: also publish a fresh position when this phone shares its location
  try {
    const { refreshLocationNow } = await import("./locator");
    await refreshLocationNow();
  } catch {
    /* location is optional */
  }
  return row;
}

export async function sendHandsetNote(note: string) {
  const userId = useApp.getState().userId;
  if (!userId) return;
  await supabase.from("nexus_handsets").update({ note: note.trim().slice(0, 280) || null }).eq("user_id", userId).eq("device_id", thisDeviceId());
}

export async function sendHandsetLink(url: string) {
  const userId = useApp.getState().userId;
  if (!userId) return;
  if (!/^https?:\/\//i.test(url)) throw new Error("Use a full http or https link");
  await supabase.from("nexus_handsets").update({ link_url: url.slice(0, 500) }).eq("user_id", userId).eq("device_id", thisDeviceId());
}

export async function pingOtherComputers() {
  const userId = useApp.getState().userId;
  if (!userId) return;
  await supabase.from("nexus_handsets").update({ ping_at: new Date().toISOString() }).eq("user_id", userId).eq("kind", "computer");
}

/** Set another of the owner's devices' link_url (e.g. a Nexus Link offer for a phone). Owner-only via RLS, same as renameDevice. */
export async function setHandsetLinkUrl(deviceId: string, url: string | null) {
  const userId = useApp.getState().userId;
  if (!userId) return;
  await supabase.from("nexus_handsets").update({ link_url: url }).eq("user_id", userId).eq("device_id", deviceId);
}

export async function clearHandsetLink() {
  const userId = useApp.getState().userId;
  if (!userId) return;
  await supabase.from("nexus_handsets").update({ link_url: null }).eq("user_id", userId).eq("device_id", thisDeviceId());
}

export async function forgetHandset(deviceId: string) {
  const userId = useApp.getState().userId;
  if (!userId) return;
  await supabase.from("nexus_handsets").delete().eq("user_id", userId).eq("device_id", deviceId);
}
