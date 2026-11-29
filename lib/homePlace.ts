// "My house" on Nexus Map, kept on this device. Nexus Pet lives here too.
export type Home = { lat: number; lng: number; name: string };
const KEY = "nx.home";

export function cleanHome(raw: unknown): Home | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 80) : "Home";
  return { lat, lng, name };
}
export function loadHome(): Home | null {
  try {
    return cleanHome(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return null;
  }
}
export function saveHome(h: Home | null) {
  try {
    if (h) localStorage.setItem(KEY, JSON.stringify(h));
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new CustomEvent("nx-home"));
  } catch {
    /* private mode */
  }
}
/** Small house marker for a Leaflet divIcon; `pet` adds the pet's emoji sitting by the door. */
export function homeHtml(pet?: string | null): string {
  return `<div style="position:relative;width:44px;height:44px;filter:drop-shadow(0 3px 5px rgba(0,0,0,.5))"><svg viewBox="0 0 44 44" width="44" height="44"><path d="M6 22 L22 7 L38 22 V37 a2 2 0 0 1-2 2 H8 a2 2 0 0 1-2-2 Z" fill="#f8fafc" stroke="#0a1530" stroke-width="2" stroke-linejoin="round"/><path d="M3 23 L22 5 L41 23" fill="none" stroke="#ef4444" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="18" y="26" width="8" height="13" rx="1.5" fill="#3b82f6"/></svg>${pet ? `<span style="position:absolute;right:-10px;bottom:-6px;font-size:22px;line-height:1">${pet}</span>` : ""}</div>`;
}
