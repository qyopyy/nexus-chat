/** Wump Find pins from Nexus Locator devices and saved AirPods / item places. Not Apple Find My. */

import { isBudKind } from "./locateDesk.ts";

export type FindDevice = {
  device_id: string;
  label: string;
  share_location?: boolean;
  lat?: number | null;
  lng?: number | null;
  accuracy_m?: number | null;
  loc_at?: string | null;
  last_seen?: string | null;
  battery?: number | null;
  lost?: boolean;
  kind?: string | null;
};

export type FindItem = {
  id: string;
  name: string;
  kind: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  place: string | null;
  seen_at: string | null;
  battery_l?: number | null;
  battery_r?: number | null;
  battery_c?: number | null;
};

export type FindPin = {
  id: string;
  kind: "device" | "airpods" | "item";
  name: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  seenAt: string | null;
  lost?: boolean;
};

function hasCoord(lat: number | null | undefined, lng: number | null | undefined) {
  return lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function deviceFindPin(device: FindDevice): FindPin | null {
  if (!device.share_location || !hasCoord(device.lat, device.lng)) return null;
  return {
    id: `device:${device.device_id}`,
    kind: "device",
    name: device.label || "Device",
    lat: device.lat as number,
    lng: device.lng as number,
    accuracy: device.accuracy_m ?? null,
    seenAt: device.loc_at || device.last_seen || null,
    lost: !!device.lost,
  };
}

export function itemFindPin(item: FindItem): FindPin | null {
  if (!hasCoord(item.lat, item.lng)) return null;
  return {
    id: `item:${item.id}`,
    kind: isBudKind(item.kind) ? "airpods" : "item",
    name: item.name || (isBudKind(item.kind) ? "AirPods" : "Item"),
    lat: item.lat as number,
    lng: item.lng as number,
    accuracy: item.accuracy_m ?? null,
    seenAt: item.seen_at,
  };
}

export function collectFindPins(devices: FindDevice[], items: FindItem[]): FindPin[] {
  const pins: FindPin[] = [];
  for (const device of devices) {
    const pin = deviceFindPin(device);
    if (pin) pins.push(pin);
  }
  for (const item of items) {
    const pin = itemFindPin(item);
    if (pin) pins.push(pin);
  }
  return pins;
}

export function airpodsItems(items: FindItem[]) {
  return items.filter((item) => isBudKind(item.kind));
}

export function findPinColor(pin: FindPin) {
  if (pin.lost) return "#fb7185";
  if (pin.kind === "airpods") return "#c084fc";
  if (pin.kind === "device") return "#38bdf8";
  return "#f59e0b";
}
