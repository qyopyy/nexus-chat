// Device bar helpers (pure, no DOM): ring colors, weather text, coordinates, distance, item search.

export type RingTone = "none" | "red" | "orange" | "green";

/** Color of a battery ring: grey with no reading, red ≤10, orange ≤20, green above. */
export function ringTone(pct: number | null | undefined): RingTone {
  if (pct == null || !Number.isFinite(pct)) return "none";
  if (pct <= 10) return "red";
  if (pct <= 20) return "orange";
  return "green";
}

export const clampPct = (n: number | null | undefined): number | null => (n == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, Math.round(n))));

/** WMO weather code (Open-Meteo) → short words + emoji. */
export function weatherText(code: number, isDay = true): { text: string; icon: string } {
  if (code === 0) return isDay ? { text: "Clear", icon: "☀️" } : { text: "Clear", icon: "🌙" };
  if (code <= 2) return { text: "Partly cloudy", icon: isDay ? "⛅" : "☁️" };
  if (code === 3) return { text: "Cloudy", icon: "☁️" };
  if (code === 45 || code === 48) return { text: "Fog", icon: "🌫️" };
  if (code >= 51 && code <= 57) return { text: "Drizzle", icon: "🌦️" };
  if (code >= 61 && code <= 67) return { text: "Rain", icon: "🌧️" };
  if (code >= 71 && code <= 77) return { text: "Snow", icon: "❄️" };
  if (code >= 80 && code <= 82) return { text: "Showers", icon: "🌧️" };
  if (code === 85 || code === 86) return { text: "Snow showers", icon: "🌨️" };
  if (code >= 95) return { text: "Thunderstorm", icon: "⛈️" };
  return { text: "Weather", icon: "🌡️" };
}

export function tempText(c: number, fahrenheit = false): string {
  return fahrenheit ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

/** "Budapest, Hungary"; falls back to whichever part exists. */
export function placeLine(city?: string | null, country?: string | null): string {
  return [city, country].filter((x): x is string => !!x && x.trim().length > 0).join(", ");
}

/** "47.498012°N, 19.040236°E" (6 decimals, about a tenth of a meter). */
export function coordText(lat: number, lng: number): string {
  return `${Math.abs(lat).toFixed(6)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lng).toFixed(6)}°${lng >= 0 ? "E" : "W"}`;
}

/** Plain "47.498012, 19.040236" for copy/paste into any map app. */
export function coordPlain(lat: number, lng: number): string {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function mapLinks(lat: number, lng: number) {
  const ll = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return { apple: `https://maps.apple.com/?ll=${ll}&q=${encodeURIComponent("Nexus")}`, google: `https://www.google.com/maps?q=${ll}` };
}

/** Meters between two points (haversine). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distanceText(m: number): string {
  if (!Number.isFinite(m)) return "";
  if (m < 1000) return `${Math.round(m / 10) * 10 || 10} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function agoText(iso: string | null | undefined, now = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "never";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export type ItemLite = { name: string; kind: string; note?: string | null; place?: string | null };

/** Search items by name, kind, note or place (all words must match, any order, case-insensitive). */
export function searchItems<T extends ItemLite>(items: T[], q: string): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((i) => {
    const hay = `${i.name} ${i.kind} ${i.note ?? ""} ${i.place ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const ITEM_KINDS = [
  { id: "airpods", label: "AirPods", icon: "🎧" },
  { id: "earbuds", label: "Earbuds", icon: "🎧" },
  { id: "headphones", label: "Headphones", icon: "🎧" },
  { id: "watch", label: "Watch", icon: "⌚" },
  { id: "keys", label: "Keys", icon: "🔑" },
  { id: "wallet", label: "Wallet", icon: "👛" },
  { id: "bag", label: "Bag", icon: "🎒" },
  { id: "bike", label: "Bike", icon: "🚲" },
  { id: "car", label: "Car", icon: "🚗" },
  { id: "laptop", label: "Laptop", icon: "💻" },
  { id: "tablet", label: "Tablet", icon: "📱" },
  { id: "phone", label: "Phone", icon: "📱" },
  { id: "camera", label: "Camera", icon: "📷" },
  { id: "tag", label: "Tag / tracker", icon: "🏷️" },
  { id: "other", label: "Other", icon: "📦" },
] as const;

export const kindIcon = (kind: string) => ITEM_KINDS.find((k) => k.id === kind)?.icon ?? "📦";

/** One-tap starters for "Add": name is editable, kind decides the icon and the extra tools. */
export const DEVICE_PRESETS = [
  { name: "AirPods Pro", kind: "airpods" },
  { name: "AirPods", kind: "airpods" },
  { name: "AirPods Max", kind: "headphones" },
  { name: "Beats", kind: "headphones" },
  { name: "Beats earbuds", kind: "earbuds" },
  { name: "iPhone", kind: "phone" },
  { name: "iPad", kind: "tablet" },
  { name: "MacBook", kind: "laptop" },
  { name: "Apple Watch", kind: "watch" },
  { name: "AirTag", kind: "tag" },
  { name: "Android phone", kind: "phone" },
  { name: "Windows laptop", kind: "laptop" },
  { name: "Keys", kind: "keys" },
  { name: "Wallet", kind: "wallet" },
  { name: "Bag", kind: "bag" },
  { name: "Bike", kind: "bike" },
  { name: "Car", kind: "car" },
  { name: "Camera", kind: "camera" },
] as const;

/** Kinds that get the Sound (EQ) tools. */
export const isAudioKind = (kind: string) => kind === "airpods" || kind === "earbuds" || kind === "headphones";

/** Leave-behind alert: you were within `near` m of it, now you are further than `far` m. */
export function leftBehind(wasNear: boolean, distM: number, near = 100, far = 250): { near: boolean; alert: boolean } {
  if (!Number.isFinite(distM)) return { near: wasNear, alert: false };
  if (distM <= near) return { near: true, alert: false };
  if (wasNear && distM > far) return { near: false, alert: true };
  return { near: wasNear, alert: false };
}

/** Sort: items with a known distance first (nearest first), then the rest in their given order. */
export function nearestFirst<T>(items: T[], dist: (i: T) => number | null): T[] {
  const withIdx = items.map((it, i) => ({ it, i, d: dist(it) }));
  withIdx.sort((a, b) => (a.d == null ? 1 : 0) - (b.d == null ? 1 : 0) || (a.d != null && b.d != null ? a.d - b.d : 0) || a.i - b.i);
  return withIdx.map((x) => x.it);
}
