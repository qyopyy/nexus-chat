/**
 * Photo pins (v1.73.0): the long-press "Save photo pin" store, now with an
 * optional photo attached per pin. Same localStorage key and base shape
 * the quick menu has always written ({id, name, lat, lng}); the photo is
 * an extra `img` data URL, downscaled on attach so a handful of pins stay
 * well inside the storage quota. Device-local by design — photos of your
 * spots are not uploaded anywhere.
 */

export type PhotoPin = { id: string; name: string; lat: number; lng: number; img?: string | null };

export const PHOTO_PINS_KEY = "nexus.wump.photopins.v1";
export const MAX_PHOTO_PINS = 40;

export function cleanPhotoPins(raw: unknown): PhotoPin[] {
  if (!Array.isArray(raw)) return [];
  const out: PhotoPin[] = [];
  for (const p of raw.slice(0, MAX_PHOTO_PINS)) {
    if (!p || typeof p !== "object") continue;
    const r = p as Partial<PhotoPin>;
    if (typeof r.id !== "string" || typeof r.name !== "string") continue;
    const lat = Number(r.lat);
    const lng = Number(r.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({
      id: r.id,
      name: r.name,
      lat,
      lng,
      img: typeof r.img === "string" && r.img.startsWith("data:image/") && r.img.length < 1_500_000 ? r.img : null,
    });
  }
  return out;
}

export function loadPhotoPins(): PhotoPin[] {
  try {
    return cleanPhotoPins(JSON.parse(localStorage.getItem(PHOTO_PINS_KEY) || "[]"));
  } catch {
    return [];
  }
}

/** Persist; returns false when the browser refused (quota) so the UI can say so. */
export function savePhotoPins(pins: PhotoPin[]): boolean {
  try {
    localStorage.setItem(PHOTO_PINS_KEY, JSON.stringify(pins.slice(0, MAX_PHOTO_PINS)));
    return true;
  } catch {
    return false;
  }
}

export function addPhotoPin(pin: PhotoPin): PhotoPin[] {
  const next = [pin, ...loadPhotoPins()].slice(0, MAX_PHOTO_PINS);
  savePhotoPins(next);
  return next;
}

export function setPhotoPinImage(id: string, img: string | null): { pins: PhotoPin[]; saved: boolean } {
  const pins = loadPhotoPins().map((p) => (p.id === id ? { ...p, img } : p));
  return { pins, saved: savePhotoPins(pins) };
}
