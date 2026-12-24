/**
 * Parked-here pin (v1.73.0): one device-local record of where you left
 * the car. Deliberately local-only — it is a personal reminder, not a
 * share, so it never leaves the device and never touches the server.
 */

export type ParkedPin = { lat: number; lng: number; at: number; note: string | null };

const KEY = "nexus.wump.parked.v1";

export function cleanParked(raw: unknown): ParkedPin | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<ParkedPin>;
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return {
    lat,
    lng,
    at: typeof r.at === "number" && Number.isFinite(r.at) ? r.at : Date.now(),
    note: typeof r.note === "string" && r.note.trim() ? r.note.trim().slice(0, 80) : null,
  };
}

export function loadParked(): ParkedPin | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? cleanParked(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveParked(pin: ParkedPin): ParkedPin {
  try {
    localStorage.setItem(KEY, JSON.stringify(pin));
  } catch {
    /* private mode — the pin just won't persist */
  }
  try {
    window.dispatchEvent(new CustomEvent("wump-parked", { detail: pin }));
  } catch {
    /* SSR */
  }
  return pin;
}

export function clearParked(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent("wump-parked", { detail: null }));
  } catch {
    /* SSR */
  }
}
