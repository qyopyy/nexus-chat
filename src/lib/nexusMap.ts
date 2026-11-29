// Nexus Map helpers: share links, readable distance and time, other-map links, and places saved on this device.

export type SavedPlace = { id: string; name: string; address: string | null; lat: number; lng: number };

export function fmtDistance(m: number): string {
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}
export function fmtDuration(s: number): string {
  if (!Number.isFinite(s) || s < 0) return "";
  const min = Math.round(s / 60);
  if (min < 1) return "< 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

const valid = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export function placeLink(origin: string, p: { lat: number; lng: number; name?: string }): string {
  const q = new URLSearchParams({ lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
  if (p.name) q.set("q", p.name.slice(0, 80));
  return `${origin.replace(/\/$/, "")}/map?${q.toString()}`;
}
export function parsePlaceParams(search: string): { lat: number; lng: number; name: string } | null {
  const p = new URLSearchParams(search);
  const lat = Number(p.get("lat"));
  const lng = Number(p.get("lng"));
  if (p.get("lat") === null || p.get("lng") === null || !valid(lat, lng)) return null;
  return { lat, lng, name: (p.get("q") ?? "").slice(0, 80) };
}

export function otherMaps(lat: number, lng: number, name = "") {
  const ll = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const q = encodeURIComponent(name || ll);
  return {
    apple: `https://maps.apple.com/?ll=${ll}&q=${q}`,
    google: `https://www.google.com/maps/search/?api=1&query=${ll}`,
    osm: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(5)}/${lng.toFixed(5)}`,
  };
}

const KEY = "nx.map.saved";
export const placeId = (lat: number, lng: number) => `${lat.toFixed(4)},${lng.toFixed(4)}`;
export function addPlace(list: SavedPlace[], p: Omit<SavedPlace, "id">, max = 100): SavedPlace[] {
  const id = placeId(p.lat, p.lng);
  if (list.some((x) => x.id === id)) return list;
  return [{ ...p, id, name: p.name.slice(0, 80) || "Saved place" }, ...list].slice(0, max);
}
export const removePlace = (list: SavedPlace[], id: string) => list.filter((x) => x.id !== id);
export function loadPlaces(): SavedPlace[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is SavedPlace => !!x && typeof x.name === "string" && typeof x.lat === "number" && typeof x.lng === "number" && valid(x.lat, x.lng))
      .map((x) => ({ id: placeId(x.lat, x.lng), name: x.name.slice(0, 80), address: typeof x.address === "string" ? x.address.slice(0, 160) : null, lat: x.lat, lng: x.lng }))
      .slice(0, 100);
  } catch {
    return [];
  }
}
export function savePlaces(list: SavedPlace[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* private mode */
  }
}
