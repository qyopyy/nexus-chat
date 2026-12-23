"use client";

/**
 * Private place notes (v1.66.0) — a short note you keep for yourself about a
 * place ("gate code 4211", "ask for the quiet table"). Stored ONLY on this
 * device, keyed by saved-place id when the place is saved, else by its
 * rounded coordinates. Never uploaded, never shown to anyone else.
 */

const KEY = "nexus.wump.placeNotes.v1";

export function placeNoteKey(place: { id?: string | null; lat: number; lng: number }): string {
  return place.id && !place.id.startsWith("tap-") && !place.id.startsWith("recent-")
    ? `id:${place.id}`
    : `ll:${place.lat.toFixed(4)},${place.lng.toFixed(4)}`;
}

function loadAll(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) if (typeof v === "string" && v.trim()) out[k] = v.slice(0, 280);
    return out;
  } catch {
    return {};
  }
}

export function loadPlaceNote(key: string): string {
  return loadAll()[key] ?? "";
}

/** Save (or clear, with empty text) a note. Returns the full map. */
export function savePlaceNote(key: string, text: string): Record<string, string> {
  const all = loadAll();
  const clean = text.trim().slice(0, 280);
  if (clean) all[key] = clean;
  else delete all[key];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode — the note just won't persist */
  }
  return all;
}
